// A small Markdown parser for job descriptions (untrusted). It produces a tree, never HTML:
// the renderer builds React elements, so every string is escaped by React. Raw HTML is plain
// text, and only http(s) links stay links.
import { isHttpUrl } from '../url';

export type Inline =
  | { type: 'text'; text: string }
  | { type: 'code'; text: string }
  | { type: 'strong'; children: Inline[] }
  | { type: 'em'; children: Inline[] }
  | { type: 'link'; href: string; children: Inline[] };

export type Block =
  | { type: 'heading'; level: number; children: Inline[] }
  | { type: 'paragraph'; children: Inline[] }
  | { type: 'list'; ordered: boolean; items: Inline[][] }
  | { type: 'code'; text: string }
  | { type: 'quote'; children: Inline[] }
  | { type: 'rule' };

const ESCAPABLE = '\\`*_[]()#+-.!>~|{}<';

function isAlnum(ch: string | undefined): boolean {
  return ch !== undefined && /[\p{L}\p{N}]/u.test(ch);
}

/** Index of the `)` closing the `(` at `open`, balancing nested parentheses; -1 if none. */
function findClosingParen(s: string, open: number): number {
  let depth = 0;
  for (let i = open; i < s.length; i++) {
    const ch = s[i];
    if (ch === '\n') return -1;
    if (ch === '(') depth++;
    else if (ch === ')' && --depth === 0) return i;
  }
  return -1;
}

/** Index of the `]` closing the `[` at `open`, balancing nested brackets; -1 if none. */
function findClosingBracket(s: string, open: number): number {
  let depth = 0;
  for (let i = open; i < s.length; i++) {
    const ch = s[i];
    if (ch === '\\') i++;
    else if (ch === '[') depth++;
    else if (ch === ']' && --depth === 0) return i;
  }
  return -1;
}

export function parseInline(s: string): Inline[] {
  const out: Inline[] = [];
  let buffer = '';
  const flush = () => {
    if (buffer) out.push({ type: 'text', text: buffer });
    buffer = '';
  };

  let i = 0;
  while (i < s.length) {
    const ch = s[i] ?? '';

    if (ch === '\\' && i + 1 < s.length && ESCAPABLE.includes(s[i + 1] ?? '')) {
      buffer += s[i + 1] ?? '';
      i += 2;
      continue;
    }

    if (ch === '`') {
      const end = s.indexOf('`', i + 1);
      if (end > i + 1) {
        flush();
        out.push({ type: 'code', text: s.slice(i + 1, end) });
        i = end + 1;
        continue;
      }
    }

    if (ch === '[') {
      const close = findClosingBracket(s, i);
      if (close > 0 && s[close + 1] === '(') {
        const end = findClosingParen(s, close + 1);
        if (end > 0) {
          const label = parseInline(s.slice(i + 1, close));
          const href = s.slice(close + 2, end).trim();
          flush();
          // Not a link unless http(s): keep the label as text, drop the target.
          if (isHttpUrl(href)) out.push({ type: 'link', href, children: label });
          else out.push(...label);
          i = end + 1;
          continue;
        }
      }
    }

    if (ch === '*' && s[i + 1] === '*') {
      const end = s.indexOf('**', i + 2);
      if (end > i + 2) {
        flush();
        out.push({ type: 'strong', children: parseInline(s.slice(i + 2, end)) });
        i = end + 2;
        continue;
      }
    }

    if ((ch === '*' || ch === '_') && s[i + 1] !== ' ') {
      // `_` inside a word (snake_case) is not emphasis.
      const canOpen = ch === '*' || !isAlnum(s[i - 1]);
      const end = canOpen ? s.indexOf(ch, i + 1) : -1;
      if (end > i + 1 && s[end - 1] !== ' ' && (ch === '*' || !isAlnum(s[end + 1]))) {
        flush();
        out.push({ type: 'em', children: parseInline(s.slice(i + 1, end)) });
        i = end + 1;
        continue;
      }
    }

    buffer += ch;
    i++;
  }
  flush();
  return out;
}

const FENCE = /^\s*```/;
const HEADING = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/;
const BULLET = /^\s*[-*+]\s+(.*)$/;
const ORDERED = /^\s*\d+[.)]\s+(.*)$/;
const QUOTE = /^\s{0,3}>\s?(.*)$/;
const RULE = /^\s{0,3}([-*_])(\s*\1){2,}\s*$/;

function startsBlock(line: string): boolean {
  return (
    FENCE.test(line) ||
    HEADING.test(line) ||
    RULE.test(line) ||
    BULLET.test(line) ||
    ORDERED.test(line) ||
    QUOTE.test(line)
  );
}

export function parseMarkdown(source: string): Block[] {
  const lines = source.replace(/\r\n?/g, '\n').split('\n');
  const blocks: Block[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i] ?? '';

    if (line.trim() === '') {
      i++;
      continue;
    }

    if (FENCE.test(line)) {
      const code: string[] = [];
      i++;
      while (i < lines.length && !FENCE.test(lines[i] ?? '')) code.push(lines[i++] ?? '');
      i++; // closing fence (or the end of the text)
      blocks.push({ type: 'code', text: code.join('\n') });
      continue;
    }

    const heading = HEADING.exec(line);
    if (heading) {
      blocks.push({
        type: 'heading',
        level: (heading[1] ?? '#').length,
        children: parseInline(heading[2] ?? ''),
      });
      i++;
      continue;
    }

    if (RULE.test(line)) {
      blocks.push({ type: 'rule' });
      i++;
      continue;
    }

    const listPattern = BULLET.test(line) ? BULLET : ORDERED.test(line) ? ORDERED : null;
    if (listPattern) {
      const items: string[] = [];
      while (i < lines.length) {
        const current = lines[i] ?? '';
        const item = listPattern.exec(current);
        if (item) {
          items.push(item[1] ?? '');
        } else if (current.trim() !== '' && /^\s+\S/.test(current) && items.length > 0) {
          // Continuation line of the previous item.
          items[items.length - 1] = `${items[items.length - 1] ?? ''} ${current.trim()}`;
        } else {
          break;
        }
        i++;
      }
      blocks.push({
        type: 'list',
        ordered: listPattern === ORDERED,
        items: items.map(parseInline),
      });
      continue;
    }

    if (QUOTE.test(line)) {
      const quoted: string[] = [];
      while (i < lines.length) {
        const q = QUOTE.exec(lines[i] ?? '');
        if (!q) break;
        quoted.push(q[1] ?? '');
        i++;
      }
      blocks.push({ type: 'quote', children: parseInline(quoted.join(' ')) });
      continue;
    }

    const paragraph: string[] = [];
    while (i < lines.length) {
      const current = lines[i] ?? '';
      if (current.trim() === '' || (paragraph.length > 0 && startsBlock(current))) break;
      paragraph.push(current.trim());
      i++;
    }
    blocks.push({ type: 'paragraph', children: parseInline(paragraph.join(' ')) });
  }

  return blocks;
}
