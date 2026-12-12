import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HostConnection, HostError } from './connection';

const parent = { postMessage: vi.fn() };
const other = { postMessage: vi.fn() };

/** What the host sends us: a message event whose source is the given window. */
function fromHost(data: unknown, source: unknown = parent) {
  window.dispatchEvent(new MessageEvent('message', { data, source: source as MessageEventSource }));
}

function lastSent(): Record<string, unknown> {
  const call = parent.postMessage.mock.calls.at(-1) as unknown[] | undefined;
  return call?.[0] as Record<string, unknown>;
}

describe('HostConnection', () => {
  let connection: HostConnection;

  beforeEach(() => {
    parent.postMessage.mockReset();
    connection = new HostConnection({ parent: parent as unknown as Window, timeoutMs: 1000 });
  });

  afterEach(() => {
    connection.dispose();
    vi.useRealTimers();
  });

  it('sends a JSON-RPC request with an id and resolves with the result of the same id', async () => {
    const first = connection.request('a', { x: 1 });
    const second = connection.request('b');
    const [m1, m2] = parent.postMessage.mock.calls.map((c) => (c as unknown[])[0]) as {
      id: number;
      method: string;
      jsonrpc: string;
    }[];
    expect(m1).toMatchObject({ jsonrpc: '2.0', method: 'a', params: { x: 1 } });
    expect(m2?.id).not.toBe(m1?.id);

    // Answers arrive in reverse order: each one reaches its own request.
    fromHost({ jsonrpc: '2.0', id: m2?.id, result: 'second' });
    fromHost({ jsonrpc: '2.0', id: m1?.id, result: 'first' });
    await expect(first).resolves.toBe('first');
    await expect(second).resolves.toBe('second');
  });

  it('sends the notification without an id', () => {
    connection.notify('ui/notifications/initialized');
    expect(lastSent()).toEqual({ jsonrpc: '2.0', method: 'ui/notifications/initialized' });
  });

  it('rejects with the error of the host', async () => {
    const request = connection.request('x');
    fromHost({ jsonrpc: '2.0', id: lastSent().id, error: { code: -32601, message: 'nope' } });
    await expect(request).rejects.toMatchObject({
      name: 'HostError',
      message: 'nope',
      code: -32601,
    });
  });

  it('ignores a message whose source is not the parent', async () => {
    vi.useFakeTimers();
    const request = connection.request('x');
    const settled = vi.fn();
    request.then(settled, settled);
    fromHost({ jsonrpc: '2.0', id: lastSent().id, result: 'spoofed' }, other);
    fromHost({ jsonrpc: '2.0', id: lastSent().id, result: 'spoofed' }, null);
    await vi.advanceTimersByTimeAsync(10);
    expect(settled).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1000);
    expect(settled).toHaveBeenCalledWith(expect.any(HostError));
  });

  it('does not dispatch a notification from another source', () => {
    const handler = vi.fn();
    connection.onNotification('n', handler);
    fromHost({ jsonrpc: '2.0', method: 'n', params: 1 }, other);
    expect(handler).not.toHaveBeenCalled();
    fromHost({ jsonrpc: '2.0', method: 'n', params: 2 });
    expect(handler).toHaveBeenCalledWith(2);
  });

  it('ignores malformed messages and unknown response ids', () => {
    expect(() => {
      fromHost('text');
      fromHost(null);
      fromHost({ id: 1, result: 1 });
      fromHost({ jsonrpc: '2.0', id: 999, result: 1 });
    }).not.toThrow();
  });

  it('stops dispatching after unsubscribe', () => {
    const handler = vi.fn();
    const off = connection.onNotification('n', handler);
    off();
    fromHost({ jsonrpc: '2.0', method: 'n' });
    expect(handler).not.toHaveBeenCalled();
  });

  it('answers a request of the host, and an unknown one with method not found', async () => {
    connection.onRequest('ui/resource-teardown', () => ({}));
    fromHost({ jsonrpc: '2.0', id: 7, method: 'ui/resource-teardown' });
    await vi.waitFor(() => {
      expect(lastSent()).toEqual({ jsonrpc: '2.0', id: 7, result: {} });
    });

    fromHost({ jsonrpc: '2.0', id: 8, method: 'unknown' });
    expect(lastSent()).toMatchObject({ id: 8, error: { code: -32601 } });
  });

  it('answers with an error when the handler throws', async () => {
    connection.onRequest('boom', () => {
      throw new Error('broken');
    });
    fromHost({ jsonrpc: '2.0', id: 9, method: 'boom' });
    await vi.waitFor(() => {
      expect(lastSent()).toMatchObject({ id: 9, error: { message: 'broken' } });
    });
  });

  it('fails a request the host never answers', async () => {
    vi.useFakeTimers();
    const request = connection.request('slow');
    const failure = expect(request).rejects.toThrow('The host did not answer slow');
    await vi.advanceTimersByTimeAsync(1000);
    await failure;
  });
});
