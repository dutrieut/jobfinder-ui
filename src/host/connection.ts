// JSON-RPC 2.0 over window.parent.postMessage. The only module that touches postMessage.
import { isRecord } from '../api/parse';

export class HostError extends Error {
  readonly code: number | undefined;

  constructor(message: string, code?: number) {
    super(message);
    this.name = 'HostError';
    this.code = code;
  }
}

const METHOD_NOT_FOUND = -32601;
const INTERNAL_ERROR = -32603;

type JsonRpcId = number | string;

interface Pending {
  resolve: (value: unknown) => void;
  reject: (error: HostError) => void;
  timer: ReturnType<typeof setTimeout>;
}

export interface ConnectionOptions {
  /** The window the host lives in. Only its messages are accepted. */
  parent?: Window;
  /** The window that receives messages. */
  self?: Window;
  /** Default delay before a request fails because the host never answered. */
  timeoutMs?: number;
}

export class HostConnection {
  private readonly parent: Window;
  private readonly self: Window;
  private readonly timeoutMs: number;
  private nextId = 1;
  private readonly pending = new Map<JsonRpcId, Pending>();
  private readonly notificationHandlers = new Map<string, Set<(params: unknown) => void>>();
  private readonly requestHandlers = new Map<string, (params: unknown) => unknown>();

  constructor(options: ConnectionOptions = {}) {
    this.parent = options.parent ?? window.parent;
    this.self = options.self ?? window;
    this.timeoutMs = options.timeoutMs ?? 30_000;
    this.self.addEventListener('message', this.onMessage);
  }

  dispose(): void {
    this.self.removeEventListener('message', this.onMessage);
    for (const [id, p] of this.pending) {
      clearTimeout(p.timer);
      p.reject(new HostError('Connection closed'));
      this.pending.delete(id);
    }
  }

  request(method: string, params?: unknown, timeoutMs = this.timeoutMs): Promise<unknown> {
    const id = this.nextId++;
    return new Promise<unknown>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new HostError(`The host did not answer ${method}`));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      this.send({ jsonrpc: '2.0', id, method, ...(params === undefined ? {} : { params }) });
    });
  }

  notify(method: string, params?: unknown): void {
    this.send({ jsonrpc: '2.0', method, ...(params === undefined ? {} : { params }) });
  }

  /** Subscribe to a notification of the host. Returns the unsubscribe function. */
  onNotification(method: string, handler: (params: unknown) => void): () => void {
    let handlers = this.notificationHandlers.get(method);
    if (!handlers) {
      handlers = new Set();
      this.notificationHandlers.set(method, handlers);
    }
    const set = handlers;
    set.add(handler);
    return () => {
      set.delete(handler);
    };
  }

  /** Answer a request of the host. A thrown error becomes a JSON-RPC error response. */
  onRequest(method: string, handler: (params: unknown) => unknown): void {
    this.requestHandlers.set(method, handler);
  }

  private send(message: Record<string, unknown>): void {
    // The host origin is unknown inside a sandboxed iframe, so '*' is the only option.
    this.parent.postMessage(message, '*');
  }

  private readonly onMessage = (event: MessageEvent<unknown>): void => {
    if (event.source !== this.parent) return;
    const message = event.data;
    if (!isRecord(message) || message.jsonrpc !== '2.0') return;
    const id = message.id;
    const hasId = typeof id === 'number' || typeof id === 'string';

    if (typeof message.method === 'string') {
      if (hasId) this.handleRequest(id, message.method, message.params);
      else
        this.notificationHandlers.get(message.method)?.forEach((h) => {
          h(message.params);
        });
    } else if (hasId) {
      this.handleResponse(id, message);
    }
  };

  private handleRequest(id: JsonRpcId, method: string, params: unknown): void {
    const handler = this.requestHandlers.get(method);
    if (!handler) {
      this.send({
        jsonrpc: '2.0',
        id,
        error: { code: METHOD_NOT_FOUND, message: `Method not found: ${method}` },
      });
      return;
    }
    void (async () => {
      try {
        const result = await handler(params);
        this.send({ jsonrpc: '2.0', id, result: result ?? {} });
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Request failed';
        this.send({ jsonrpc: '2.0', id, error: { code: INTERNAL_ERROR, message } });
      }
    })();
  }

  private handleResponse(id: JsonRpcId, message: Record<string, unknown>): void {
    const pending = this.pending.get(id);
    if (!pending) return;
    this.pending.delete(id);
    clearTimeout(pending.timer);
    if (isRecord(message.error)) {
      const { message: text, code } = message.error;
      pending.reject(
        new HostError(
          typeof text === 'string' ? text : 'The host returned an error',
          typeof code === 'number' ? code : undefined,
        ),
      );
    } else {
      pending.resolve(message.result);
    }
  }
}
