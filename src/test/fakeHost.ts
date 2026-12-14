import { vi } from 'vitest';
import type { JobDetail, JobPage, JobSummary, ToolInput } from '../api/types';
import type { HostApi, HostContext, JobPageResult } from '../host';

export function makeJob(overrides: Partial<JobSummary> = {}): JobSummary {
  return {
    uid: 'ats:acme:1',
    title: 'Frontend Engineer',
    company: 'Acme',
    location: 'Paris',
    url: 'https://example.com/1',
    published_at: '2026-11-28T09:00:00Z',
    found_at: '2026-11-29T09:00:00Z',
    scored: true,
    score: 80,
    liked: false,
    applied: false,
    expired: false,
    excerpt: null,
    ...overrides,
  };
}

export function makeDetail(overrides: Partial<JobDetail> = {}): JobDetail {
  return {
    uid: 'ats:acme:1',
    ats: 'ats',
    company: 'Acme',
    company_slug: 'acme',
    title: 'Frontend Engineer',
    location: 'Paris',
    url: 'https://example.com/1',
    published_at: '2026-11-28T09:00:00Z',
    updated_at: null,
    description_md: 'Build **things**.',
    extra: {},
    found_at: '2026-11-29T09:00:00Z',
    liked_at: null,
    applied_at: null,
    expired_at: null,
    score: 80,
    score_details: { criteria: {}, knockouts: {} },
    scored_by: 'agent',
    model_used: null,
    ...overrides,
  };
}

export function makePage(jobs: JobSummary[], total = jobs.length, offset = 0): JobPage {
  return { total, offset, jobs };
}

export interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (error: Error) => void;
}

export function defer<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

/** A HostApi made of spies, with helpers to play the host's notifications. */
export function createFakeHost(context: HostContext | null = null) {
  let toolInput: (input: ToolInput) => void = () => undefined;
  let toolResult: (result: JobPageResult) => void = () => undefined;
  let contextChanged: (context: HostContext) => void = () => undefined;

  const host = {
    initialize: vi.fn<HostApi['initialize']>(() => Promise.resolve(context)),
    onToolInput: vi.fn<HostApi['onToolInput']>((handler) => {
      toolInput = handler;
      return () => undefined;
    }),
    onToolResult: vi.fn<HostApi['onToolResult']>((handler) => {
      toolResult = handler;
      return () => undefined;
    }),
    onHostContextChanged: vi.fn<HostApi['onHostContextChanged']>((handler) => {
      contextChanged = handler;
      return () => undefined;
    }),
    listJobs: vi.fn<HostApi['listJobs']>(() => Promise.resolve(makePage([]))),
    getJob: vi.fn<HostApi['getJob']>(() => Promise.resolve(makeDetail())),
    setLiked: vi.fn<HostApi['setLiked']>((uid, liked) => Promise.resolve(makeJob({ uid, liked }))),
    setApplied: vi.fn<HostApi['setApplied']>((uid, applied) =>
      Promise.resolve(makeJob({ uid, applied })),
    ),
    openLink: vi.fn<HostApi['openLink']>(() => Promise.resolve()),
    updateModelContext: vi.fn<HostApi['updateModelContext']>(() => Promise.resolve()),
    reportSize: vi.fn<HostApi['reportSize']>(),
  };

  return {
    host: host satisfies HostApi,
    sendToolInput: (input: ToolInput) => {
      toolInput(input);
    },
    sendToolResult: (result: JobPageResult) => {
      toolResult(result);
    },
    sendContext: (next: HostContext) => {
      contextChanged(next);
    },
  };
}
