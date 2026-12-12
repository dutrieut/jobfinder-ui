// Plays the host's side of the MCP Apps protocol so that `npm run dev` shows the view in a
// browser. Dev only: main.tsx imports it behind `import.meta.env.DEV`.
//
// Query parameters of the dev page:
//   ?theme=dark          dark host theme
//   ?silent              the host never answers (the "open from an MCP client" message)
//   ?no-context          initialize without a hostContext
//   ?no-model-context    ui/update-model-context is not supported
//   ?no-open-link        ui/open-link is not supported
//   ?uids                show_jobs was called with `uids` (picked by the agent)
import type { JobDetail, JobSummary } from '../api/types';
import { isRecord } from '../api/parse';
import { DETAILS, FILLER, toSummary } from './fixtures/jobs';

const LIGHT = {
  '--color-background-primary': '#ffffff',
  '--color-background-secondary': '#f3f4f6',
  '--color-text-primary': '#111827',
  '--color-text-secondary': '#6b7280',
  '--color-border-primary': '#d1d5db',
  '--color-ring-info': '#2563eb',
  '--border-radius-md': '8px',
  '--font-sans': 'system-ui, sans-serif',
  '--font-mono': 'ui-monospace, monospace',
};

const DARK = {
  ...LIGHT,
  '--color-background-primary': '#1f2937',
  '--color-background-secondary': '#374151',
  '--color-text-primary': '#f9fafb',
  '--color-text-secondary': '#9ca3af',
  '--color-border-primary': '#4b5563',
  '--color-ring-info': '#60a5fa',
};

function toolText(payload: unknown, isError = false) {
  return { content: [{ type: 'text', text: JSON.stringify(payload) }], isError };
}

function toolError(message: string) {
  return { content: [{ type: 'text', text: message }], isError: true };
}

class MockServer {
  private readonly jobs = new Map<string, JobDetail>(
    [...DETAILS, ...FILLER].map((job) => [job.uid, structuredClone(job)]),
  );

  private page(args: Record<string, unknown>) {
    const q = typeof args.q === 'string' ? args.q.toLowerCase() : '';
    const uids = Array.isArray(args.uids) ? (args.uids as unknown[]) : null;
    let jobs = [...this.jobs.values()].filter((job) => {
      if (uids && !uids.includes(job.uid)) return false;
      if (q && !`${job.title ?? ''} ${job.company}`.toLowerCase().includes(q)) return false;
      if (args.liked === true && !job.liked_at) return false;
      if (args.applied === true && !job.applied_at) return false;
      if (args.scored === false && job.score_details !== null) return false;
      return true;
    });
    jobs =
      args.sort === 'published'
        ? jobs.sort((a, b) => (b.published_at ?? '').localeCompare(a.published_at ?? ''))
        : jobs.sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
    const offset = typeof args.offset === 'number' ? args.offset : 0;
    const limit = typeof args.limit === 'number' ? args.limit : 50;
    return {
      total: jobs.length,
      offset,
      jobs: jobs.slice(offset, offset + limit).map((job) => toSummary(job)),
    };
  }

  firstPage(args: Record<string, unknown>) {
    return this.page(args);
  }

  call(name: string, args: Record<string, unknown>) {
    switch (name) {
      case 'list_jobs':
        return toolText(this.page(args));
      case 'get_job': {
        const job = typeof args.uid === 'string' ? this.jobs.get(args.uid) : undefined;
        return job ? toolText(job) : toolError(`no stored job has the uid ${String(args.uid)}`);
      }
      case 'set_liked':
      case 'set_applied': {
        const job = typeof args.uid === 'string' ? this.jobs.get(args.uid) : undefined;
        if (!job) return toolError(`no stored job has the uid ${String(args.uid)}`);
        const field = name === 'set_liked' ? 'liked_at' : 'applied_at';
        const on = name === 'set_liked' ? args.liked === true : args.applied === true;
        // Idempotent: a mark already there keeps its date; removing one clears it.
        if (on) job[field] ??= new Date().toISOString();
        else job[field] = null;
        const summary: JobSummary = toSummary(job);
        return toolText(summary);
      }
      default:
        return toolError(`unknown tool ${name}`);
    }
  }
}

export function mountMockHost(root: HTMLElement): void {
  const params = new URLSearchParams(window.location.search);
  const server = new MockServer();

  const frame = document.createElement('iframe');
  frame.title = 'MCP App';
  frame.setAttribute('sandbox', 'allow-scripts allow-same-origin');
  frame.style.cssText = 'width:100%;height:640px;border:0;display:block;';
  frame.src = window.location.pathname;
  root.replaceChildren(frame);

  const dark = params.get('theme') === 'dark';
  document.body.style.margin = '0';
  document.body.style.background = dark ? '#111827' : '#e5e7eb';
  const log = (...parts: unknown[]) => {
    console.debug('[mock host]', ...parts);
  };

  const post = (message: Record<string, unknown>) => {
    log('->', message);
    frame.contentWindow?.postMessage({ jsonrpc: '2.0', ...message }, '*');
  };

  const handleRequest = (id: unknown, method: string, p: Record<string, unknown>) => {
    const reply = (result: unknown) => {
      post({ id, result });
    };
    const fail = (code: number, message: string) => {
      post({ id, error: { code, message } });
    };
    switch (method) {
      case 'ui/initialize':
        reply(
          params.has('no-context')
            ? {}
            : {
                hostContext: {
                  theme: dark ? 'dark' : 'light',
                  styles: { variables: dark ? DARK : LIGHT },
                },
              },
        );
        break;
      case 'tools/call': {
        const args = isRecord(p.arguments) ? p.arguments : {};
        reply(server.call(typeof p.name === 'string' ? p.name : '', args));
        break;
      }
      case 'ui/open-link':
        if (params.has('no-open-link')) fail(-32601, 'Method not found');
        else {
          log('open link', p.url);
          reply({});
        }
        break;
      case 'ui/update-model-context':
        if (params.has('no-model-context')) fail(-32601, 'Method not found');
        else reply({});
        break;
      default:
        fail(-32601, `Method not found: ${method}`);
    }
  };

  window.addEventListener('message', (event: MessageEvent<unknown>) => {
    if (event.source !== frame.contentWindow) return;
    const message = event.data;
    if (!isRecord(message) || typeof message.method !== 'string') return;
    log('<-', message);
    if (params.has('silent')) return;
    const p = isRecord(message.params) ? message.params : {};
    if ('id' in message) {
      handleRequest(message.id, message.method, p);
      return;
    }
    if (message.method === 'ui/notifications/initialized') {
      const input = params.has('uids')
        ? { uids: [DETAILS[0]?.uid, DETAILS[2]?.uid, DETAILS[3]?.uid] }
        : {};
      post({ method: 'ui/notifications/tool-input', params: { arguments: input } });
      post({
        method: 'ui/notifications/tool-result',
        params: { structuredContent: server.firstPage(input), content: [] },
      });
    } else if (message.method === 'ui/notifications/size-changed') {
      const height = p.height;
      if (typeof height === 'number') frame.style.height = `${String(height)}px`;
    }
  });
}
