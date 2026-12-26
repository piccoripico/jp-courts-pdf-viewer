import { alignedPartyRows, compoundLabel, type Page, type LeadingSpaceRun, type Line } from '../layout/core.js';
import type { OperatorList } from './paths.js';

type Matrix = [number, number, number, number, number, number]; // a, b, c, d, e, f
interface TextState {
  ctm: Matrix;
  lineMatrix: Matrix;
  placed: boolean;
  offset: number;
  leading: number;
  font: string;
  size: number;
  charSpacing: number;
  wordSpacing: number;
  hscale: number;
  rise: number;
}
export interface PositionedGlyph {
  text: string;
  x0: number;
  x1: number;
  y: number;
  operator: number;
  index: number;
}
export interface GlyphMetric {
  font: string;
  advanceScale: number;
  horizontal: number;
  vertical: number;
}
export type FontLookup = (name: string) => unknown;
export type Viewport = (x: number, y: number) => [number, number];
export interface PageSize {
  width: number;
  height: number;
}
export interface PositionedGlyphCache {
  glyphs: PositionedGlyph[] | null;
  metrics: Map<number, GlyphMetric>;
}
const identity = (): Matrix => [1, 0, 0, 1, 0, 0];
const number = (a: unknown): a is number => typeof a === 'number' && Number.isFinite(a);
const numbers = (a: unknown): number[] | null => {
  if (!Array.isArray(a) && !ArrayBuffer.isView(a)) return null;
  const values = Array.from(a as ArrayLike<unknown>);
  return values.every(number) ? values : null;
};
const matrix = (a: unknown): Matrix | null => {
  const m = numbers(a);
  return m?.length === 6 ? (m as Matrix) : null;
};
const multiply = (a: Matrix, b: Matrix): Matrix => [
  a[0] * b[0] + a[2] * b[1],
  a[1] * b[0] + a[3] * b[1],
  a[0] * b[2] + a[2] * b[3],
  a[1] * b[2] + a[3] * b[3],
  a[0] * b[4] + a[2] * b[5] + a[4],
  a[1] * b[4] + a[3] * b[5] + a[5],
];
const nonwhite = (s: string) => s.replace(/\s/gu, '');
const literalTextEligible = (s: string): boolean => !/\s/u.test(s) || s === ' ' || s === '\u3000';
/** Eligibility for literal and layout evidence, distinct from coordinate proof. */
export const literalEvidenceEligible = (glyphs: PositionedGlyph[]): boolean =>
  glyphs.every((g) => literalTextEligible(g.text));
const isVariationSelector = (text: string): boolean => {
  const cp = text.codePointAt(0);
  return (
    cp !== undefined &&
    text.length === (cp > 0xffff ? 2 : 1) &&
    ((cp >= 0xfe00 && cp <= 0xfe0f) || (cp >= 0xe0100 && cp <= 0xe01ef))
  );
};
const singleGlyphText = (text: string): boolean => {
  const chars = Array.from(text);
  return (
    (chars.length === 1 || (chars.length === 2 && isVariationSelector(chars[1]))) &&
    !isVariationSelector(chars[0] ?? '')
  );
};
const fontUnitsPerEm = (value: unknown): number | null => {
  if (!value || typeof value !== 'object') return null;
  const f = value as Record<string, unknown>;
  // The pinned official renderer and text extractor use the standard matrix
  // when FontFaceObject does not export fontMatrix.
  const m = f.fontMatrix === undefined ? [0.001, 0, 0, 0.001, 0, 0] : numbers(f.fontMatrix);
  if (
    !m ||
    m.length !== 6 ||
    m[0] <= 0 ||
    m[3] !== m[0] ||
    m[1] !== 0 ||
    m[2] !== 0 ||
    m[4] !== 0 ||
    m[5] !== 0 ||
    f.vertical !== false ||
    f.isType3Font !== false ||
    f.isInvalidPDFjsFont !== false
  )
    return null;
  const units = 1 / m[0];
  return number(units) && units > 0 ? units : null;
};
const permittedGState = (a: unknown): boolean =>
  Array.isArray(a) &&
  a.every(
    (v) =>
      Array.isArray(v) &&
      v.length === 2 &&
      ((v[0] === 'BM' && v[1] === 'source-over') ||
        ((v[0] === 'ca' || v[0] === 'CA') && v[1] === 1) ||
        (v[0] === 'SMask' && v[1] === false)),
  );

