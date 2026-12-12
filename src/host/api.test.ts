import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createHostApi, type HostApi } from './api';
import { HostConnection } from './connection';
import { ToolError } from './protocol';

const parent = { postMessage: vi.fn() };

function reply(
  id: unknown,
  payload: { result?: unknown; error?: { code: number; message: string } },
) {
  window.dispatchEvent(
    new MessageEvent('message', {
      data: { jsonrpc: '2.0', id, ...payload },
      source: parent as unknown as MessageEventSource,
    }),
  );
}

function notification(method: string, params: unknown) {
  window.dispatchEvent(
    new MessageEvent('message', {
      data: { jsonrpc: '2.0', method, params },
      source: parent as unknown as MessageEventSource,
    }),
  );
}

function sent(index = -1): Record<string, unknown> {
  const calls = parent.postMessage.mock.calls as unknown[][];
  return (index < 0 ? calls.at(index) : calls[index])?.[0] as Record<string, unknown>;
}

const JOB = {
  uid: 'a:b:1',
  title: 'T',
  company: 'C',
  scored: true,
  score: 50,
  liked: true,
  applied: false,
  expired: false,
};

describe('host api', () => {
  let connection: HostConnection;
  let api: HostApi;

  beforeEach(() => {
    parent.postMessage.mockReset();
    connection = new HostConnection({ parent: parent as unknown as Window, timeoutMs: 1000 });
    api = createHostApi(connection, { name: 'jobfinder-ui', version: '0.0.0' });
  });

  afterEach(() => {
    connection.dispose();
  });

  it('initializes: ui/initialize, then the initialized notification, and returns the host context', async () => {
    const result = api.initialize();
    expect(sent()).toMatchObject({
      method: 'ui/initialize',
      params: {
        protocolVersion: '2025-06-18',
        appInfo: { name: 'jobfinder-ui', version: '0.0.0' },
        appCapabilities: {},
      },
    });
    reply(sent().id, {
      result: {
        hostContext: {
          theme: 'dark',
          styles: { variables: { '--color-text-primary': '#fff', bad: 'x', '--n': 1 } },
        },
      },
    });
    await expect(result).resolves.toEqual({
      theme: 'dark',
      variables: { '--color-text-primary': '#fff' },
      fontsCss: null,
    });
    expect(sent()).toEqual({ jsonrpc: '2.0', method: 'ui/notifications/initialized' });
  });

  it('initializes without a hostContext', async () => {
    const result = api.initialize();
    reply(sent().id, { result: {} });
    await expect(result).resolves.toBeNull();
  });

  it('calls list_jobs and reads structuredContent', async () => {
    const page = api.listJobs({ q: 'x', offset: 50 });
    expect(sent()).toMatchObject({
      method: 'tools/call',
      params: { name: 'list_jobs', arguments: { q: 'x', offset: 50 } },
    });
    reply(sent().id, { result: { structuredContent: { total: 99, offset: 50, jobs: [JOB] } } });
    await expect(page).resolves.toMatchObject({ total: 99, offset: 50, jobs: [{ uid: 'a:b:1' }] });
  });

  it('falls back to the JSON in the first text part', async () => {
    const page = api.listJobs({});
    reply(sent().id, {
      result: {
        content: [{ type: 'text', text: JSON.stringify({ total: 1, offset: 0, jobs: [JOB] }) }],
      },
    });
    await expect(page).resolves.toMatchObject({ total: 1 });
  });

  it('turns isError into a ToolError carrying the message', async () => {
    const detail = api.getJob('x');
    reply(sent().id, {
      result: { isError: true, content: [{ type: 'text', text: 'no stored job has the uid x' }] },
    });
    await expect(detail).rejects.toBeInstanceOf(ToolError);
    await expect(detail).rejects.toThrow('no stored job has the uid x');
  });

  it('rejects data that is not a job page instead of casting it', async () => {
    const page = api.listJobs({});
    reply(sent().id, { result: { structuredContent: { jobs: 'nope' } } });
    await expect(page).rejects.toThrow();
  });

  it('sends set_liked and set_applied', async () => {
    const liked = api.setLiked('a:b:1', true);
    expect(sent()).toMatchObject({
      params: { name: 'set_liked', arguments: { uid: 'a:b:1', liked: true } },
    });
    reply(sent().id, { result: { structuredContent: JOB } });
    await expect(liked).resolves.toMatchObject({ liked: true });

    const applied = api.setApplied('a:b:1', false);
    expect(sent()).toMatchObject({
      params: { name: 'set_applied', arguments: { uid: 'a:b:1', applied: false } },
    });
    reply(sent().id, { result: { structuredContent: JOB } });
    await applied;
  });

  it('opens only http(s) links, through the host', async () => {
    await expect(api.openLink('javascript:alert(1)')).rejects.toThrow();
    expect(parent.postMessage).not.toHaveBeenCalled();

    const opened = api.openLink('https://example.com');
    expect(sent()).toMatchObject({
      method: 'ui/open-link',
      params: { url: 'https://example.com' },
    });
    reply(sent().id, { result: {} });
    await opened;
  });

  it('rejects openLink when the host has no ui/open-link', async () => {
    const opened = api.openLink('https://example.com');
    reply(sent().id, { error: { code: -32601, message: 'Method not found' } });
    await expect(opened).rejects.toThrow('Method not found');
  });

  it('ignores a failure of ui/update-model-context', async () => {
    const done = api.updateModelContext('hello');
    expect(sent()).toMatchObject({
      method: 'ui/update-model-context',
      params: { content: [{ type: 'text', text: 'hello' }] },
    });
    reply(sent().id, { error: { code: -32601, message: 'Method not found' } });
    await expect(done).resolves.toBeUndefined();
  });

  it('reports the size as a notification', () => {
    api.reportSize(640, 480);
    expect(sent()).toEqual({
      jsonrpc: '2.0',
      method: 'ui/notifications/size-changed',
      params: { width: 640, height: 480 },
    });
  });

  it('answers ui/resource-teardown', async () => {
    window.dispatchEvent(
      new MessageEvent('message', {
        data: { jsonrpc: '2.0', id: 42, method: 'ui/resource-teardown' },
        source: parent as unknown as MessageEventSource,
      }),
    );
    await vi.waitFor(() => {
      expect(sent()).toEqual({ jsonrpc: '2.0', id: 42, result: {} });
    });
  });

  it('delivers tool-input, tool-result and host-context-changed', () => {
    const onInput = vi.fn();
    const onResult = vi.fn();
    const onContext = vi.fn();
    api.onToolInput(onInput);
    api.onToolResult(onResult);
    api.onHostContextChanged(onContext);

    notification('ui/notifications/tool-input', {
      arguments: { q: 'rust', sort: 'published', liked: true, uids: ['a', 3] },
    });
    expect(onInput).toHaveBeenCalledWith({
      q: 'rust',
      sort: 'published',
      liked: true,
      uids: ['a'],
    });

    notification('ui/notifications/tool-result', {
      structuredContent: { total: 1, offset: 0, jobs: [JOB] },
    });
    expect(onResult).toHaveBeenCalledWith({
      ok: true,
      page: expect.objectContaining({ total: 1 }) as unknown,
    });

    notification('ui/notifications/tool-result', {
      isError: true,
      content: [{ type: 'text', text: 'storage problem' }],
    });
    expect(onResult).toHaveBeenLastCalledWith({ ok: false, message: 'storage problem' });

    notification('ui/notifications/host-context-changed', { theme: 'light' });
    expect(onContext).toHaveBeenCalledWith({ theme: 'light', variables: {}, fontsCss: null });
  });
});
