// Narrowing of what the host sends: host context and tool results.
import { isRecord } from '../api/parse';
import { HostError } from './connection';

export const PROTOCOL_VERSION = '2025-06-18';

export interface HostContext {
  theme: 'light' | 'dark' | null;
  /** CSS custom properties of the host, with their `--` prefix. */
  variables: Record<string, string>;
  /** `@font-face` rules. */
  fontsCss: string | null;
}

export function parseHostContext(value: unknown): HostContext | null {
  if (!isRecord(value)) return null;
  const variables: Record<string, string> = {};
  const styles = isRecord(value.styles) ? value.styles : {};
  if (isRecord(styles.variables)) {
    for (const [key, v] of Object.entries(styles.variables)) {
      if (key.startsWith('--') && typeof v === 'string') variables[key] = v;
    }
  }
  const css = isRecord(styles.css) ? styles.css : {};
  return {
    theme: value.theme === 'light' || value.theme === 'dark' ? value.theme : null,
    variables,
    fontsCss: typeof css.fonts === 'string' ? css.fonts : null,
  };
}

export type ToolResult = { ok: true; data: unknown } | { ok: false; message: string };

function textParts(content: unknown): string[] {
  if (!Array.isArray(content)) return [];
  const texts: string[] = [];
  for (const part of content as unknown[]) {
    if (isRecord(part) && part.type === 'text' && typeof part.text === 'string') {
      texts.push(part.text);
    }
  }
  return texts;
}

/** `structuredContent`, else JSON in the first text part; `isError` carries a message. */
export function readToolResult(result: unknown): ToolResult {
  if (!isRecord(result)) return { ok: false, message: 'The host sent no result' };
  const texts = textParts(result.content);
  if (result.isError === true) {
    return { ok: false, message: texts.join('\n') || 'The tool failed' };
  }
  if (isRecord(result.structuredContent)) return { ok: true, data: result.structuredContent };
  const first = texts[0];
  if (first !== undefined) {
    try {
      return { ok: true, data: JSON.parse(first) as unknown };
    } catch {
      return { ok: false, message: first };
    }
  }
  return { ok: false, message: 'The tool returned no data' };
}

/** A failed tool call, carrying the server's message. */
export class ToolError extends HostError {
  constructor(message: string) {
    super(message);
    this.name = 'ToolError';
  }
}
