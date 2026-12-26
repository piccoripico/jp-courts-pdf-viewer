import {
  isolatedSpaceGap,
  spaceWidthConflict,
  type RawItem,
  type GlyphSpace,
  type SpaceProof,
} from '../layout/core.js';
import type { OperatorList } from './paths.js';
import {
  positionedGlyphs,
  literalEvidenceEligible,
  type PositionedGlyph,
  type GlyphMetric,
  type Viewport,
  type FontLookup,
  type PageSize,
} from './source-glyphs.js';

interface Glyph {
  unicode: string;
  width: number;
}
const isGlyph = (value: unknown): value is Glyph =>
  typeof value === 'object' &&
  value !== null &&
  'unicode' in value &&
  typeof value.unicode === 'string' &&
  'width' in value &&
  typeof value.width === 'number' &&
  Number.isFinite(value.width);
const isSpace = (value: unknown): value is Glyph & { unicode: ' ' | '\u3000' } =>
  isGlyph(value) && /^[ \u3000]$/u.test(value.unicode) && value.width > 0;
const isAnchor = (value: unknown): value is Glyph => isGlyph(value) && /^\S+$/u.test(value.unicode);
const nonwhite = (text: string) => text.replace(/\s/gu, '');
const near = (a: number, b: number) => Number.isFinite(a + b) && Math.abs(a - b) <= 0.05 + 1e-7;
const matchesState = (r: RawItem, m: GlyphMetric) =>
  r.fontName === m.font &&
  r.transform.length === 6 &&
  r.transform.every(Number.isFinite) &&
  near(r.transform[0], m.horizontal) &&
  near(r.transform[3], m.vertical) &&
  Math.abs(r.transform[1]) <= 0.05 &&
  Math.abs(r.transform[2]) <= 0.05;

/** Reconcile a literal space run only where PDF.js's item width and physical gap disagree. */
function nominalGlyphSpaces(raw: RawItem[], list: OperatorList, ops: Record<string, number>): Map<number, GlyphSpace> {
  const result = new Map<number, GlyphSpace>();
  const candidates = raw.flatMap((item, i) => {
    const gap = spaceWidthConflict(raw[i - 1], item, raw[i + 1]);
    return gap === null ? [] : [{ item, i, gap }];
  });
  if (!candidates.length || !Number.isInteger(ops.showText)) return result;
  if (
    raw.some(
      (i) =>
        i.dir !== 'ltr' ||
        !Number.isFinite(i.x + i.y + i.width + i.height) ||
        Math.abs(i.transform[1] ?? 0) > 0.05 ||
        Math.abs(i.transform[2] ?? 0) > 0.05,
    )
  )
    return result;
  const boundaries = new Map<number, GlyphSpace | null>();
  let sequence = '';
  const unsupported = new Set(
    ['showSpacedText', 'nextLineShowText', 'nextLineSetSpacingShowText'].map((k) => ops[k]).filter(Number.isInteger),
  );
  for (let operator = 0; operator < list.fnArray.length; operator++) {
    const op = list.fnArray[operator];
    if (unsupported.has(op)) return result;
    if (op !== ops.showText) continue;
    const glyphs = list.argsArray[operator]?.[0];
    if (!Array.isArray(glyphs)) return result;
    for (let i = 0; i < glyphs.length; ) {
      const glyph = glyphs[i];
      if (typeof glyph === 'number' || glyph === null) {
        i++;
        continue;
      }
      if (!isGlyph(glyph)) return result;
      if (!isSpace(glyph)) {
        sequence += nonwhite(glyph.unicode);
        i++;
        continue;
      }
      const glyphStart = i;
      let text = '',
        width = 0;
      while (i < glyphs.length && isSpace(glyphs[i])) {
        text += glyphs[i].unicode;
        width += glyphs[i].width / 1000;
        i++;
      }
      if (isAnchor(glyphs[glyphStart - 1]) && isAnchor(glyphs[i])) {
        const boundary = sequence.length;
        boundaries.set(boundary, boundaries.has(boundary) ? null : { text, operator, glyphStart, glyphEnd: i, width });
      }
    }
  }
  if (sequence !== nonwhite(raw.map((i) => i.text).join(''))) return result;
  const offsets: number[] = [];
  let offset = 0;
  for (const item of raw) {
    offsets.push(offset);
    offset += nonwhite(item.text).length;
  }
  for (const { item, i, gap } of candidates) {
    const proof = boundaries.get(offsets[i]),
      previous = raw[i - 1],
      next = raw[i + 1],
      scale = item.transform[0];
    if (
      !proof ||
      !item.fontName ||
      previous.fontName !== item.fontName ||
      next.fontName !== item.fontName ||
      !(scale > 0) ||
      !near(previous.transform[0], scale) ||
      !near(next.transform[0], scale)
    )
      continue;
    if (!near(proof.width, item.width) || !near(proof.width * scale, gap)) continue;
    result.set(i, proof);
  }
  return result;
}

