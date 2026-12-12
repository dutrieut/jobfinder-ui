import type { HostContext } from './host';

const FONTS_STYLE_ID = 'host-fonts';

/** Applies the host theme: color-scheme, the host's CSS variables on :root, its fonts. */
export function applyHostContext(context: HostContext, doc: Document = document): void {
  const root = doc.documentElement;
  if (context.theme) {
    root.style.colorScheme = context.theme;
    root.dataset.theme = context.theme;
  }
  for (const [name, value] of Object.entries(context.variables)) {
    root.style.setProperty(name, value);
  }
  if (context.fontsCss !== null) {
    let style = doc.getElementById(FONTS_STYLE_ID);
    if (!style) {
      style = doc.createElement('style');
      style.id = FONTS_STYLE_ID;
      doc.head.appendChild(style);
    }
    style.textContent = context.fontsCss;
  }
}
