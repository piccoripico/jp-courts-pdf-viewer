import type { Page } from '../layout/core.js';
import type { PhysicalTable } from '../pdf/paths.js';
interface CellLine {
  rawLine: number | null;
  text: string;
}
type CellGeometry = NonNullable<ReturnType<typeof cellLineGeometry>>;
function cellLineGeometry(page: Page, table: PhysicalTable, row: number, col: number, line: CellLine) {
  if (line.rawLine === null) return null;
  const indices = table.rows[row][col][line.rawLine];
  if (!indices) return null;
  const items = indices.map((i) => page.raw[i]).filter((i) => i?.text.trim());
  if (
    !items.length ||
    items.some(
      (i) => i.dir !== 'ltr' || i.height <= 0 || i.width < 0 || !Number.isFinite(i.x + i.width + i.height + i.y),
    )
  )
    return null;
  return {
    x: Math.min(...items.map((i) => i.x)),
    end: Math.max(...items.map((i) => i.x + i.width)),
    height: Math.max(...items.map((i) => i.height)),
    y: items[0].y,
  };
}
function wrapText(a: string, b: string): boolean {
  if (!a.trim() || !b.trim() || /\s$/u.test(a) || /^\s/u.test(b) || /[。．！？.!?）)」』]$/u.test(a)) return false;
  // Preserve independently numbered or bulleted material, and uncertain Latin word boundaries.
  if (
    /^(?:(?:第[0-9０-９一二三四五六七八九十百〇]+|[0-9０-９一二三四五六七八九十百〇]+|[ア-ンｱ-ﾝA-Za-zＡ-Ｚａ-ｚ])(?:[ \u3000]+|[.．、）)])|[（(][0-9０-９一二三四五六七八九十百〇ア-ンｱ-ﾝA-Za-zＡ-Ｚａ-ｚ]+[）)]|[①-⑳・●■])/u.test(
      b,
    ) ||
    (/[A-Za-z0-9]$/u.test(a) && /^[A-Za-z0-9]/u.test(b))
  )
    return false;
  // A completed clock reading followed by its duration is a separate field.
  const clock = a.normalize('NFKC'),
    duration = b.normalize('NFKC');
  if (
    /(?:午前|午後|同)?[0-9]{1,2}時(?:[0-9]{1,2}分)?(?:頃)?$/u.test(clock) &&
    /^[0-9]+時間(?:[0-9]+分)?(?:程度|余り)?$/u.test(duration)
  )
    return false;
  return true;
}
/** Prove the start/continuation columns in this cell only. */
function provedCellStart(
  page: Page,
  table: PhysicalTable,
  row: number,
  col: number,
  index: number,
  g: CellGeometry,
  h: CellGeometry,
  right: number,
): boolean {
  const rows = table.rows[row][col],
    em = g.height,
    left = table.xs[col],
    shift = h.x - g.x;
  const near = (a: number, b: number) => Math.abs(a - b) <= em * 0.2;
  const full = (a: CellGeometry) => a.end - a.x >= 8 * em && right - a.end >= 0 && right - a.end <= 2 * em;
  const text = (i: number) => rows[i]?.map((k) => page.raw[k].text).join('') ?? '';
  const geo = (i: number) => cellLineGeometry(page, table, row, col, { rawLine: i, text: text(i) });
  const label = (i: number, column: number): string | null => {
    const items = rows[i]?.map((k) => page.raw[k]);
    if (!items) return null;
    const token = /^[0-9０-９]+[.．、)]$/u.test(items[0]?.text) ? items[0].text : null;
    const body = items.slice(1).find((x) => x.text.trim());
    return token &&
      body &&
      near(body.x, column) &&
      items.slice(1, items.indexOf(body)).some((x) => /^\s+$/u.test(x.text))
      ? token
      : null;
  };
  const boundary = (i: number, a: CellGeometry) => {
    if (i === 0) return true;
    const prior = geo(i - 1);
    return (
      !!prior &&
      (right - prior.end > 2 * em || /[。．！？.!?][）)」』]*$/u.test(text(i - 1).trimEnd())) &&
      a.y > prior.y
    );
  };
  const token = shift >= em * 0.65 && shift <= em * 3 && g.x - left <= em * 0.65 ? label(index, h.x) : null;
  const indent = near(-shift, em) && h.x - left >= 0 && h.x - left <= em * 0.65 && boundary(index, g);
  if (!token && !indent) return false;
  // A second aligned continuation can prove the printed label's body column
  // without a separate sibling ordinal. It must itself be a full wrapping row.
  if (token && g.x >= left && full(h) && wrapText(text(index + 1), text(index + 2))) {
    const next = geo(index + 2);
    if (
      next &&
      near(next.x, h.x) &&
      Math.abs(next.height - em) <= em * 0.05 &&
      Math.abs(next.y - h.y - (h.y - g.y)) <= em * 0.05
    )
      return true;
  }
  for (let i = 0; i + 1 < rows.length; i++) {
    if (i === index || i === index + 1 || i + 1 === index || !wrapText(text(i), text(i + 1))) continue;
    const a = geo(i),
      b = geo(i + 1);
    if (
      !a ||
      !b ||
      !full(a) ||
      !near(a.x, g.x) ||
      !near(b.x, h.x) ||
      Math.abs(a.height - em) > em * 0.05 ||
      Math.abs(b.height - em) > em * 0.05 ||
      Math.abs(b.y - a.y - (h.y - g.y)) > em * 0.05
    )
      continue;
    if (token) {
      const other = label(i, b.x);
      if (other && other !== token) return true;
    } else if (boundary(i, a)) return true;
  }
  return false;
}
/** Only adjacent physical lines inside the same proved cell can join. */
export function tableWrap(
  page: Page,
  table: PhysicalTable,
  row: number,
  col: number,
  previous: CellLine,
  next: CellLine,
): boolean {
  if (previous.rawLine === null || next.rawLine !== previous.rawLine + 1 || !wrapText(previous.text, next.text))
    return false;
  const g = cellLineGeometry(page, table, row, col, previous),
    h = cellLineGeometry(page, table, row, col, next);
  if (!g || !h) return false;
  const pitch = h.y - g.y,
    colspan = table.spans?.find((s) => s.row === row && s.col === col)?.colspan ?? 1,
    left = table.xs[col],
    right = table.xs[col + colspan];
  if (Math.abs(g.height - h.height) > g.height * 0.05 || !(pitch > 0) || pitch > 2.8 * g.height) return false;
  // Narrow vertical 1-2 char label cells (e.g. 特/許/権, 担/当/部) join horizontally when paragraph restoration is ON.
  if (right - left <= g.height * 2.5 && pitch <= g.height * 2.2) {
    const cellRows = table.rows[row][col]
      .map((indices) =>
        indices
          .map((k) => page.raw[k].text)
          .join('')
          .trim(),
      )
      .filter((t) => t.length > 0);
    if (
      cellRows.length >= 2 &&
      cellRows.length <= 6 &&
      cellRows.every((t) => Array.from(t).length <= 2 && !/[。．！？.!?、，]/u.test(t)) &&
      Math.abs((g.x + g.end) / 2 - (h.x + h.end) / 2) <= g.height * 0.35
    )
      return true;
  }
  return (
    g.end - g.x >= 8 * g.height &&
    right - g.end >= 0 &&
    right - g.end <= 2 * g.height &&
    (Math.abs(g.x - h.x) <= g.height * 0.2 || provedCellStart(page, table, row, col, previous.rawLine, g, h, right))
  );
}
export function tableCellText(page: Page, table: PhysicalTable, row: number, col: number, paragraph: boolean): string {
  const lines = table.literalRows?.[row]?.[col];
  if (!lines) return table.rows[row][col].map((line) => line.map((i) => page.raw[i].text).join('')).join('\n');
  return lines
    .map(
      (line, i) =>
        (i === 0 || (paragraph && table.marksResolved === true && tableWrap(page, table, row, col, lines[i - 1], line))
          ? ''
          : '\n') + line.text,
    )
    .join('');
}