/** Reconcile source spaces and generated gaps using original coordinates and PDF.js's text-advance unit. */
export function glyphSpaces(
  raw: RawItem[],
  list: OperatorList,
  ops: Record<string, number>,
  geometry?: {
    viewport: Viewport;
    fontLookup: FontLookup;
    pageSize?: PageSize;
    positioned?: () => { glyphs: PositionedGlyph[] | null; metrics: Map<number, GlyphMetric> };
  },
): Map<number, SpaceProof> {
  const result: Map<number, SpaceProof> = nominalGlyphSpaces(raw, list, ops);
  if (!geometry) return result;
  const candidates = raw.flatMap((item, i) => {
    const gap = isolatedSpaceGap(raw[i - 1], item, raw[i + 1]);
    return gap !== null && !result.has(i) ? [{ item, i, gap }] : [];
  });
  if (!candidates.length) return result;
  const { viewport, fontLookup } = geometry;
  const [ox, oy] = viewport(0, 0),
    [xx, xy] = viewport(1, 0),
    [yx, yy] = viewport(0, 1);
  if (
    ![ox, oy, xx, xy, yx, yy].every(Number.isFinite) ||
    Math.abs(xx - ox - 1) > 1e-7 ||
    Math.abs(xy - oy) > 1e-7 ||
    Math.abs(yx - ox) > 1e-7 ||
    Math.abs(yy - oy + 1) > 1e-7
  )
    return result;
  let metrics: Map<number, GlyphMetric>, glyphs: PositionedGlyph[] | null;
  if (geometry.positioned) {
    const cached = geometry.positioned();
    glyphs = cached.glyphs;
    metrics = cached.metrics;
  } else {
    metrics = new Map<number, GlyphMetric>();
    glyphs = positionedGlyphs(list, ops, viewport, fontLookup, metrics, geometry.pageSize);
  }
  if (!glyphs) return result;
  const literalEligible = literalEvidenceEligible(glyphs);
  const visible = glyphs.flatMap((g, i) => (nonwhite(g.text) ? [i] : [])),
    ranges = new Map<number, [number, number]>();
  let at = 0;
  // The complete page's nonwhite sequence and every raw start must agree.
  for (const [i, item] of raw.entries()) {
    const text = nonwhite(item.text);
    if (!text) continue;
    const start = at;
    let content = '';
    while (at < visible.length && content.length < text.length) content += glyphs[visible[at++]].text;
    const first = glyphs[visible[start]];
    if (content !== text || !first || !near(first.x0, item.x) || !near(first.y, item.y)) return result;
    ranges.set(i, [visible[start], visible[at - 1]]);
  }
  if (at !== visible.length) return result;
  for (const { item, i, gap } of candidates) {
    const previous = raw[i - 1],
      next = raw[i + 1],
      leftIndex = ranges.get(i - 1)?.[1],
      rightIndex = ranges.get(i + 1)?.[0];
    if (leftIndex === undefined || rightIndex === undefined || rightIndex <= leftIndex) continue;
    const left = glyphs[leftIndex],
      right = glyphs[rightIndex],
      metric = metrics.get(left.operator)!,
      rightMetric = metrics.get(right.operator)!;
    if (!near(left.x1, item.x) || !near(right.x0, next.x) || !near(right.x0 - left.x1, gap)) continue;
    const span = glyphs.slice(leftIndex, rightIndex + 1);
    if (span.some((g, k) => !near(g.y, item.y) || (k > 0 && span[k - 1].x1 > g.x0 + 0.05 + 1e-7))) continue;
    if (
      rightMetric.advanceScale !== metric.advanceScale ||
      !matchesState(previous, metric) ||
      !matchesState(item, metric) ||
      !matchesState(next, rightMetric)
    )
      continue;
    if (
      glyphs.some(
        (g, k) =>
          (k < leftIndex || k > rightIndex) && near(g.y, item.y) && g.x0 < right.x1 - 0.05 && g.x1 > left.x0 + 0.05,
      )
    )
      continue;
    const physicalGap = right.x0 - left.x1,
      width = physicalGap / metric.advanceScale;
    if (!(metric.advanceScale > 0) || !near(width, item.width) || !near(item.width * metric.advanceScale, gap))
      continue;
    if (rightIndex === leftIndex + 1) {
      if (physicalGap < item.height * 0.15 && (/\P{ASCII}/u.test(left.text) || /\P{ASCII}/u.test(right.text))) {
        result.set(i, { gap: 0 });
        continue;
      }
      if (
        spaceWidthConflict(previous, item, next) !== null &&
        [
          previous.height,
          next.height,
          metric.horizontal,
          metric.vertical,
          rightMetric.horizontal,
          rightMetric.vertical,
        ].every((em) => near(em, item.height))
      )
        result.set(i, { gap: physicalGap });
      continue;
    }
    if (!literalEligible) continue;
    // The literal itself must have one source address; each anchor has its
    // own state. A generated raw space carries the preceding text state.
    const run = span.slice(1, -1),
      spaceOperator = run[0].operator;
    if (run.some((g) => g.operator !== spaceOperator || !/^[ \u3000]$/u.test(g.text))) continue;
    const spaceMetric = metrics.get(spaceOperator)!;
    if (spaceMetric.advanceScale !== metric.advanceScale) continue;
    const sameOperation = left.operator === spaceOperator && right.operator === spaceOperator;
    const differentFont = spaceMetric.font !== metric.font || rightMetric.font !== metric.font;
    if (sameOperation ? near(item.width, gap) : !differentFont) continue;
    result.set(i, {
      text: run.map((g) => g.text).join(''),
      operator: spaceOperator,
      glyphStart: run[0].index,
      glyphEnd: run.at(-1)!.index + 1,
      width,
    });
  }
  return result;
}

