import type { Page } from '../layout/core.js';
import type { PhysicalTable } from '../pdf/paths.js';
const nonwhite = (s: string) => s.replace(/\s/gu, '');
const increasing = (values: number[]) =>
  values.length >= 2 && values.every((v, i) => Number.isFinite(v) && (i === 0 || v > values[i - 1]));
/** Check the retained extraction evidence before emitting a table. The proof flag is set only by PDF extraction. */
function checkedTable(page: Page, table: PhysicalTable): number[] | null {
  const { xs, ys, rows, literalRows } = table;
  if (
    table.spans?.length ||
    table.marksResolved !== true ||
    !literalRows ||
    !increasing(xs) ||
    !increasing(ys) ||
    rows.length !== ys.length - 1 ||
    literalRows.length !== rows.length
  )
    return null;
  if (
    page.issues.some(
      (issue) =>
        issue.includes('画像描画') ||
        issue.includes('テキスト項目以外') ||
        issue.includes('注釈') ||
        issue.includes('描画状態') ||
        issue.includes('未対応の描画パス'),
    )
  )
    return null;
  const raw = new Set<number>(),
    glyphs = new Set<string>();
  const addRaw = (i: number) => {
    if (!Number.isInteger(i) || i < 0 || i >= page.raw.length || raw.has(i)) return false;
    raw.add(i);
    return true;
  };
  for (const i of table.boundarySpaces) if (!addRaw(i) || nonwhite(page.raw[i].text)) return null;
  for (const [r, row] of rows.entries()) {
    if (row.length !== xs.length - 1 || literalRows[r].length !== row.length) return null;
    for (const [c, cell] of row.entries()) {
      const covered = new Set<number>();
      let lastY = Number.NEGATIVE_INFINITY;
      for (const line of cell) if (!line.length || !line.every(addRaw)) return null;
      for (const line of literalRows[r][c]) {
        if (
          !Number.isFinite(line.y) ||
          line.y <= ys[r] ||
          line.y >= ys[r + 1] ||
          line.y < lastY ||
          !line.text ||
          /[^\S \u3000]|\uFFFD/u.test(line.text) ||
          !line.runs.length
        )
          return null;
        lastY = line.y;
        if (line.rawLine === null) {
          if (nonwhite(line.text)) return null;
        } else {
          const i = line.rawLine;
          if (
            !Number.isInteger(i) ||
            i < 0 ||
            i >= cell.length ||
            covered.has(i) ||
            nonwhite(line.text) !== nonwhite(cell[i].map((k) => page.raw[k].text).join(''))
          )
            return null;
          covered.add(i);
        }
        let length = 0;
        for (const { operator, start, end } of line.runs) {
          if (
            ![operator, start, end].every(Number.isSafeInteger) ||
            operator < 0 ||
            start < 0 ||
            end <= start ||
            end - start > Array.from(line.text).length
          )
            return null;
          for (let i = start; i < end; i++) {
            const key = `${operator}:${i}`;
            if (glyphs.has(key)) return null;
            glyphs.add(key);
            length++;
          }
        }
        if (length !== Array.from(line.text).length) return null;
      }
      if (covered.size !== cell.length) return null;
    }
  }
  // No source item intersecting the grid can be missing from its ownership evidence.
  for (const [i, item] of page.raw.entries()) {
    if (
      item.text &&
      item.x + item.width >= xs[0] &&
      item.x <= xs.at(-1)! &&
      item.y >= ys[0] &&
      item.y - item.height <= ys.at(-1)! &&
      !raw.has(i)
    )
      return null;
  }
  return [...raw].sort((a, b) => a - b);
}

/** Existing strict subset gate, shared with the full-document classification. */
export function strictTableCandidates(page: Page): Map<PhysicalTable, number[]> {
  const candidates = page.physicalTables ?? [],
    counts = new Map<number, number>(),
    result = new Map<PhysicalTable, number[]>();
  for (const t of candidates)
    for (const i of new Set([...t.rows.flat(3), ...t.boundarySpaces])) counts.set(i, (counts.get(i) ?? 0) + 1);
  for (const [i, t] of candidates.entries()) {
    const raw = checkedTable(page, t);
    const overlaps = candidates.some(
      (o, j) =>
        j !== i && t.xs[0] < o.xs.at(-1)! && o.xs[0] < t.xs.at(-1)! && t.ys[0] < o.ys.at(-1)! && o.ys[0] < t.ys.at(-1)!,
    );
    if (raw && !overlaps && raw.every((k) => counts.get(k) === 1)) result.set(t, raw);
  }
  return result;
}
