// Typed functions the components use. They never see the raw protocol.
import {
  isRecord,
  parseJobDetail,
  parseJobPage,
  parseJobSummary,
  parseToolInput,
} from '../api/parse';
import type { JobDetail, JobPage, JobSummary, ListJobsArgs, ToolInput } from '../api/types';
import { isHttpUrl } from '../url';
import type { HostConnection } from './connection';
import {
  PROTOCOL_VERSION,
  ToolError,
  parseHostContext,
  readToolResult,
  type HostContext,
} from './protocol';

export type JobPageResult = { ok: true; page: JobPage } | { ok: false; message: string };

export interface HostApi {
  /** `ui/initialize`, then `ui/notifications/initialized`. Resolves with the host context. */
  initialize(): Promise<HostContext | null>;
  onToolInput(handler: (input: ToolInput) => void): () => void;
  onToolResult(handler: (result: JobPageResult) => void): () => void;
  onHostContextChanged(handler: (context: HostContext) => void): () => void;
  listJobs(args: ListJobsArgs): Promise<JobPage>;
  getJob(uid: string): Promise<JobDetail>;
  setLiked(uid: string, liked: boolean): Promise<JobSummary>;
  setApplied(uid: string, applied: boolean): Promise<JobSummary>;
  /** Rejects when the host cannot open the link: the caller has a fallback. */
  openLink(url: string): Promise<void>;
  /** Never rejects: a failure is ignored. */
  updateModelContext(text: string): Promise<void>;
  reportSize(width: number, height: number): void;
}

export interface AppInfo {
  name: string;
  version: string;
}

export function createHostApi(
  connection: HostConnection,
  appInfo: AppInfo,
  initializeTimeoutMs?: number,
): HostApi {
  connection.onRequest('ui/resource-teardown', () => ({}));

  async function callTool(name: string, args: Record<string, unknown>): Promise<unknown> {
    const result = readToolResult(
      await connection.request('tools/call', { name, arguments: args }),
    );
    if (!result.ok) throw new ToolError(result.message);
    return result.data;
  }

  return {
    async initialize() {
      const result = await connection.request(
        'ui/initialize',
        { protocolVersion: PROTOCOL_VERSION, appInfo, appCapabilities: {} },
        initializeTimeoutMs,
      );
      connection.notify('ui/notifications/initialized');
      return parseHostContext(isRecord(result) ? result.hostContext : undefined);
    },

    onToolInput: (handler) =>
      connection.onNotification('ui/notifications/tool-input', (params) => {
        handler(parseToolInput(isRecord(params) ? params.arguments : undefined));
      }),

    onToolResult: (handler) =>
      connection.onNotification('ui/notifications/tool-result', (params) => {
        const result = readToolResult(params);
        if (!result.ok) {
          handler(result);
          return;
        }
        try {
          handler({ ok: true, page: parseJobPage(result.data) });
        } catch (error) {
          const message = error instanceof Error ? error.message : 'Unreadable result';
          handler({ ok: false, message });
        }
      }),

    onHostContextChanged: (handler) =>
      connection.onNotification('ui/notifications/host-context-changed', (params) => {
        const context = parseHostContext(params);
        if (context) handler(context);
      }),

    async listJobs(args) {
      return parseJobPage(await callTool('list_jobs', { ...args }));
    },

    async getJob(uid) {
      return parseJobDetail(await callTool('get_job', { uid }));
    },

    async setLiked(uid, liked) {
      return parseJobSummary(await callTool('set_liked', { uid, liked }));
    },

    async setApplied(uid, applied) {
      return parseJobSummary(await callTool('set_applied', { uid, applied }));
    },

    async openLink(url) {
      if (!isHttpUrl(url)) throw new Error('Only http(s) links can be opened');
      await connection.request('ui/open-link', { url });
    },

    async updateModelContext(text) {
      try {
        await connection.request('ui/update-model-context', {
          content: [{ type: 'text', text }],
        });
      } catch {
        // Optional feature: a host without it, or a failure, changes nothing for the user.
      }
    },

    reportSize(width, height) {
      connection.notify('ui/notifications/size-changed', { width, height });
    },
  };
}
