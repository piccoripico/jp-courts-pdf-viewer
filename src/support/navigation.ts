import type { DocumentItem, Page, Part, NavigationEvidence } from '../layout/core.js';

const properties = [
  'judgmentStart',
  'issueOutcomeText',
  'statement',
  'precedentChange',
  'rdfs:label',
  'defectExample',
] as const;
export type Anchor = { property: (typeof properties)[number]; text: string };
export function isAnchor(value: unknown): value is Anchor {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const x = value as Record<string, unknown>;
  return (
    Object.keys(x).length === 2 &&
    properties.some((p) => p === x.property) &&
    typeof x.text === 'string' &&
    !!x.text.trim()
  );
}
// Only printing whitespace and one-to-one ASCII width normalize; never NFKC or IVS removal.
const normalize = (s: string) =>
  s.replace(/[\uFF01-\uFF5E]/gu, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/\s/gu, '');
export type Address = [page: number, line: number, item: number, offset: number];
export type DisplaySpan = { item: number; cell?: [number, number]; start: number; end: number };
type Character = {
  address: Address;
  item: number;
  cell?: [number, number];
  offset: number;
  startBoundary: boolean;
  endBoundary: boolean;
};
type Run = { text: string; characters: Character[]; boundaries: Set<number> };
export type Hit = { key: string; addresses: Address[]; spans: DisplaySpan[] };
export type SearchResult = { mode: 'direct' | 'find' | 'none'; hits: Hit[] };
export type NavigationIndex = { runs: Run[]; complete: boolean; duplicates: Set<string>; judgmentStarts: Set<string> };
const segmenter = new Intl.Segmenter('ja', { granularity: 'grapheme' });
function boundaries(text: string): Set<number> {
  const result = new Set([text.length]);
  for (const s of segmenter.segment(text)) result.add(s.index);
  return result;
}
const addressKey = ([page, line, item, offset]: Address) => `${page}:${line}:${item}:${offset}`;
const rawKey = ([page, , item, offset]: Address) => `${page}:${item}:${offset}`;
const complex = (p: Page) =>
  !!(
    p.image ||
    p.tablePreview ||
    p.physicalTables?.length ||
    p.referenceTables?.length ||
    p.issues.some((s) => /読み順未解決|非横書き/u.test(s))
  );
