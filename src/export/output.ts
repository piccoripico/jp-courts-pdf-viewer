import { attachmentPdfId } from '../layout/core.js';
import { bodyPresentation, documentStyle } from './presentation.js';
import type { Settings } from '../support/support.js';
export interface OutputInput {
  id: string;
  source: string;
  html: string;
  markdown: string;
  plain: string;
  json: string;
  pdf: Uint8Array;
  settings: Settings;
}
export interface Output {
  label: string;
  data: string | Uint8Array;
  mime: string;
  ext: string;
}
const escapeHtml = (s: string) =>
  s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
export function exportsFor(x: OutputInput): Record<'markdown' | 'html' | 'plain' | 'json' | 'pdf', Output> {
  const id = escapeHtml(x.id),
    attachment = attachmentPdfId(x.source),
    title = `裁判例 ${id}${attachment === null ? '' : ` 添付文書 ${attachment}`}`;
  // Descriptors are cheap to inspect; serialization occurs only on data access.
  return {
    markdown: {
      label: 'Markdown (.md)',
      get data() {
        return x.markdown;
      },
      mime: 'text/markdown;charset=utf-8',
      ext: 'md',
    },
    html: {
      label: 'HTML (.html)',
      get data() {
        const p = bodyPresentation(x.settings),
          vars = Object.entries(p.properties)
            .map(([k, v]) => `${k}:${v}`)
            .join(';');
        return `<!doctype html>\n<html lang="ja" data-theme="${p.theme}" data-contrast="${p.contrast}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><style>:root{${vars}}${documentStyle}</style></head><body><main>${x.html}</main></body></html>\n`;
      },
      mime: 'text/html;charset=utf-8',
      ext: 'html',
    },
    plain: {
      label: 'テキスト (.txt・書式・下線なし)',
      get data() {
        return x.plain;
      },
      mime: 'text/plain;charset=utf-8',
      ext: 'txt',
    },
    json: {
      label: 'JSON (.json)',
      get data() {
        return x.json;
      },
      mime: 'application/json;charset=utf-8',
      ext: 'json',
    },
    pdf: { label: '元のPDF (.pdf)', data: x.pdf, mime: 'application/pdf', ext: 'pdf' },
  };
}