/** Only a normal pass-through group with a known full-page clip can supply
 * coordinates. This does not prove the group's painted content or paths. */
function groupBounds(args: unknown[]): number[] | null {
  const group =
    args.length === 1 && args[0] && typeof args[0] === 'object' ? (args[0] as Record<string, unknown>) : null;
  if (
    !group ||
    group.matrix !== null ||
    group.smask !== null ||
    ['isolated', 'knockout', 'needsIsolation', 'hasSoftMask', 'isGray'].some((k) => group[k] !== false)
  )
    return null;
  const b = numbers(group.bbox);
  return b?.length === 4 && b[0] < b[2] && b[1] < b[3] ? b : null;
}
function coversPage(b: number[], ctm: Matrix, viewport: Viewport, size: PageSize | undefined): boolean {
  if (!size || !number(size.width) || !number(size.height) || size.width <= 0 || size.height <= 0) return false;
  const corner = (x: number, y: number) => viewport(ctm[0] * x + ctm[2] * y + ctm[4], ctm[1] * x + ctm[3] * y + ctm[5]);
  const p00 = corner(b[0], b[1]),
    p01 = corner(b[0], b[3]),
    p10 = corner(b[2], b[1]),
    p11 = corner(b[2], b[3]);
  const points = [p00, p01, p10, p11];
  if (!points.flat().every(number)) return false;
  const epsilon = 0.001; // Float32 bbox and tiny XObject representation only.
  const orthogonal =
    Math.abs(p00[0] - p01[0]) <= epsilon &&
    Math.abs(p10[0] - p11[0]) <= epsilon &&
    Math.abs(p00[1] - p10[1]) <= epsilon &&
    Math.abs(p01[1] - p11[1]) <= epsilon;
  if (!orthogonal) return false;
  const xs = points.map((p) => p[0]),
    ys = points.map((p) => p[1]);
  return (
    Math.min(...xs) <= epsilon &&
    Math.min(...ys) <= epsilon &&
    Math.max(...xs) >= size.width - epsilon &&
    Math.max(...ys) >= size.height - epsilon
  );
}
/** Source glyph coordinates for the explicitly positioned horizontal text contract (absolute or relative line placement). */
export function positionedGlyphs(
  list: OperatorList,
  ops: Record<string, number>,
  viewport: Viewport,
  fontLookup: FontLookup,
  metrics?: Map<number, GlyphMetric>,
  pageSize?: PageSize,
): PositionedGlyph[] | null {
  const names = new Map(Object.entries(ops).map(([name, op]) => [op, name]));
  const passive = new Set([
    'dependency',
    'constructPath',
    'eoClip',
    'clip',
    'setFillRGBColor',
    'setStrokeRGBColor',
    'setLineWidth',
    'paintImageXObject',
    'setFlatness',
    'beginMarkedContent',
    'beginMarkedContentProps',
    'endMarkedContent',
    'setDash',
    'setRenderingIntent',
  ]);
  let state: TextState = {
    ctm: identity(),
    lineMatrix: identity(),
    placed: false,
    offset: 0,
    leading: 0,
    font: '',
    size: 0,
    charSpacing: 0,
    wordSpacing: 0,
    hscale: 1,
    rise: 0,
  };
  const stack: { state: TextState; kind: 'save' | 'form' | 'group'; bounds?: number[] }[] = [],
    result: PositionedGlyph[] = [],
    fonts = new Map<string, number | null>();
  let inText = false;
  const transform = (a: unknown): boolean => {
    const m = matrix(a);
    if (!m) return false;
    state.ctm = multiply(state.ctm, m);
    return state.ctm.every(number);
  };
  for (let operator = 0; operator < list.fnArray.length; operator++) {
    const name = names.get(list.fnArray[operator]),
      args = list.argsArray[operator] ?? [];
    if (!name) return null;
    if (passive.has(name)) continue;
    switch (name) {
      case 'save':
      case 'paintFormXObjectBegin':
        stack.push({ state: { ...state }, kind: name === 'save' ? 'save' : 'form' });
        if (name === 'paintFormXObjectBegin' && args[0] != null && !transform(args[0])) return null;
        break;
      case 'beginGroup': {
        const bounds = groupBounds(args);
        if (inText || !bounds || !coversPage(bounds, state.ctm, viewport, pageSize)) return null;
        stack.push({ state: { ...state }, kind: 'group', bounds });
        break;
      }
      case 'restore':
      case 'paintFormXObjectEnd':
      case 'endGroup': {
        const kind = name === 'restore' ? 'save' : name === 'paintFormXObjectEnd' ? 'form' : 'group',
          old = stack.pop();
        if (!old || old.kind !== kind) return null;
        if (kind === 'group') {
          const bounds = groupBounds(args);
          if (inText || !bounds || !old.bounds || bounds.some((v, i) => v !== old.bounds![i])) return null;
        }
        state = old.state;
        break;
      }
      case 'transform':
        if (!transform(args)) return null;
        break;
      case 'beginText':
      case 'endText':
        if (name === 'beginText' ? inText : !inText) return null;
        inText = name === 'beginText';
        state.lineMatrix = identity();
        state.placed = false;
        state.offset = 0;
        break;
      case 'setTextMatrix': {
        const m = matrix(args[0]);
        if (!inText || !m) return null;
        state.lineMatrix = m;
        state.placed = true;
        state.offset = 0;
        break;
      }
      case 'setLeading':
        if (args.length !== 1 || !number(args[0])) return null;
        state.leading = args[0];
        break;
      case 'moveText':
      case 'setLeadingMoveText':
      case 'nextLine': {
        if (!inText || args.length !== (name === 'nextLine' ? 0 : 2)) return null;
        const [x, y] = name === 'nextLine' ? [0, -state.leading] : args;
        if (!number(x) || !number(y)) return null;
        if (name === 'setLeadingMoveText') state.leading = -y;
        // Td/TD/T* advance the text LINE matrix, never the glyph/TJ offset.
        state.lineMatrix = multiply(state.lineMatrix, [1, 0, 0, 1, x, y]);
        if (!state.lineMatrix.every(number)) return null;
        state.placed = true;
        state.offset = 0;
        break;
      }
      case 'setFont':
        if (typeof args[0] !== 'string' || !number(args[1]) || args[1] <= 0) return null;
        state.font = args[0];
        state.size = args[1];
        break;
      case 'setCharSpacing':
      case 'setWordSpacing':
      case 'setHScale':
      case 'setTextRise':
      case 'setTextRenderingMode': {
        const a = args[0];
        if (!number(a)) return null;
        if (name === 'setCharSpacing') state.charSpacing = a;
        else if (name === 'setWordSpacing') state.wordSpacing = a;
        else if (name === 'setHScale') {
          if (a <= 0) return null;
          state.hscale = a / 100;
        } else if (name === 'setTextRise') state.rise = a;
        else if (![0, 1, 2].includes(a)) return null;
        break;
      }
      case 'setGState':
        if (!permittedGState(args[0])) return null;
        break;
      case 'setMiterLimit':
        if (!number(args[0]) || args[0] < 1) return null;
        break;
      case 'setLineCap':
      case 'setLineJoin':
        if (![0, 1, 2].includes(args[0] as number)) return null;
        break;
      case 'showText': {
        const m = state.lineMatrix;
        if (!inText || !state.placed || state.size <= 0 || !state.font || !Array.isArray(args[0])) return null;
        if (!fonts.has(state.font)) {
          let units: number | null = null;
          try {
            units = fontUnitsPerEm(fontLookup(state.font));
          } catch {
            /* No font proof. */
          }
          fonts.set(state.font, units);
        }
        const units = fonts.get(state.font);
        if (units == null) return null;
        const combined = multiply(state.ctm, m),
          glyphs = args[0];
        const sx = Math.hypot(combined[0], combined[1]),
          sy = Math.hypot(combined[2], combined[3]);
        if (
          combined[0] <= 0 ||
          combined[3] <= 0 ||
          !(sx > 0) ||
          !(sy > 0) ||
          Math.abs(combined[1]) / sx > 1e-4 ||
          Math.abs(combined[2]) / sy > 1e-4
        )
          return null;
        metrics?.set(operator, {
          font: state.font,
          advanceScale: combined[0],
          horizontal: combined[0] * state.size * state.hscale,
          vertical: combined[3] * state.size,
        });
        for (let index = 0; index < glyphs.length; index++) {
          const glyph = glyphs[index];
          if (number(glyph)) {
            state.offset -= ((glyph * state.size) / 1000) * state.hscale;
            continue;
          }
          if (!glyph || typeof glyph !== 'object') return null;
          const { unicode, width, isSpace, isRotated, accent } = glyph as Record<string, unknown>;
          if (
            typeof unicode !== 'string' ||
            !singleGlyphText(unicode) ||
            !number(width) ||
            width <= 0 ||
            typeof isSpace !== 'boolean' ||
            isRotated ||
            accent ||
            /\p{Cc}|\uFFFD/u.test(unicode)
          )
            return null;
          if (!literalTextEligible(unicode) && unicode !== '\u2003') return null;
          const advance = ((width * state.size) / units) * state.hscale;
          const x = combined[0] * state.offset + combined[2] * state.rise + combined[4],
            y = combined[1] * state.offset + combined[3] * state.rise + combined[5];
          const [x0, y0] = viewport(x, y),
            [x1, y1] = viewport(x + combined[0] * advance, y + combined[1] * advance);
          if (![x0, x1, y0, y1].every(number) || x1 <= x0 || Math.abs(y0 - y1) > 1e-3) return null;
          result.push({ text: unicode, x0, x1, y: y0, operator, index });
          state.offset += advance + (state.charSpacing + (isSpace ? state.wordSpacing : 0)) * state.hscale;
          if (!number(state.offset)) return null;
        }
        break;
      }
      default:
        return null;
    }
  }
  return stack.length || inText ? null : result;
}