export type FontSpaceWidths = Map<string, number | null>;
/** Original U+3000 advances, in PDF glyph units. No synthetic glyph or font-name heuristics. */
export function collectFontSpaceWidths(
  widths: FontSpaceWidths,
  list: OperatorList,
  ops: Record<string, number>,
  fontLookup: (name: string) => unknown,
): void {
  const names = new Map(Object.entries(ops).map(([name, op]) => [op, name]));
  const observed: FontSpaceWidths = new Map(),
    valid = new Map<string, boolean>();
  let font: string | null = null,
    annotation = false;
  const stack: (string | null)[] = [];
  const setFont = (args: unknown) => {
    font =
      Array.isArray(args) && typeof args[0] === 'string' && typeof args[1] === 'number' && args[1] > 0 ? args[0] : null;
  };
  const merge = (target: FontSpaceWidths, name: string, width: number | null) => {
    const prior = target.get(name);
    target.set(name, prior === undefined || prior === width ? width : null);
  };
  const supported = (name: string) => {
    if (!valid.has(name)) {
      let ok = false;
      try {
        const f = fontLookup(name) as Record<string, unknown> | undefined;
        ok =
          !!f &&
          f.vertical === false &&
          f.isType3Font === false &&
          f.isInvalidPDFjsFont === false &&
          Array.isArray(f.fontMatrix) &&
          f.fontMatrix.length === 6 &&
          f.fontMatrix.every((v, i) => v === [0.001, 0, 0, 0.001, 0, 0][i]);
      } catch {
        /* An unresolved source font is not a measurement. */
      }
      valid.set(name, ok);
    }
    return valid.get(name) === true;
  };
  for (let i = 0; i < list.fnArray.length; i++) {
    const name = names.get(list.fnArray[i]),
      args = list.argsArray[i] ?? [];
    if (name === 'beginAnnotation') {
      if (annotation || stack.length) return;
      annotation = true;
      font = null;
      continue;
    }
    if (name === 'endAnnotation') {
      if (!annotation) return;
      annotation = false;
      continue;
    }
    if (annotation) continue;
    if (name === 'save' || name === 'paintFormXObjectBegin' || name === 'beginGroup') stack.push(font);
    else if (name === 'restore' || name === 'paintFormXObjectEnd' || name === 'endGroup') {
      if (!stack.length) return;
      font = stack.pop()!;
    } else if (name === 'setFont') setFont(args);
    else if (name === 'setGState') {
      if (!Array.isArray(args[0])) return;
      for (const pair of args[0]) if (Array.isArray(pair) && pair[0] === 'Font') setFont(pair[1]);
    } else if (name === 'showText') {
      if (!Array.isArray(args[0]) || font === null) return;
      for (const glyph of args[0]) {
        if (!glyph || typeof glyph !== 'object' || glyph.unicode !== '\u3000') continue;
        const width =
          isGlyph(glyph) &&
          glyph.width > 0 &&
          supported(font) &&
          !('isRotated' in glyph && glyph.isRotated) &&
          !('accent' in glyph && glyph.accent)
            ? glyph.width
            : null;
        merge(observed, font, width);
      }
    } else if (name === 'showSpacedText' || name === 'nextLineShowText' || name === 'nextLineSetSpacingShowText')
      return;
  }
  if (stack.length || annotation) return;
  for (const [name, width] of observed) merge(widths, name, width);
}

