import type { Part, ImageItem, TableItem, DocumentItem } from '../pdf/core-types.js';

const escapeHtml = (s: string) =>
  s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const escapeMarkdown = (s: string) => escapeHtml(s).replace(/[\\`*_{}\[\]()#+.!|~-]/gu, '\\$&');
export function inlineImageMarkup(part: Extract<Part, { origin: 'inline-image' }>): string {
  return `<img class="inline-image${part.image.mono ? ' mono' : ''}" src="${escapeHtml(part.image.dataUrl)}" width="${part.image.width}" height="${part.image.height}" alt="${escapeHtml(part.text)}" style="display:inline-block;height:1.15em;width:auto;vertical-align:-.2em">`;
}
function inline(parts: Part[], md: boolean): string {
  let result = '',
    underlined = false,
    script: 'sup' | 'sub' | undefined;
  for (const p of parts) {
    const nextScript = p.origin === 'inline-image' ? undefined : p.script;
    if (p.underline !== underlined) {
      if (script) {
        result += `</${script}>`;
        script = undefined;
      }
      result += p.underline ? '<u>' : '</u>';
      underlined = p.underline;
    }
    if (nextScript !== script) {
      if (script) result += `</${script}>`;
      if (nextScript) result += `<${nextScript}>`;
      script = nextScript;
    }
    result += p.origin === 'inline-image' ? inlineImageMarkup(p) : md ? escapeMarkdown(p.text) : escapeHtml(p.text);
  }
  if (script) result += `</${script}>`;
  if (underlined) result += '</u>';
  return result;
}
export const imageCaption = (item: ImageItem): string => `PDF ${item.page}ページ（画像あり）`;
export function imageMarkup(item: ImageItem): string {
  if (item.cropped) {
    return `<figure class="cropped-image" data-page="${item.page}"><img src="${escapeHtml(item.image.dataUrl)}" width="${item.image.width}" height="${item.image.height}" alt="［画像］" style="display:block;max-width:100%;height:auto;margin:auto"></figure>`;
  }
  const label = escapeHtml(imageCaption(item));
  return `<figure class="page-image" data-page="${item.page}"><img src="${escapeHtml(item.image.dataUrl)}" width="${item.image.width}" height="${item.image.height}" alt="${label}" style="display:block;max-width:100%;height:auto;margin:auto"></figure>`;
}
export const tableCaption = (item: TableItem) =>
  `PDF ${item.page} ページ${item.reference ? '（参考表）' : ''}` +
  (item.series ? `（連続ページの表 ${item.series[0]}〜${item.series[1]} ページ）` : '');
export function tableMarkup(item: TableItem): string {
  const rows = item.rows
    .map(
      (row, r) =>
        `<tr>${row.map((cell, c) => (cell ? `<td data-cell="${r}:${c}" rowspan="${cell.rowspan}" colspan="${cell.colspan}" style="border:1px solid;padding:.4em .6em;vertical-align:top;white-space:pre-wrap;overflow-wrap:anywhere">${inline(cell.parts, false)}</td>` : '')).join('')}</tr>`,
    )
    .join('');
  return `<div class="physical-table-scroll body-table" data-page="${item.page}" style="overflow-x:auto"><table aria-label="${escapeHtml(tableCaption(item))}" style="border-collapse:collapse;width:100%"><tbody>${rows}</tbody></table></div>`;
}
export const markdown = (items: DocumentItem[]): string =>
  items
    .map((item) =>
      item.kind === 'image'
        ? imageMarkup(item)
        : item.kind === 'table'
          ? tableMarkup(item)
          : (item.kind === 'heading' ? '## ' : '') + inline(item.parts, true),
    )
    .join('\n\n') + '\n';
export const html = (items: DocumentItem[]): string =>
  items
    .map((item) => {
      if (item.kind === 'image') return imageMarkup(item);
      if (item.kind === 'table') return tableMarkup(item);
      const tag = item.kind === 'heading' ? 'h2' : 'p';
      const centered = item.kind === 'paragraph' && item.centered;
      return `<${tag}${centered ? ' class="centered"' : ''} style="white-space:pre-wrap${centered ? ';text-align:center' : ''}">${inline(item.parts, false)}</${tag}>`;
    })
    .join('\n');
export const plainText = (items: DocumentItem[]): string =>
  items
    .map((item) =>
      item.kind === 'image'
        ? '［画像］'
        : item.kind === 'table'
          ? item.rows
              .map((row) => row.map((c) => JSON.stringify(c ? c.parts.map((p) => p.text).join('') : '')).join('\t'))
              .join('\n')
          : item.parts.map((p) => p.text).join(''),
    )
    .join('\n\n');