/** Match every nonwhite raw item start and complete glyph sequence. */
function matchedGlyphRow(
  page: Page,
  line: Line,
  glyphs: PositionedGlyph[],
  interior = false,
): PositionedGlyph[] | null {
  const text = line.parts.map((p) => p.text).join('');
  let row = glyphs.filter((g) => Math.abs(g.y - line.y) <= 0.05 + 1e-7).sort((a, b) => a.x0 - b.x0);
  if (interior) {
    for (const index of page.marginLineNumbers ?? []) {
      const item = page.raw[index];
      if (!item || Math.abs(item.y - line.y) > 0.05 + 1e-7) continue;
      const hits = row.filter((g) => nonwhite(g.text) && g.x0 >= item.x - 0.05 && g.x1 <= item.x + item.width + 0.05);
      if (
        !hits.length ||
        hits.map((g) => g.text).join('') !== nonwhite(item.text) ||
        Math.abs(hits[0].x0 - item.x) > 0.05 ||
        Math.abs(hits.at(-1)!.x1 - item.x - item.width) > 0.05 ||
        hits.at(-1)!.x1 >= line.x0
      )
        return null;
      const excluded = new Set(hits);
      row = row.filter((g) => !excluded.has(g));
    }
    const first = row.findIndex((g) => nonwhite(g.text)),
      last = row.length - 1 - [...row].reverse().findIndex((g) => nonwhite(g.text));
    if (first < 0) return null;
    row = row.slice(first, last + 1);
  }
  const visible = row.filter((g) => nonwhite(g.text));
  const items = [...new Set(line.parts.flatMap((p) => ('item' in p && p.item !== undefined ? [p.item] : [])))]
    .map((i) => page.raw[i])
    .filter((i) => i && nonwhite(i.text));
  let at = 0;
  const matched = items.every((item) => {
    const start = at;
    let content = '';
    while (at < visible.length && content.length < nonwhite(item.text).length) content += visible[at++].text;
    return content === nonwhite(item.text) && !!visible[start] && Math.abs(visible[start].x0 - item.x) <= 0.05 + 1e-7;
  });
  if (
    line.kind !== 'body' ||
    line.bands.length ||
    !visible.length ||
    !matched ||
    at !== visible.length ||
    visible.map((g) => g.text).join('') !== nonwhite(text) ||
    row.some(
      (g, i) =>
        i > 0 &&
        row[i - 1].x1 > g.x0 + 0.05 + 1e-7 &&
        !((!nonwhite(g.text) || !nonwhite(row[i - 1].text)) && row[i - 1].x1 - g.x0 <= 0.5),
    )
  )
    return null;
  return row;
}

