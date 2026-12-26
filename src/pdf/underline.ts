import type { PositionedGlyph } from './source-glyphs.js';
import {
  type Raster,
  type Geometry,
  type Band,
  type RawItem,
  uniformFullwidth,
  type IndexedItem,
  sameSourcePosition,
  type Part,
} from './core-types.js';

/** Dark continuous horizontal intervals in the actual rendered page. */
export function scanBands(r: Raster, g: Geometry): Band[] {
  const { data, width, height, scale } = r,
    em = g.height;
  if (!(em > 0) || !(scale > 0)) return [];
  const left = Math.max(0, Math.floor((g.x0 - em * 2) * scale));
  const right = Math.min(width, Math.ceil((g.x1 + em * 2) * scale));
  const top = Math.max(0, Math.ceil((g.y + em * 0.01) * scale));
  const bottom = Math.min(height, Math.floor((g.y + em * 0.32) * scale) + 1);
  const bands: Band[] = [];
  for (let y = top; y < bottom; y++) {
    let start = -1;
    const add = (end: number) => {
      if (start < 0 || end - start < em * 0.65 * scale) return;
      const x0 = start / scale,
        x1 = end / scale,
        y0 = y / scale,
        y1 = (y + 1) / scale;
      const existing = bands.find(
        (b) => Math.abs(b.y1 - y0) < 1e-6 && Math.abs(b.x0 - x0) <= em * 0.12 && Math.abs(b.x1 - x1) <= em * 0.12,
      );
      if (existing) {
        existing.x0 = Math.min(existing.x0, x0);
        existing.x1 = Math.max(existing.x1, x1);
        existing.y1 = y1;
      } else bands.push({ x0, x1, y0, y1 });
    };
    for (let x = left; x <= right; x++) {
      const i = (y * width + x) * 4;
      const dark = x < right && data[i + 3] > 128 && data[i] < 160 && data[i + 1] < 160 && data[i + 2] < 160;
      if (dark && start < 0) start = x;
      if (!dark && start >= 0) {
        add(x);
        start = -1;
      }
    }
  }
  return bands.filter((b) => b.y1 - b.y0 <= em * 0.2 + 1e-6).sort((a, b) => a.x0 - b.x0);
}
export function coveredRange(item: RawItem, band: Band): [number, number] | null | undefined {
  const end = item.x + item.width,
    tol = item.height * 0.18;
  const overlap = Math.min(end, band.x1) - Math.max(item.x, band.x0);
  if (overlap <= 0 || overlap <= tol) return undefined;
  if (band.x0 <= item.x + tol && band.x1 >= end - tol) return [0, item.text.length];
  const chars = Array.from(item.text),
    advance = item.width / chars.length;
  if (!uniformFullwidth.test(item.text) || advance < item.height * 0.75 || advance > item.height * 1.25) return null;
  const left = Math.max(0, (band.x0 - item.x) / advance),
    right = Math.min(chars.length, (band.x1 - item.x) / advance);
  const a = Math.round(left),
    b = Math.round(right);
  if (Math.abs(a - left) * advance > tol || Math.abs(b - right) * advance > tol || a >= b) return null;
  return [chars.slice(0, a).join('').length, chars.slice(0, b).join('').length];
}
/** Bind the original row to every extracted item before using glyph boundaries. */
export interface UnderlineRow {
  glyphs: PositionedGlyph[];
  items: Map<number, [number, number]>;
  outerSpaces: number;
}
export function bindUnderlineRow(
  items: IndexedItem[],
  g: Geometry,
  glyphs: PositionedGlyph[] | null,
): UnderlineRow | null {
  if (!glyphs) return null;
  const equal = sameSourcePosition;
  const row = glyphs.filter((p) => equal(p.y, g.y)).sort((a, b) => a.x0 - b.x0);
  if (
    !row.length ||
    row.some((p, i) => !Number.isFinite(p.x0 + p.x1) || p.x1 <= p.x0 || (i > 0 && !equal(row[i - 1].x1, p.x0)))
  )
    return null;
  const first = row.findIndex((p) => equal(p.x0, g.x0));
  if (first < 0) return null;
  const bounds = new Map<number, [number, number]>();
  let at = first;
  for (const { item, index } of items) {
    if (!equal(item.y, g.y) || !row[at] || !equal(row[at].x0, item.x)) return null;
    const start = at;
    let text = '';
    while (at < row.length && text.length < item.text.length) text += row[at++].text;
    if (at === start || text !== item.text || !equal(row[at - 1].x1, item.x + item.width)) return null;
    bounds.set(index, [start, at]);
  }
  if (at === first || !equal(row[at - 1].x1, g.x1)) return null;
  const outer = [...row.slice(0, first), ...row.slice(at)];
  return outer.every((p) => p.text === ' ' || p.text === '\u3000')
    ? { glyphs: row, items: bounds, outerSpaces: outer.length }
    : null;
}
/** A full-row underline may extend to literal outer spaces omitted by extraction. */
export function sourceUnderlineExtent(band: Band, row: UnderlineRow | null): boolean {
  return (
    !!row &&
    row.outerSpaces > 0 &&
    sameSourcePosition(row.glyphs[0].x0, band.x0) &&
    sameSourcePosition(row.glyphs.at(-1)!.x1, band.x1)
  );
}
/** Never divide a proportional item by character count: use unique original edges. */
export function sourceUnderlineRange(index: number, band: Band, row: UnderlineRow | null): [number, number] | null {
  const bounds = row?.items.get(index);
  if (!row || !bounds) return null;
  const starts = row.glyphs.flatMap((p, i) => (sameSourcePosition(p.x0, band.x0) ? [i] : []));
  const ends = row.glyphs.flatMap((p, i) => (sameSourcePosition(p.x1, band.x1) ? [i + 1] : []));
  if (starts.length !== 1 || ends.length !== 1 || starts[0] >= ends[0]) return null;
  const [first, last] = bounds,
    a = Math.max(first, starts[0]),
    b = Math.min(last, ends[0]);
  if (a >= b) return null;
  const offset = (end: number) => row.glyphs.slice(first, end).reduce((sum, p) => sum + p.text.length, 0);
  return [offset(a), offset(b)];
}
export type UnderlineBand = { band: Band; ranges: Map<number, [number, number]> };
export function markContinuousSpaces(
  result: Part[],
  items: IndexedItem[],
  g: Geometry,
  continuous: UnderlineBand[],
): void {
  // A continuous painted mark can cover a restored space between two
  // established text ranges. Never join separate marks or mark an unknown gap.
  if (!continuous.length) return;
  const raw = new Map(items.map(({ index, item }) => [index, item]));
  const isSpace = (p: Part): p is Extract<Part, { origin: 'geometry' | 'glyph' }> =>
    (p.origin === 'geometry' || p.origin === 'glyph') &&
    /^[ \u3000]+$/u.test(p.text) &&
    Number.isFinite(p.x0 + p.x1) &&
    p.x1 > p.x0;
  for (let i = 1; i < result.length - 1; i++) {
    if (!isSpace(result[i])) continue;
    const spaces: Extract<Part, { origin: 'geometry' | 'glyph' }>[] = [];
    let end = i;
    while (end < result.length) {
      const p = result[end];
      if (!isSpace(p)) break;
      spaces.push(p);
      end++;
    }
    const left = result[i - 1],
      right = result[end];
    i = end - 1;
    if (
      left.origin !== 'extracted' ||
      right?.origin !== 'extracted' ||
      !left.underline ||
      !right.underline ||
      !/\S$/u.test(left.text) ||
      !/^\S/u.test(right.text)
    )
      continue;
    const a = raw.get(left.item),
      b = raw.get(right.item);
    if (
      !a ||
      !b ||
      left.end !== a.text.length ||
      right.start !== 0 ||
      !sameSourcePosition(a.y, g.y) ||
      !sameSourcePosition(b.y, g.y)
    )
      continue;
    if (spaces.some((p) => p.item !== undefined && (!raw.has(p.item) || !sameSourcePosition(raw.get(p.item)!.y, g.y))))
      continue;
    const x0 = spaces[0].x0,
      x1 = spaces.at(-1)!.x1;
    if (
      !sameSourcePosition(x0, a.x + a.width) ||
      !sameSourcePosition(x1, b.x) ||
      spaces.some((p, j) => j > 0 && !sameSourcePosition(spaces[j - 1].x1, p.x0))
    )
      continue;
    if (
      continuous.some(
        ({ band, ranges }) =>
          band.x0 <= x0 &&
          band.x1 >= x1 &&
          ranges.get(left.item)?.[1] === left.end &&
          ranges.get(right.item)?.[0] === right.start,
      )
    ) {
      for (const space of spaces) space.underline = true;
    }
  }
}
export function confirmedBands(raster: Raster, g: Geometry, paths: Band[], line: number, issues: string[]): Band[] {
  const em = g.height;
  const center = (p: Band) => (p.y0 + p.y1) / 2;
  const near = paths.filter(
    (p) =>
      p.x0 < g.x1 &&
      p.x1 > g.x0 &&
      p.x1 - p.x0 >= em * 0.65 &&
      center(p) >= g.y + em * 0.01 &&
      center(p) <= g.y + em * 0.6,
  );
  if (near.some((p) => p.y1 - p.y0 > em * 0.2)) issues.push(`行${line}: 太い下線候補の範囲が未解決`);
  if (near.some((p) => p.y1 - p.y0 <= em * 0.2 && center(p) > g.y + em * 0.32))
    issues.push(`行${line}: 確認帯外の下線候補`);
  const candidates = paths
    .filter(
      (p) =>
        p.x1 >= g.x0 - em * 0.35 &&
        p.x0 <= g.x1 + em * 0.35 &&
        p.y1 - p.y0 <= em * 0.2 &&
        (p.y0 + p.y1) / 2 >= g.y + em * 0.01 &&
        (p.y0 + p.y1) / 2 <= g.y + em * 0.32,
    )
    .sort((a, b) => a.x0 - b.x0);
  const merged: Band[] = [];
  for (const p of candidates) {
    const last = merged.at(-1);
    if (last && p.x0 <= last.x1 + em * 0.08 && Math.abs((p.y0 + p.y1 - last.y0 - last.y1) / 2) <= em * 0.08) {
      last.x1 = Math.max(last.x1, p.x1);
      last.y0 = Math.min(last.y0, p.y0);
      last.y1 = Math.max(last.y1, p.y1);
    } else merged.push({ ...p });
  }
  if (!merged.some((path) => path.x1 - path.x0 >= em * 0.65)) return [];
  const pixels = scanBands(raster, g);
  const result: Band[] = [];
  for (const path of merged) {
    if (path.x1 - path.x0 < em * 0.65) continue;
    const match = pixels.some(
      (b) =>
        Math.abs(b.x0 - path.x0) <= em * 0.18 &&
        Math.abs(b.x1 - path.x1) <= em * 0.18 &&
        Math.abs((b.y0 + b.y1 - path.y0 - path.y1) / 2) <= em * 0.12,
    );
    if (match) result.push(path);
    else issues.push(`行${line}: 独立描画パスと画素帯の不一致（下線未解決）`);
  }
  return result;
}
