import type { Block, DocumentItem, Page, Part, TableItem, TableCell } from '../layout/core.js';
import { tableFromCells, type PhysicalTable, type CellSpan } from '../pdf/paths.js';
import { strictTableCandidates } from './table-proof.js';
import { groupPhysicalTables, groupReferenceTables } from './table-series.js';
import { tableWrap } from './table-layout.js';

type Entry = { part: Part; at: number };
type Owner = { cell: TableCell; span: CellSpan; line: number };
type Plan = { first: number; last: number; item: TableItem };
const nonwhite = (s: string) => s.replace(/\s/gu, '');
const increasing = (xs: number[]) =>
  Array.isArray(xs) && xs.length >= 2 && xs.every((x, i) => Number.isFinite(x) && (!i || x > xs[i - 1]));
const overlaps = (a: PhysicalTable, b: PhysicalTable) =>
  a.xs[0] < b.xs.at(-1)! && b.xs[0] < a.xs.at(-1)! && a.ys[0] < b.ys.at(-1)! && b.ys[0] < a.ys.at(-1)!;
const cellKey = (r: number, c: number) => `${r}:${c}`;
/** Confirm the retained source ownership, then use the existing cell geometry proof without a new tolerance. */
function spansFor(t: PhysicalTable, page: Page): CellSpan[] | null {
  if (
    !increasing(t.xs) ||
    !increasing(t.ys) ||
    !Array.isArray(t.rows) ||
    t.rows.length !== t.ys.length - 1 ||
    !Array.isArray(t.boundarySpaces)
  )
    return null;
  const nr = t.ys.length - 1,
    nc = t.xs.length - 1;
  if (
    t.rows.some(
      (row) =>
        !Array.isArray(row) ||
        row.length !== nc ||
        row.some((cell) => !Array.isArray(cell) || cell.some((line) => !Array.isArray(line) || !line.length)),
    )
  )
    return null;
  const occupied = new Set<string>(),
    spans: CellSpan[] = [];
  for (const span of t.spans ?? []) {
    const { row, col, rowspan, colspan } = span;
    if (
      ![row, col, rowspan, colspan].every(Number.isSafeInteger) ||
      row < 0 ||
      col < 0 ||
      rowspan < 1 ||
      colspan < 1 ||
      row + rowspan > nr ||
      col + colspan > nc ||
      rowspan * colspan < 2
    )
      return null;
    for (let r = row; r < row + rowspan; r++)
      for (let c = col; c < col + colspan; c++) {
        const k = cellKey(r, c);
        if (occupied.has(k) || ((r !== row || c !== col) && t.rows[r][c].length)) return null;
        occupied.add(k);
      }
    spans.push(span);
  }
  for (let r = 0; r < nr; r++)
    for (let c = 0; c < nc; c++)
      if (!occupied.has(cellKey(r, c))) spans.push({ row: r, col: c, rowspan: 1, colspan: 1 });
  const actual = tableFromCells(t.xs, t.ys, spans, page.raw);
  if (
    !actual ||
    JSON.stringify(actual.rows) !== JSON.stringify(t.rows) ||
    JSON.stringify(actual.boundarySpaces) !== JSON.stringify(t.boundarySpaces)
  )
    return null;
  return spans;
}
function project(page: Page, t: PhysicalTable, entries: Entry[], item: TableItem, paragraph: boolean): Plan | null {
  const spans = spansFor(t, page);
  if (!spans) return null;
  const owners = new Map<number, Owner>(),
    byCell = new Map<TableCell, Map<number, Entry[]>>();
  const boundaries = new Set(t.boundarySpaces);
  for (const span of spans) {
    const { row, col, rowspan, colspan } = span,
      cell = { rowspan, colspan, parts: [] as Part[] };
    item.rows[row][col] = cell;
    byCell.set(cell, new Map());
    for (const [line, raw] of t.rows[row][col].entries())
      for (const i of raw) {
        if (owners.has(i) || boundaries.has(i)) return null;
        owners.set(i, { cell, span, line });
      }
  }
  const taken = new Set<number>(),
    seen = new Map<number, Set<number>>();
  const add = (e: Entry, o: Owner) => {
    const lines = byCell.get(o.cell)!;
    let parts = lines.get(o.line);
    if (!parts) {
      parts = [];
      lines.set(o.line, parts);
    }
    parts.push(e);
    taken.add(e.at);
  };
  const lineOwners = new Map<number, Set<Owner>>();
  for (const e of entries) {
    const p = e.part;
    if (!('item' in p) || p.item === undefined) continue;
    const owner = owners.get(p.item);
    if (!owner) {
      if (boundaries.has(p.item)) {
        if (p.underline || nonwhite(p.text)) return null;
        taken.add(e.at);
      }
      continue;
    }
    const raw = page.raw[p.item];
    if (p.origin === 'extracted') {
      if (
        !Number.isInteger(p.start) ||
        !Number.isInteger(p.end) ||
        p.start < 0 ||
        p.end < p.start ||
        p.end > raw.text.length ||
        raw.text.slice(p.start, p.end) !== p.text
      )
        return null;
      let offsets = seen.get(p.item);
      if (!offsets) {
        offsets = new Set();
        seen.set(p.item, offsets);
      }
      for (let i = p.start; i < p.end; i++) {
        if (offsets.has(i)) return null;
        offsets.add(i);
      }
    } else if (
      nonwhite(p.text) ||
      (nonwhite(raw.text) &&
        !(
          p.origin === 'geometry' &&
          p.text === '' &&
          p.start !== undefined &&
          p.end !== undefined &&
          !nonwhite(raw.text.slice(p.start, p.end))
        ))
    )
      return null;
    else if (
      p.origin === 'geometry' &&
      !nonwhite(p.text) &&
      !p.underline &&
      'x0' in p &&
      'x1' in p &&
      (p.x0 < t.xs[owner.span.col] - 0.5 || p.x1 > t.xs[owner.span.col + owner.span.colspan] + 0.5)
    ) {
      taken.add(e.at);
      continue;
    }
    add(e, owner);
    let set = lineOwners.get(p.line);
    if (!set) {
      set = new Set();
      lineOwners.set(p.line, set);
    }
    set.add(owner);
  }
  for (const [i] of owners) {
    const raw = page.raw[i],
      offsets = seen.get(i);
    for (let k = 0; k < raw.text.length; k++) if (nonwhite(raw.text[k]) && !offsets?.has(k)) return null;
  }
  if (!taken.size) return null;
  // Non-raw source spaces or measured layout gaps wholly within a unique cell
  // may stay with that cell; intercell separators are not manufactured as cell text.
  for (const e of entries) {
    const p = e.part;
    if (
      taken.has(e.at) ||
      !('x0' in p) ||
      ('item' in p && p.item !== undefined) ||
      (p.origin !== 'inline-image' && nonwhite(p.text))
    )
      continue;
    const candidates = [...(lineOwners.get(p.line) ?? [])].filter(
      (o) => p.x0 >= t.xs[o.span.col] - 0.5 && p.x1 <= t.xs[o.span.col + o.span.colspan] + 0.5,
    );
    const unique = candidates.filter(
      (o, i) => candidates.findIndex((q) => q.cell === o.cell && q.line === o.line) === i,
    );
    if (unique.length === 1) add(e, unique[0]);
  }
  let first = Number.POSITIVE_INFINITY,
    last = Number.NEGATIVE_INFINITY;
  for (const n of taken) {
    first = Math.min(first, n);
    last = Math.max(last, n);
  }
  if (entries.filter((e) => e.at >= first && e.at <= last).length !== last - first + 1) return null;
  for (const e of entries) {
    if (e.at < first || e.at > last || taken.has(e.at)) continue;
    const p = e.part;
    // The only unassigned things a table may replace are unmarked generated
    // layout separators. Unknown raw or painted source material stays in prose.
    if (
      p.underline ||
      nonwhite(p.text) ||
      !(p.origin === 'line-break' || (p.origin === 'geometry' && p.item === undefined))
    )
      return null;
  }
  // Compare each cell and physical cell line independently against the original raw ordering.
  for (const span of spans) {
    const { row, col } = span,
      cell = item.rows[row][col]!,
      lines = byCell.get(cell)!;
    let previous: { rawLine: number; text: string } | undefined;
    for (const [i, indices] of t.rows[row][col].entries()) {
      const pieces = (lines.get(i) ?? []).sort((a, b) => a.at - b.at).map((e) => e.part);
      const expected = nonwhite(indices.map((k) => page.raw[k].text).join(''));
      if (
        nonwhite(
          pieces
            .filter((p) => p.origin !== 'inline-image')
            .map((p) => p.text)
            .join(''),
        ) !== expected
      )
        return null;
      if (!pieces.length) continue;
      const current = { rawLine: i, text: pieces.map((p) => p.text).join('') };
      if (cell.parts.length && !(paragraph && previous && tableWrap(page, t, row, col, previous, current)))
        cell.parts.push({
          origin: 'line-break',
          page: page.number,
          line: pieces[0].line,
          text: '\n',
          underline: false,
        });
      cell.parts.push(...pieces);
      previous = current;
    }
  }
  if (!item.rows.some((row) => row.some((c) => c?.parts.some((p) => nonwhite(p.text))))) return null;
  return { first, last, item };
}
/** One source interval is replaced by one table item. Rejected candidates keep their original body and reference. */
export function projectTables(items: DocumentItem[], pages: Page[], paragraph: boolean): DocumentItem[] {
  const entries = new Map<number, Entry[]>();
  let at = 0;
  for (const item of items)
    if (item.kind !== 'image' && item.kind !== 'table')
      for (const part of item.parts) {
        let list = entries.get(part.page);
        if (!list) {
          list = [];
          entries.set(part.page, list);
        }
        list.push({ part, at: at++ });
      }
  const series = new Map<PhysicalTable, [number, number]>();
  for (const group of [...groupPhysicalTables(pages), ...groupReferenceTables(pages)])
    if (group.length > 1)
      for (const { table } of group) series.set(table, [group[0].page.number, group.at(-1)!.page.number]);
  const plans: Plan[] = [];
  for (const page of pages) {
    if (page.image || !entries.has(page.number)) continue;
    const candidates = [
      ...(page.physicalTables ?? []).map((table, index) => ({ table, index, source: 'physical' as const })),
      ...(page.referenceTables ?? []).map((table, index) => ({ table, index, source: 'reference' as const })),
    ];
    if (!candidates.length) continue;
    // Invalid geometry cannot prove a distinct candidate or ownership.
    if (candidates.some(({ table }) => !increasing(table.xs) || !increasing(table.ys))) continue;
    const strict = strictTableCandidates(page);
    const pagePlans: Plan[] = [];
    for (const [i, { table, index, source }] of candidates.entries()) {
      if (candidates.some((o, j) => j !== i && overlaps(o.table, table))) continue;
      const item: TableItem = {
        kind: 'table',
        page: page.number,
        source,
        index,
        reference: !strict.has(table),
        rows: Array.from({ length: table.ys.length - 1 }, () =>
          Array<TableCell | null>(table.xs.length - 1).fill(null),
        ),
        ...(series.has(table) ? { series: series.get(table)! } : {}),
      };
      const plan = project(page, table, entries.get(page.number)!, item, paragraph);
      if (plan) pagePlans.push(plan);
    }
    for (const plan of pagePlans)
      if (!pagePlans.some((o) => o !== plan && o.first <= plan.last && o.last >= plan.first)) plans.push(plan);
  }
  if (!plans.length) return items;
  plans.sort((a, b) => a.first - b.first);
  const result: DocumentItem[] = [];
  at = 0;
  let index = 0;
  for (const item of items) {
    if (item.kind === 'image' || item.kind === 'table') {
      result.push(item);
      continue;
    }
    let pending: Block | undefined;
    const flush = () => {
      if (pending?.parts.length) result.push(pending);
      pending = undefined;
    };
    for (const part of item.parts) {
      const plan = plans[index];
      if (plan && at >= plan.first && at <= plan.last) {
        if (at === plan.first) {
          if (
            pending?.parts.every(
              (p) => p.origin === 'geometry' && p.item === undefined && !p.underline && !nonwhite(p.text),
            )
          )
            pending = undefined;
          flush();
          result.push(plan.item);
        }
        if (at === plan.last) index++;
      } else {
        pending ??= { kind: item.kind, ...(item.centered ? { centered: true } : {}), parts: [] };
        pending.parts.push(part);
      }
      at++;
    }
    flush();
  }
  return result;
}