export interface NamingGlyphState {
  active: boolean;
  proved: boolean;
  run: { line: Page['lines'][number]; row: PositionedGlyph[] }[];
}

/** Attach exact row glyph evidence only for a complete parenthesized naming
 * sequence (including one continuing directly onto the top of the next page).
 * The nonwhite raw sequence and every raw item start must agree. */
function namingGlyphs(page: Page, glyphs: PositionedGlyph[], state: NamingGlyphState): void {
  for (const line of page.lines) {
    if (line.kind === 'footer') continue;
    const text = line.parts.map((p) => p.text).join('');
    if (!text.trim()) continue;
    if (line.kind === 'heading') {
      state.active = false;
      state.run = [];
      continue;
    }
    if (/^[（(]裁判(?:長裁判)?官/u.test(nonwhite(text))) {
      state.active = true;
      state.proved = true;
      state.run = [];
    }
    if (!state.active) continue;
    const row = matchedGlyphRow(page, line, glyphs);
    if (!row) state.proved = false;
    state.run.push({ line, row: row ?? [] });
    if (/[）)]$/u.test(text.trimEnd())) {
      if (state.proved) for (const { line: target, row: matched } of state.run) target.sourceGlyphs = matched;
      state.active = false;
      state.run = [];
    }
  }
}

