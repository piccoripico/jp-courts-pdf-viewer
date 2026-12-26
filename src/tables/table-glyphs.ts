import type { RawItem } from '../layout/core.js';
import type { OperatorList, PhysicalTable, LiteralLine } from '../pdf/paths.js';
import {
  positionedGlyphs,
  literalEvidenceEligible,
  type PositionedGlyph,
  type Viewport,
  type FontLookup,
  type PageSize,
} from '../pdf/source-glyphs.js';

const nonwhite = (s: string) => s.replace(/\s/gu, '');
const cellIndex = (bounds: number[], v: number) =>
  bounds.findIndex((b, i) => i + 1 < bounds.length && b < v && v < bounds[i + 1]);
const contact = 0.5;
/** Complete source glyph evidence, or null. No claim about semantic paragraphs or line wrapping. */
export function tableGlyphLines(
  table: PhysicalTable,
  raw: RawItem[],
  list: OperatorList,
  ops: Record<string, number>,
  viewport: Viewport,
  fontLookup: FontLookup,
  pageSize?: PageSize,
  precomputed?: PositionedGlyph[] | null,
): LiteralLine[][][] | null {
  const glyphs =
    precomputed !== undefined ? precomputed : positionedGlyphs(list, ops, viewport, fontLookup, undefined, pageSize);
  if (!glyphs || !literalEvidenceEligible(glyphs) || glyphs.some((g) => Array.from(g.text).length !== 1)) return null;
  const { xs, ys, rows } = table;
  interface Group {
    rawLine: number | null;
    y: number;
    glyphs: PositionedGlyph[];
  }
  const groups: Group[][][] = rows.map((row) =>
    row.map((cell) => cell.map((line, i) => ({ rawLine: i, y: raw[line[0]].y, glyphs: [] }))),
  );
  const sameBaseline = (a: number, b: number) => Math.abs(a - b) <= 0.05 + 1e-7;
  for (const glyph of glyphs) {
    if (glyph.y < ys[0] || glyph.y > ys.at(-1)! || glyph.x1 < xs[0] || glyph.x0 > xs.at(-1)!) continue;
    const r = cellIndex(ys, glyph.y),
      c = cellIndex(xs, (glyph.x0 + glyph.x1) / 2);
    if (r < 0 || c < 0 || glyph.x0 < xs[c] - contact || glyph.x1 > xs[c + 1] + contact) return null;
    const cell = groups[r][c];
    const matches = cell.filter((group) =>
      group.rawLine === null
        ? sameBaseline(group.y, glyph.y)
        : rows[r][c][group.rawLine].some((i) => sameBaseline(raw[i].y, glyph.y)),
    );
    if (matches.length > 1) return null;
    if (matches.length === 1) {
      if (matches[0].rawLine === null && nonwhite(glyph.text)) return null;
      matches[0].glyphs.push(glyph);
    } else {
      if (nonwhite(glyph.text)) return null;
      cell.push({ rawLine: null, y: glyph.y, glyphs: [glyph] });
    }
  }
  const result: LiteralLine[][][] = [];
  for (let r = 0; r < rows.length; r++) {
    const row: LiteralLine[][] = [];
    result.push(row);
    for (let c = 0; c < rows[r].length; c++) {
      const cell: LiteralLine[] = [];
      row.push(cell);
      for (const group of groups[r][c].sort((a, b) => a.y - b.y)) {
        const glyphs = group.glyphs.sort((a, b) => a.x0 - b.x0 || a.operator - b.operator || a.index - b.index);
        if (glyphs.some((g, i) => i > 0 && Math.abs(glyphs[i - 1].x0 - g.x0) < 1e-6 && glyphs[i - 1].text === g.text))
          return null;
        const text = glyphs.map((g) => g.text).join(''),
          items = group.rawLine === null ? [] : rows[r][c][group.rawLine].map((i) => raw[i]);
        if (!glyphs.length || nonwhite(text) !== nonwhite(items.map((i) => i.text).join(''))) return null;
        const anchors = glyphs.filter((g) => nonwhite(g.text));
        let offset = 0;
        for (const item of items) {
          const count = Array.from(nonwhite(item.text)).length;
          if (count && !/^\s/u.test(item.text) && Math.abs(anchors[offset].x0 - item.x) > contact) return null;
          offset += count;
        }
        const runs: LiteralLine['runs'] = [];
        for (const g of glyphs) {
          const last = runs.at(-1);
          if (last?.operator === g.operator && last.end === g.index) last.end = g.index + 1;
          else runs.push({ operator: g.operator, start: g.index, end: g.index + 1 });
        }
        cell.push({ y: glyphs[0].y, rawLine: group.rawLine, text, runs });
      }
    }
  }
  return result;
}