function bound(part: Part, page: Page | undefined): part is Extract<Part, { origin: 'extracted' }> {
  return (
    part.origin === 'extracted' &&
    !!page &&
    Number.isInteger(part.start) &&
    Number.isInteger(part.end) &&
    part.start >= 0 &&
    part.end >= part.start &&
    part.end <= (page.raw[part.item]?.text.length ?? -1) &&
    page.raw[part.item].text.slice(part.start, part.end) === part.text
  );
}
/** Index display text only where each nonwhite unit is bound to an original physical row. */
export function buildNavigation(items: DocumentItem[], pages: Page[], evidence?: NavigationEvidence): NavigationIndex {
  const byPage = new Map(pages.map((p) => [p.number, p])),
    ranks = new Map<string, number>(),
    accounted = new Set<string>(),
    complexPages = new Set(pages.filter(complex).map((p) => p.number));
  const rawBoundaries = new Map<string, Set<number>>(),
    judgmentStarts = new Set<string>();
  let complete = pages.length > 0 && byPage.size === pages.length,
    rank = 0;
  const account = (key: string) => {
    if (accounted.has(key)) complete = false;
    accounted.add(key);
  };
  for (const [index, page] of pages.entries()) {
    if (page.number !== index + 1 || complexPages.has(page.number) || page.blank || page.issues.length)
      complete = false;
    for (const [i, line] of page.lines.entries()) {
      let first = true;
      for (const part of line.parts) {
        if (part.origin === 'inline-image') {
          complete = false;
          continue;
        }
        if (!normalize(part.text)) continue;
        if (!bound(part, page) || part.page !== page.number || part.line !== i + 1) {
          complete = false;
          continue;
        }
        for (let c = 0; c < part.text.length; c++)
          if (normalize(part.text[c])) {
            const address: Address = [part.page, part.line, part.item, part.start + c];
            account(rawKey(address));
            if (line.kind !== 'footer') {
              const key = addressKey(address);
              if (ranks.has(key)) complete = false;
              ranks.set(key, rank++);
              if (first && evidence?.judgmentStarts.has(line)) judgmentStarts.add(key);
              first = false;
            }
          }
      }
    }
    for (const item of page.marginLineNumbers ?? []) {
      const raw = page.raw[item];
      if (!raw) {
        complete = false;
        continue;
      }
      for (let c = 0; c < raw.text.length; c++) if (normalize(raw.text[c])) account(`${page.number}:${item}:${c}`);
    }
    for (const [item, raw] of page.raw.entries())
      for (let c = 0; c < raw.text.length; c++)
        if (normalize(raw.text[c]) && !accounted.has(`${page.number}:${item}:${c}`)) complete = false;
  }
  const runs: Run[] = [],
    seen = new Set<string>(),
    duplicates = new Set<string>();
  let text = '',
    characters: Character[] = [],
    previous: Address | undefined,
    previousRank = -1,
    displayCount = 0;
  const flush = () => {
    if (text) runs.push({ text, characters, boundaries: boundaries(text) });
    text = '';
    characters = [];
    previous = undefined;
    previousRank = -1;
  };
  const append = (parts: Part[], item: number, cell?: [number, number]) => {
    let offset = 0;
    const displayBoundaries = boundaries(parts.map((p) => (p.origin === 'inline-image' ? '' : p.text)).join(''));
    for (const part of parts) {
      if (part.origin === 'inline-image') {
        complete = false;
        flush();
        continue;
      }
      const start = offset;
      offset += part.text.length;
      if (!normalize(part.text)) continue;
      const page = byPage.get(part.page);
      if (!bound(part, page)) {
        complete = false;
        flush();
        continue;
      }
      const rawId = `${part.page}:${part.item}`;
      let raw = rawBoundaries.get(rawId);
      if (!raw) {
        raw = boundaries(page!.raw[part.item].text);
        rawBoundaries.set(rawId, raw);
      }
      for (let c = 0; c < part.text.length; c++) {
        const value = normalize(part.text[c]);
        if (!value) continue;
        const address: Address = [part.page, part.line, part.item, part.start + c],
          key = addressKey(address),
          at = ranks.get(key);
        if (at === undefined) {
          complete = false;
          flush();
          continue;
        }
        if (seen.has(key)) {
          duplicates.add(key);
          complete = false;
          flush();
          continue;
        }
        seen.add(key);
        if (at !== displayCount++) complete = false;
        if (previous) {
          const across = previous[0] !== address[0];
          const continuation =
            across &&
            address[0] === previous[0] + 1 &&
            !complexPages.has(previous[0]) &&
            !complexPages.has(address[0]) &&
            evidence?.pageWraps.get(byPage.get(previous[0])!.lines[previous[1] - 1]) === page!.lines[address[1] - 1];
          const localContinuation =
            !across && address[1] === previous[1] + 1 && evidence?.localWraps.has(page!.lines[address[1] - 1]);
          // Table ownership already proves the original cell sequence. Its ranks may
          // skip interleaved neighbouring cells, but never cross a cell boundary.
          const barrier = cell
            ? across || at <= previousRank
            : across
              ? !continuation
              : previous[1] > address[1] ||
                previous[1] + 1 < address[1] ||
                (complexPages.has(part.page) && previous[1] !== address[1] && !localContinuation);
          if (barrier || (!cell && at !== previousRank + 1)) flush();
        }
        text += value;
        characters.push({
          address,
          item,
          ...(cell ? { cell } : {}),
          offset: start + c,
          startBoundary: raw.has(part.start + c) && displayBoundaries.has(start + c),
          endBoundary: raw.has(part.start + c + 1) && displayBoundaries.has(start + c + 1),
        });
        previous = address;
        previousRank = at;
      }
    }
  };
  for (const [item, block] of items.entries()) {
    if (block.kind === 'image') {
      complete = false;
      flush();
      continue;
    }
    if (block.kind === 'table') {
      complete = false;
      flush();
      for (const [r, row] of block.rows.entries())
        for (const [c, cell] of row.entries())
          if (cell) {
            append(cell.parts, item, [r, c]);
            flush();
          }
    } else append(block.parts, item);
  }
  flush();
  return { runs, complete: complete && displayCount === rank, duplicates, judgmentStarts };
}
function occurrences(text: string, target: string): number[] {
  const starts: number[] = [];
  for (let start = text.indexOf(target); start >= 0; start = text.indexOf(target, start + 1)) starts.push(start);
  return starts;
}
export function searchNavigation(index: NavigationIndex, anchor: Anchor): SearchResult {
  const target = normalize(anchor.text),
    hits: Hit[] = [];
  if (!target) return { mode: 'none', hits };
  for (const run of index.runs)
    for (const start of occurrences(run.text, target)) {
      const end = start + target.length;
      if (
        !run.boundaries.has(start) ||
        !run.boundaries.has(end) ||
        !run.characters[start].startBoundary ||
        !run.characters[end - 1].endBoundary
      )
        continue;
      const characters = run.characters.slice(start, end),
        addresses = characters.map((c) => c.address);
      if (addresses.some((a) => index.duplicates.has(addressKey(a)))) continue;
      const spans: DisplaySpan[] = [];
      for (const c of characters) {
        const last = spans.at(-1);
        if (last?.item === c.item && last.cell?.[0] === c.cell?.[0] && last.cell?.[1] === c.cell?.[1])
          last.end = c.offset + 1;
        else spans.push({ item: c.item, ...(c.cell ? { cell: c.cell } : {}), start: c.offset, end: c.offset + 1 });
      }
      hits.push({ key: JSON.stringify(addresses), addresses, spans });
    }
  if (!hits.length) return { mode: 'none', hits };
  // An artificial concatenation can reveal possible extra occurrences across barriers,
  // never certify a new occurrence. Unknown judgment-start structure remains Find.
  const unique =
    index.complete &&
    hits.length === 1 &&
    (anchor.property !== 'judgmentStart' || index.judgmentStarts.has(addressKey(hits[0].addresses[0]))) &&
    occurrences(index.runs.map((r) => r.text).join(''), target).length === 1;
  return { mode: unique ? 'direct' : 'find', hits };
}
export function selectedHit(hits: readonly Pick<Hit, 'key'>[], key: string | undefined): number {
  return key === undefined ? -1 : hits.findIndex((h) => h.key === key);
}
export function moveHit(
  hits: readonly Pick<Hit, 'key'>[],
  key: string | undefined,
  direction: 1 | -1,
): string | undefined {
  if (!hits.length) return undefined;
  const selected = selectedHit(hits, key),
    start = selected < 0 ? (direction === 1 ? -1 : 0) : selected;
  return hits[(start + direction + hits.length) % hits.length].key;
}