/** Closed quotation with two independently aligned literal fields and a hanging final field.
 * Proves a physical column, not the semantic identity of a speaker or label. */
function quotedHangingColumns(page: Page, glyphs: PositionedGlyph[]): Map<number, number> {
  const result = new Map<number, number>(),
    tol = 0.05 + 1e-7;
  const equal = (a: number, b: number) => Math.abs(a - b) <= tol;
  const text = (line: Line) => nonwhite(line.parts.map((p) => p.text).join(''));
  const terminal = (s: string) => /[。！？．.!?]$/u.test(s);
  const opens = new Map([
      ['「', '」'],
      ['『', '』'],
    ]),
    closes = new Set(opens.values());
  const field = (row: PositionedGlyph[]) => {
    const gap = row.findIndex((g) => !nonwhite(g.text));
    if (gap <= 0) return null;
    const body = row.findIndex((g, i) => i > gap && !!nonwhite(g.text));
    if (body < 0) return null;
    return {
      label: row
        .slice(0, gap)
        .map((g) => g.text)
        .join(''),
      length: gap,
      start: row[0].x0,
      separator: row[gap].x0,
      body: row[body].x0,
    };
  };
  for (const [i, first] of page.lines.entries()) {
    const opening = text(first)[0];
    if (!opens.has(opening)) continue;
    const stack: string[] = [],
      lines: Line[] = [];
    let closed = false,
      valid = true;
    for (let j = i; j < page.lines.length && valid && !closed; j++) {
      const line = page.lines[j],
        value = text(line);
      if (line.kind !== 'body' || !value || line.bands.length || !equal(line.height, first.height)) {
        valid = false;
        break;
      }
      const prior = lines.at(-1);
      if (prior && (line.y <= prior.y || (lines.length > 1 && !equal(line.y - prior.y, lines[1].y - first.y)))) {
        valid = false;
        break;
      }
      lines.push(line);
      for (const [k, c] of Array.from(value).entries()) {
        if (opens.has(c)) stack.push(opens.get(c)!);
        else if (closes.has(c)) {
          if (stack.pop() !== c) {
            valid = false;
            break;
          }
          if (!stack.length) {
            closed = k === Array.from(value).length - 1;
            valid = closed;
            break;
          }
        }
      }
      // Do not treat an inner closing quote at a line boundary as the outer end.
      if (!closed && closes.has(Array.from(value).at(-1)!)) {
        valid = false;
        break;
      }
    }
    if (
      !valid ||
      !closed ||
      lines.length < 4 ||
      !terminal(text(lines[1])) ||
      lines.slice(2, -1).some((l) => terminal(text(l)))
    )
      continue;
    const rows = lines.map((l) => matchedGlyphRow(page, l, glyphs, true));
    if (rows.some((r) => !r)) continue;
    const a = field(rows[1]!),
      b = field(rows[2]!);
    if (!a || !b || a.length !== b.length || a.label === b.label) continue;
    if (
      rows[0]![0].x0 >= Math.min(a.start, b.start) - tol ||
      !equal(a.separator - a.start, b.separator - b.start) ||
      !equal(a.body - a.start, b.body - b.start)
    )
      continue;
    if (!rows.slice(3).every((r) => equal(r![0].x0, b.separator))) continue;
    if (compoundLabel(lines[2])) continue;
    result.set(i + 3, b.separator);
  }
  return result;
}