/** Detect PDF.js ErrorFont actually referenced by a text-drawing op (never treats non-embedded missingFile:true as error). */
export function detectErrorFontUsage(list: OperatorList, ops: Record<string, number>, fontLookup: FontLookup): boolean {
  const names = new Map(
    Object.entries(ops)
      .filter(([, op]) => Number.isInteger(op))
      .map(([name, op]) => [op, name]),
  );
  const errorCache = new Map<string, boolean>();
  const isErrorFont = (name: string): boolean => {
    if (name === 'g_font_error') return true;
    if (errorCache.has(name)) return errorCache.get(name)!;
    let bad = false;
    try {
      const f = fontLookup(name);
      if (typeof f === 'string') bad = true;
      else if (f && typeof f === 'object') {
        const r = f as Record<string, unknown>;
        bad = r.isInvalidPDFjsFont === true || typeof r.error === 'string';
      }
    } catch {
      /* Font object unavailable; do not assume ErrorFont without explicit signal. */
    }
    errorCache.set(name, bad);
    return bad;
  };
  let font: string | null = null,
    annotation = 0;
  const stack: (string | null)[] = [];
  const setFont = (args: unknown) => {
    font = Array.isArray(args) && typeof args[0] === 'string' ? args[0] : null;
  };
  for (let i = 0; i < list.fnArray.length; i++) {
    const name = names.get(list.fnArray[i]),
      args = list.argsArray[i] ?? [];
    if (name === 'beginAnnotation') {
      annotation++;
      continue;
    }
    if (name === 'endAnnotation') {
      annotation = Math.max(0, annotation - 1);
      continue;
    }
    if (name === 'save' || name === 'paintFormXObjectBegin' || name === 'beginGroup') {
      stack.push(font);
      continue;
    }
    if (name === 'restore' || name === 'paintFormXObjectEnd' || name === 'endGroup') {
      if (stack.length) font = stack.pop()!;
      continue;
    }
    if (annotation) continue;
    if (name === 'setFont') setFont(args);
    else if (name === 'setGState') {
      if (Array.isArray(args[0]))
        for (const pair of args[0]) if (Array.isArray(pair) && pair[0] === 'Font') setFont(pair[1]);
    } else if (
      name === 'showText' ||
      name === 'showSpacedText' ||
      name === 'nextLineShowText' ||
      name === 'nextLineSetSpacingShowText'
    ) {
      if (font !== null && isErrorFont(font)) return true;
    }
  }
  return false;
}
