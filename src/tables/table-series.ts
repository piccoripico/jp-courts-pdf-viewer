import type { Page, DocumentItem } from '../layout/core.js';
import type { PhysicalTable } from '../pdf/paths.js';

export interface TableReference {
  page: Page;
  table: PhysicalTable;
}
const near = (a: number, b: number) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= 0.05 + 1e-7;
function firstRow(table: PhysicalTable): string[][] | null {
  const row = table.literalRows?.[0];
  if (
    table.spans?.length ||
    table.rows.length < 2 ||
    !row ||
    row.length !== table.xs.length - 1 ||
    row.length === 0 ||
    table.ys.length < 3
  )
    return null;
  const text = row.map((cell) => cell.map((line) => line.text));
  return text.every((cell) => cell.some((line) => line.trim())) ? text : null;
}
function sameStructure(a: TableReference, b: TableReference): boolean {
  const h = firstRow(a.table),
    k = firstRow(b.table);
  return (
    h !== null &&
    k !== null &&
    JSON.stringify(h) === JSON.stringify(k) &&
    near(a.page.width, b.page.width) &&
    near(a.page.height, b.page.height) &&
    a.table.xs.length === b.table.xs.length &&
    a.table.xs.every((x, i) => near(x, b.table.xs[i])) &&
    near(a.table.ys[0], b.table.ys[0]) &&
    near(a.table.ys[1], b.table.ys[1])
  );
}
function clearJoiningSide({ page, table }: TableReference, after: boolean): boolean {
  const owned = new Set(table.rows.flat(3));
  const footer = new Set(
    page.lines
      .filter((line) => line.kind === 'footer')
      .flatMap((line) => line.parts.flatMap((part) => (part.origin === 'extracted' ? [part.item] : []))),
  );
  const edge = after ? table.ys[0] : table.ys.at(-1)!;
  return page.raw.every(
    (item, i) =>
      !item.text.trim() ||
      owned.has(i) ||
      footer.has(i) ||
      (Number.isFinite(item.y) && (after ? item.y < edge : item.y > edge)),
  );
}
/** Reference-only series: no logical row merges, deduplication, or output changes. */
export function groupPhysicalTables(pages: Page[]): TableReference[][] {
  const groups: TableReference[][] = [];
  for (const page of pages)
    for (const table of page.physicalTables ?? []) {
      const current = { page, table },
        group = groups.at(-1),
        previous = group?.at(-1);
      if (
        group &&
        previous &&
        page.number === previous.page.number + 1 &&
        previous.page.physicalTables?.length === 1 &&
        page.physicalTables?.length === 1 &&
        sameStructure(group[0], current) &&
        clearJoiningSide(previous, true) &&
        clearJoiningSide(current, false)
      )
        group.push(current);
      else groups.push([current]);
    }
  return groups;
}

// Reference grids have no strict literal header proof. A chronological first
// column can independently establish continuity; equal grid geometry alone cannot.
function dateRange({ page, table }: TableReference): [number, number] | null {
  const dates: number[] = [];
  for (const [r, row] of table.rows.entries()) {
    const cell = row[0];
    if (!cell) return null;
    if (!cell.length) {
      if (!table.spans?.some((s) => s.col === 0 && s.row < r && r < s.row + s.rowspan)) return null;
      continue;
    }
    const text = cell
      .flat()
      .map((i) => page.raw[i]?.text ?? '')
      .join('')
      .normalize('NFKC')
      .trim();
    const m = /^([0-9]{1,2})月([0-9]{1,2})日$/u.exec(text);
    if (!m) return null;
    const month = Number(m[1]),
      day = Number(m[2]),
      date = new Date(Date.UTC(2000, month - 1, day));
    if (date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
    const ordinal = date.getTime() / 86400000;
    if (dates.length && ordinal <= dates.at(-1)!) return null;
    dates.push(ordinal);
  }
  return dates.length ? [dates[0], dates.at(-1)!] : null;
}
export function groupReferenceTables(pages: Page[]): TableReference[][] {
  const groups: TableReference[][] = [];
  for (const page of pages)
    for (const table of page.referenceTables ?? []) {
      const current = { page, table },
        group = groups.at(-1),
        previous = group?.at(-1);
      const a = previous && dateRange(previous),
        b = dateRange(current),
        base = group?.[0];
      const unique = (p: Page) =>
        (p.referenceTables?.length ?? 0) === 1 && !p.physicalTables?.length && !p.image && !p.blank;
      if (
        group &&
        previous &&
        base &&
        a &&
        b &&
        b[0] === a[1] + 1 &&
        page.number === previous.page.number + 1 &&
        unique(page) &&
        unique(previous.page) &&
        near(base.page.width, page.width) &&
        near(base.page.height, page.height) &&
        base.table.xs.length === table.xs.length &&
        base.table.xs.every((x, i) => near(x, table.xs[i])) &&
        near(base.table.ys[0], table.ys[0]) &&
        clearJoiningSide(previous, true) &&
        clearJoiningSide(current, false)
      )
        group.push(current);
      else groups.push([current]);
    }
  return groups;
}

export interface PageTablePlacement {
  page: number;
  before: number;
  preview?: true;
  tables: { reference: TableReference; series?: [number, number] }[];
}
/** Place references at source-page boundaries without changing document items. */
export function tablePagePlacements(items: readonly DocumentItem[], pages: Page[]): PageTablePlacement[] {
  const byPage = new Map<number, PageTablePlacement['tables']>();
  const promoted = new Set(items.flatMap((i) => (i.kind === 'table' ? [`${i.page}:${i.source}:${i.index}`] : [])));
  for (const group of groupPhysicalTables(pages)) {
    const series: [number, number] | undefined =
      group.length > 1 ? [group[0].page.number, group.at(-1)!.page.number] : undefined;
    for (const reference of group) {
      const n = reference.page.number;
      if (promoted.has(`${n}:physical:${reference.page.physicalTables!.indexOf(reference.table)}`)) continue;
      let list = byPage.get(n);
      if (!list) {
        list = [];
        byPage.set(n, list);
      }
      list.push({ reference, series });
    }
  }
  for (const group of groupReferenceTables(pages)) {
    const series: [number, number] | undefined =
      group.length > 1 ? [group[0].page.number, group.at(-1)!.page.number] : undefined;
    for (const reference of group) {
      const { page, table } = reference;
      if (promoted.has(`${page.number}:reference:${page.referenceTables!.indexOf(table)}`)) continue;
      let list = byPage.get(page.number);
      if (!list) {
        list = [];
        byPage.set(page.number, list);
      }
      list.push({ reference, series });
    }
  }
  const previews = new Set(
    pages
      .filter(
        (p) =>
          p.tablePreview ||
          (!p.physicalTables?.length &&
            !p.referenceTables?.length &&
            p.issues.some((i) => i.includes('罫線付きの表・格子構造'))),
      )
      .map((p) => p.number),
  );
  for (const n of previews) if (!byPage.has(n)) byPage.set(n, []);
  const result: PageTablePlacement[] = [];
  let before = 0;
  const startPage = (item: DocumentItem) =>
    item.kind === 'image' || item.kind === 'table' ? item.page : (item.parts[0]?.page ?? Number.POSITIVE_INFINITY);
  for (const [page, tables] of [...byPage.entries()].sort(([a], [b]) => a - b)) {
    while (before < items.length && startPage(items[before]) <= page) before++;
    result.push({ page, before, tables, ...(previews.has(page) ? { preview: true as const } : {}) });
  }
  return result;
}