/** Source layout evidence: original leading runs, verified naming glyph rows and label columns. */
export function sourceLayoutEvidence(
  page: Page,
  list: OperatorList,
  ops: Record<string, number>,
  viewport: Viewport,
  fontLookup: FontLookup,
  leadingOnly = false,
  precomputed?: PositionedGlyph[] | null,
  namingState?: NamingGlyphState,
): { leading: Map<number, LeadingSpaceRun>; labelColumns: Map<number, number> } {
  const result = { leading: new Map<number, LeadingSpaceRun>(), labelColumns: new Map<number, number>() },
    glyphs =
      precomputed !== undefined ? precomputed : positionedGlyphs(list, ops, viewport, fontLookup, undefined, page);
  if (!glyphs || !literalEvidenceEligible(glyphs)) {
    if (namingState) {
      namingState.active = false;
      namingState.run = [];
    }
    return result;
  }
  if (!leadingOnly) {
    for (const [index, column] of quotedHangingColumns(page, glyphs)) result.labelColumns.set(index, column);
    namingGlyphs(page, glyphs, namingState ?? { active: false, proved: true, run: [] });
  } else if (namingState) {
    namingState.active = false;
    namingState.run = [];
  }
  if (!leadingOnly) {
    const parties = alignedPartyRows(page).map(({ line }) => ({
      line,
      row: matchedGlyphRow(page, line, glyphs, true),
    }));
    if (parties.every((p) => p.row)) for (const { line, row } of parties) line.sourceGlyphs = row!;
  }
  for (const [i, line] of page.lines.entries()) {
    if (line.kind !== 'body') continue;
    const label = leadingOnly ? null : compoundLabel(line);
    if (label?.glyphColumn) {
      const matched = matchedGlyphRow(page, line, glyphs, true);
      if (matched) {
        const end = nonwhite(
          line.parts
            .map((p) => p.text)
            .join('')
            .slice(0, label.end),
        ).length;
        let offset = 0;
        for (const glyph of matched) {
          if (!nonwhite(glyph.text)) continue;
          if (offset === end) {
            result.labelColumns.set(i + 1, glyph.x0);
            break;
          }
          offset += glyph.text.length;
        }
      }
    }
    const row = glyphs.filter((g) => Math.abs(g.y - line.y) <= 0.05 + 1e-7).sort((a, b) => a.x0 - b.x0);
    const first = row.findIndex((g) => nonwhite(g.text));
    if (
      first <= 0 ||
      Math.abs(row[first].x0 - line.x0) > 0.05 + 1e-7 ||
      nonwhite(row.map((g) => g.text).join('')) !==
        nonwhite(
          line.parts
            .filter((p) => p.origin !== 'inline-image')
            .map((p) => p.text)
            .join(''),
        )
    )
      continue;
    if (row.some((g, j) => j > 0 && Math.abs(g.x0 - row[j - 1].x0) < 1e-6)) continue;
    const advances = row.slice(0, first).map((g, j) => row[j + 1].x0 - g.x0);
    if (advances.some((a, j) => !number(a) || a <= 0 || row[j].x1 > row[j + 1].x0 + 0.05)) continue;
    result.leading.set(i + 1, { x0: row[0].x0, x1: row[first].x0, advances });
  }
  return result;
}
