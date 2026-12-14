// Fails the build unless dist/ holds exactly one self-contained index.html.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const dist = new URL('../dist/', import.meta.url);
const errors = [];

const entries = readdirSync(dist);
if (entries.length !== 1 || entries[0] !== 'index.html') {
  errors.push(`dist/ must contain only index.html, found: ${entries.join(', ') || '(nothing)'}`);
}

const file = fileURLToPath(new URL('index.html', dist));
const html = readFileSync(file, 'utf8');

// Only attributes and url() can load a resource; URLs inside plain text or JS strings are fine.
const external = [
  /\s(?:src|href|poster|srcset|action)\s*=\s*["']?\s*(?:https?:)?\/\//gi,
  /url\(\s*["']?\s*(?:https?:)?\/\//gi,
  /@import\s+["']?(?:https?:)?\/\//gi,
];
for (const re of external) {
  for (const m of html.matchAll(re)) errors.push(`external resource reference: ${m[0].trim()}`);
}
// Any remaining reference to a file of dist/ (module script, stylesheet link) is not self-contained.
for (const m of html.matchAll(
  /<(?:script|link)\b[^>]*\s(?:src|href)\s*=\s*["']([^"']+)["'][^>]*>/gi,
)) {
  if (!m[0].includes('rel="icon"')) errors.push(`file reference: ${m[1]}`);
}

if (errors.length > 0) {
  console.error(`check-dist failed:\n- ${errors.join('\n- ')}`);
  process.exit(1);
}
const kb = (statSync(file).size / 1024).toFixed(1);
console.log(`check-dist ok: dist/index.html is a single self-contained file (${kb} kB)`);
