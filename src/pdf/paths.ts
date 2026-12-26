import type { Band, RawItem } from '../layout/core.js';
type Matrix = [number, number, number, number, number, number];
export interface OperatorList {
  fnArray: number[];
  argsArray: unknown[][];
}
const identity: Matrix = [1, 0, 0, 1, 0, 0];
const multiply = (a: Matrix, b: Matrix): Matrix => [
  a[0] * b[0] + a[2] * b[1],
  a[1] * b[0] + a[3] * b[1],
  a[0] * b[2] + a[2] * b[3],
  a[1] * b[2] + a[3] * b[3],
  a[0] * b[4] + a[2] * b[5] + a[4],
  a[1] * b[4] + a[3] * b[5] + a[5],
];
function numbers(value: unknown): number[] | null {
  if (!Array.isArray(value) && !ArrayBuffer.isView(value)) return null;
  const result = Array.from(value as ArrayLike<unknown>);
  return result.every((v) => typeof v === 'number' && Number.isFinite(v)) ? (result as number[]) : null;
}
function matrix(value: unknown): Matrix | null {
  const a = numbers(value);
  return a?.length === 6 ? (a as Matrix) : null;
}
// A rail is an axis-aligned independent drawing segment, not a text baseline.
interface Rail {
  axis: number;
  start: number;
  end: number;
}
export interface TableRail extends Rail {
  horizontal: boolean;
}
export interface RailRaster {
  width: number;
  height: number;
  scale: number;
  read(x: number, y: number, width: number, height: number): Uint8ClampedArray;
}
export interface LiteralLine {
  y: number;
  rawLine: number | null;
  text: string;
  runs: { operator: number; start: number; end: number }[];
}
export interface CellSpan {
  row: number;
  col: number;
  rowspan: number;
  colspan: number;
}
export interface PhysicalTable {
  xs: number[];
  ys: number[];
  rows: number[][][][];
  boundarySpaces: number[];
  spans?: CellSpan[];
  literalRows?: LiteralLine[][][];
  marksResolved?: true;
}
interface PaintedPath extends Band {
  kind: 'rectangle' | 'line' | 'other';
  color: string | null;
  strokeWidth: number;
}
export interface DiagonalLine {
  from: [number, number];
  to: [number, number];
}
interface PathEvidence {
  diagonalLines: DiagonalLine[];
  paths: Band[];
  frames: Band[];
  issues: string[];
  tableRails: TableRail[];
  gridRails: TableRail[];
  paintedPaths: PaintedPath[];
  paintUnresolved: boolean;
  filledPaintUnresolved: boolean;
  hasVectorFigure: boolean;
  imageBands: Band[] | null;
}
const contact = 0.5,
  minRail = 4;
function joinedRails(rails: Rail[]): Rail[] {
  const sorted = [...rails].sort((a, b) => a.axis - b.axis || a.start - b.start);
  const joined: Rail[] = [];
  for (let i = 0; i < sorted.length; ) {
    const axis = sorted[i].axis;
    let j = i + 1;
    while (j < sorted.length && sorted[j].axis - axis <= contact) j++;
    const group = sorted.slice(i, j).sort((a, b) => a.start - b.start);
    let current: Rail | undefined;
    for (const r of group) {
      if (current && r.start <= current.end + contact) current.end = Math.max(current.end, r.end);
      else {
        current = { axis, start: r.start, end: r.end };
        joined.push(current);
      }
    }
    i = j;
  }
  return joined;
}
const touches = (a: Rail, b: Rail) =>
  b.axis >= a.start - contact && b.axis <= a.end + contact && a.axis >= b.start - contact && a.axis <= b.end + contact;
function hasGrid(rails: Rail[], cross: Rail[]): boolean {
  // Three distinct crossbars meeting the same two parallel rails establish at least two cells.
  const pairs = new Map<string, { axis: number; count: number }>();
  for (const c of cross) {
    const hits = rails.map((r, i) => (touches(r, c) ? i : -1)).filter((i) => i >= 0);
    for (let i = 0; i < hits.length; i++)
      for (let j = i + 1; j < hits.length; j++) {
        const a = hits[i],
          b = hits[j];
        if (Math.abs(rails[a].axis - rails[b].axis) <= contact) continue;
        const key = `${a}:${b}`,
          previous = pairs.get(key);
        if (previous && Math.abs(c.axis - previous.axis) <= contact) continue;
        const count = (previous?.count ?? 0) + 1;
        if (count >= 3) return true;
        pairs.set(key, { axis: c.axis, count });
      }
  }
  return false;
}
function ruledGrid(horizontal: Rail[], vertical: Rail[]): boolean {
  const h = joinedRails(horizontal),
    v = joinedRails(vertical);
  return hasGrid(h, v) || hasGrid(v, h);
}
/** A separate ruled region is still unresolved even if this page has another recovered table. */
export function hasUnrepresentedGrid(rails: TableRail[], tables: readonly PhysicalTable[]): boolean {
  if (!tables.length) return false;
  const separate = rails.filter((r) => {
    const x0 = r.horizontal ? r.start : r.axis,
      x1 = r.horizontal ? r.end : r.axis;
    const y0 = r.horizontal ? r.axis : r.start,
      y1 = r.horizontal ? r.axis : r.end;
    return tables.every(
      (t) =>
        x1 < t.xs[0] - contact || x0 > t.xs.at(-1)! + contact || y1 < t.ys[0] - contact || y0 > t.ys.at(-1)! + contact,
    );
  });
  return ruledGrid(
    separate.filter((r) => r.horizontal),
    separate.filter((r) => !r.horizontal),
  );
}
/** Confirm an original oblique stroke without interpolating absent paint. */
function visibleDiagonal(line: DiagonalLine, raster: RailRaster): boolean {
  const { scale, width, height } = raster;
  if (!Number.isFinite(scale) || scale < 3) return false;
  const axis = Math.abs(line.to[0] - line.from[0]) >= Math.abs(line.to[1] - line.from[1]) ? 0 : 1,
    minor = 1 - axis;
  const [a, b] = line.from[axis] <= line.to[axis] ? [line.from, line.to] : [line.to, line.from];
  const start = Math.ceil(a[axis] * scale),
    end = Math.floor(b[axis] * scale);
  const low = Math.floor((Math.min(a[minor], b[minor]) - contact) * scale),
    high = Math.ceil((Math.max(a[minor], b[minor]) + contact) * scale);
  const x = axis === 0 ? start : low,
    y = axis === 0 ? low : start,
    w = axis === 0 ? end - start : high - low,
    h = axis === 0 ? high - low : end - start;
  if (w <= 0 || h <= 0 || x < 0 || y < 0 || x + w > width || y + h > height) return false;
  const pixels = raster.read(x, y, w, h);
  for (let i = start; i < end; i++) {
    const at = a[minor] + ((b[minor] - a[minor]) * ((i + 0.5) / scale - a[axis])) / (b[axis] - a[axis]);
    let dark = false;
    for (
      let j = Math.max(low, Math.ceil((at - contact) * scale - 0.5));
      j < high && j + 0.5 <= (at + contact) * scale;
      j++
    ) {
      const offset = 4 * (axis === 0 ? (j - low) * w + i - start : (i - start) * w + j - low);
      if (pixels[offset + 3] === 255 && pixels[offset] <= 51 && pixels[offset + 1] <= 51 && pixels[offset + 2] <= 51) {
        dark = true;
        break;
      }
    }
    if (!dark) return false;
  }
  return true;
}
/** A reference table cannot convey diagonal marks; preserve access to the original. */
export function hasTableDiagonal(
  lines: readonly DiagonalLine[],
  tables: readonly PhysicalTable[],
  raster: RailRaster,
): boolean {
  return lines.some(
    (line) =>
      tables.some((t) => {
        const [x0, y0] = [t.xs[0], t.ys[0]],
          [x1, y1] = [t.xs.at(-1)!, t.ys.at(-1)!];
        const [a, b] = [line.from, line.to],
          mx = (a[0] + b[0]) / 2,
          my = (a[1] + b[1]) / 2;
        return (
          [a, b].every(([x, y]) => x >= x0 - contact && x <= x1 + contact && y >= y0 - contact && y <= y1 + contact) &&
          mx > x0 &&
          mx < x1 &&
          my > y0 &&
          my < y1
        );
      }) && visibleDiagonal(line, raster),
  );
}
/** Pinned PDF.js 6.5.438 constructPath format: [paint op, [DrawOPS buffer], minMax].
 * Only independent, straight, horizontal paint paths are candidates. The raster
 * confirmation in core.ts rejects invisible/clipped/non-dark candidates. */
function groupMeta(args: unknown[]): number[] | null {
  const g = args.length === 1 && args[0] && typeof args[0] === 'object' ? (args[0] as Record<string, unknown>) : null;
  if (
    !g ||
    g.matrix !== null ||
    g.smask !== null ||
    ['isolated', 'knockout', 'needsIsolation', 'hasSoftMask', 'isGray'].some((k) => g[k] !== false)
  )
    return null;
  const b = numbers(g.bbox);
  return b?.length === 4 && b[0] < b[2] && b[1] < b[3] ? b : null;
}
function coversPageBounds(
  b: number[],
  ctm: Matrix,
  viewport: (x: number, y: number) => [number, number],
  size: { width: number; height: number } | undefined,
): boolean {
  if (!size || !(size.width > 0 && Number.isFinite(size.width)) || !(size.height > 0 && Number.isFinite(size.height)))
    return false;
  const corner = (x: number, y: number) => viewport(ctm[0] * x + ctm[2] * y + ctm[4], ctm[1] * x + ctm[3] * y + ctm[5]);
  const p00 = corner(b[0], b[1]),
    p01 = corner(b[0], b[3]),
    p10 = corner(b[2], b[1]),
    p11 = corner(b[2], b[3]);
  const pts = [p00, p01, p10, p11];
  if (!pts.flat().every(Number.isFinite)) return false;
  const eps = 0.001;
  if (
    Math.abs(p00[0] - p01[0]) > eps ||
    Math.abs(p10[0] - p11[0]) > eps ||
    Math.abs(p00[1] - p10[1]) > eps ||
    Math.abs(p01[1] - p11[1]) > eps
  )
    return false;
  const xs = pts.map((p) => p[0]),
    ys = pts.map((p) => p[1]);
  return (
    Math.min(...xs) <= eps &&
    Math.min(...ys) <= eps &&
    Math.max(...xs) >= size.width - eps &&
    Math.max(...ys) >= size.height - eps
  );
}
export function extractPaths(
  list: OperatorList,
  ops: Record<string, number>,
  viewport: (x: number, y: number) => [number, number],
  pageSize?: { width: number; height: number },
): PathEvidence {
  const paths: Band[] = [],
    frames: Band[] = [],
    issues: string[] = [],
    horizontal: Rail[] = [],
    vertical: Rail[] = [],
    tableRails: TableRail[] = [],
    paintedPaths: PaintedPath[] = [],
    diagonalLines: DiagonalLine[] = [];
  let paintUnresolved = false,
    filledPaintUnresolved = false;
  const figureBox: Band = {
    x0: Number.POSITIVE_INFINITY,
    x1: Number.NEGATIVE_INFINITY,
    y0: Number.POSITIVE_INFINITY,
    y1: Number.NEGATIVE_INFINITY,
  };
  const addFigure = (b: Band) => {
    if (!Number.isFinite(b.x0 + b.x1 + b.y0 + b.y1) || b.x1 <= b.x0 || b.y1 <= b.y0) return;
    figureBox.x0 = Math.min(figureBox.x0, b.x0);
    figureBox.x1 = Math.max(figureBox.x1, b.x1);
    figureBox.y0 = Math.min(figureBox.y0, b.y0);
    figureBox.y1 = Math.max(figureBox.y1, b.y1);
  };
  const unknownPaint = () => {
    paintUnresolved = true;
    filledPaintUnresolved = true;
  };
  const imageBands: Band[] = [];
  let imagesUnresolved = false;
  const imageOps = new Set(
    Object.entries(ops)
      .filter(([name]) => /^paint.*Image/u.test(name))
      .map(([, op]) => op),
  );
  if (
    ![
      'save',
      'restore',
      'transform',
      'constructPath',
      'stroke',
      'fill',
      'paintFormXObjectBegin',
      'paintFormXObjectEnd',
    ].every((k) => Number.isInteger(ops[k]))
  )
    throw new Error('PDF.js OPS contract mismatch');
  let ctm: Matrix = [...identity],
    unsupported = 0;
  let fillDark = true,
    strokeDark = true,
    fillColor: string | null = '#000000',
    strokeColor: string | null = '#000000',
    lineWidth = 1;
  const stack: {
    ctm: Matrix;
    fillDark: boolean;
    strokeDark: boolean;
    fillColor: string | null;
    strokeColor: string | null;
    lineWidth: number;
    kind: 'save' | 'form' | 'group';
    bounds?: number[];
  }[] = [];
  const rgb = (value: unknown) =>
    typeof value === 'string' && /^#[0-9a-f]{6}$/iu.test(value) ? value.toLowerCase() : null;
  const darkColor = (value: unknown) =>
    typeof value === 'string' &&
    /^#[0-9a-f]{6}$/iu.test(value) &&
    [1, 3, 5].every((i) => Number.parseInt(value.slice(i, i + 2), 16) <= 51);
  const otherFillColors = new Set(
    Object.entries(ops)
      .filter(([k]) => /^setFill.*Color/u.test(k) && k !== 'setFillRGBColor')
      .map(([, v]) => v),
  );
  const otherStrokeColors = new Set(
    Object.entries(ops)
      .filter(([k]) => /^setStroke.*Color/u.test(k) && k !== 'setStrokeRGBColor')
      .map(([, v]) => v),
  );
  const strokes = new Set(
    ['stroke', 'closeStroke', 'fillStroke', 'eoFillStroke', 'closeFillStroke', 'closeEOFillStroke'].map((k) => ops[k]),
  );
  const fills = new Set(
    ['fill', 'eoFill', 'fillStroke', 'eoFillStroke', 'closeFillStroke', 'closeEOFillStroke'].map((k) => ops[k]),
  );
  const paints = new Set([...strokes, ...fills]);
  const axisTol = 0.001;
  function rail(horizontalAxis: boolean, axis: number, start: number, end: number, dark: boolean) {
    const r = { axis, start, end };
    (horizontalAxis ? horizontal : vertical).push(r);
    if (dark) tableRails.push({ ...r, horizontal: horizontalAxis });
  }
  function filledRail(horizontalAxis: boolean, axis: number, start: number, end: number, thickness: number) {
    if (thickness > 1) return;
    const dark = fillDark;
    if (end - start >= minRail) rail(horizontalAxis, axis, start, end, dark);
    else if (dark) tableRails.push({ horizontal: horizontalAxis, axis, start, end });
  }
  function axisSegment(a: number[], b: number[]) {
    if (Math.abs(a[1] - b[1]) <= contact && Math.abs(a[0] - b[0]) >= minRail)
      rail(true, (a[1] + b[1]) / 2, Math.min(a[0], b[0]), Math.max(a[0], b[0]), strokeDark);
    if (Math.abs(a[0] - b[0]) <= contact && Math.abs(a[1] - b[1]) >= minRail)
      rail(false, (a[0] + b[0]) / 2, Math.min(a[1], b[1]), Math.max(a[1], b[1]), strokeDark);
  }
  for (let i = 0; i < list.fnArray.length; i++) {
    const op = list.fnArray[i],
      args = list.argsArray[i] ?? [];
    if (op === ops.beginAnnotation) {
      unsupported++;
      if (unsupported === 1) issues.push('透過グループ・注釈の独立パス解析は対象外');
      continue;
    }
    if (op === ops.endAnnotation) {
      unsupported = Math.max(0, unsupported - 1);
      continue;
    }
    if (op === ops.beginGroup) {
      const b = groupMeta(args);
      if (unsupported === 0 && b && coversPageBounds(b, ctm, viewport, pageSize)) {
        stack.push({
          ctm: [...ctm],
          fillDark,
          strokeDark,
          fillColor,
          strokeColor,
          lineWidth,
          kind: 'group',
          bounds: b,
        });
      } else {
        unsupported++;
        if (unsupported === 1) issues.push('透過グループ・注釈の独立パス解析は対象外');
      }
      continue;
    }
    if (op === ops.endGroup) {
      if (unsupported === 0 && stack.at(-1)?.kind === 'group') {
        const prev = stack.pop()!;
        const b = groupMeta(args);
        if (!b || !prev.bounds || b.some((v, k) => v !== prev.bounds![k])) throw new Error('不正な描画状態スタック');
        ({ ctm, fillDark, strokeDark, fillColor, strokeColor, lineWidth } = prev);
      } else {
        unsupported = Math.max(0, unsupported - 1);
      }
      continue;
    }
    if (unsupported) {
      if (imageOps.has(op)) imagesUnresolved = true;
      continue;
    }
    if (op === ops.save || op === ops.paintFormXObjectBegin) {
      stack.push({
        ctm: [...ctm],
        fillDark,
        strokeDark,
        fillColor,
        strokeColor,
        lineWidth,
        kind: op === ops.save ? 'save' : 'form',
      });
      if (op === ops.paintFormXObjectBegin && args[0] != null) {
        const m = matrix(args[0]);
        if (!m) throw new Error('不正なフォーム座標変換');
        ctm = multiply(ctm, m);
      }
      continue;
    }
    if (op === ops.restore || op === ops.paintFormXObjectEnd) {
      const expected = op === ops.restore ? 'save' : 'form',
        previous = stack.pop();
      if (!previous || previous.kind !== expected) throw new Error('不正な描画状態スタック');
      ({ ctm, fillDark, strokeDark, fillColor, strokeColor, lineWidth } = previous);
      continue;
    }
    if (op === ops.transform) {
      const m = matrix(args);
      if (!m) throw new Error('不正な座標変換');
      ctm = multiply(ctm, m);
      continue;
    }
    if (
      op === ops.setGState &&
      Array.isArray(args[0]) &&
      args[0].some(
        (v) =>
          Array.isArray(v) &&
          v.length === 2 &&
          !(
            (v[0] === 'BM' && v[1] === 'source-over') ||
            ((v[0] === 'ca' || v[0] === 'CA') && v[1] === 1) ||
            (v[0] === 'SMask' && v[1] === false)
          ),
      )
    ) {
      unknownPaint();
      continue;
    }
    if (imageOps.has(op)) {
      // Conservative paint envelope, not a visible crop. A complex or unknown
      // image operator invalidates the complete page-level boundary evidence.
      if (op !== ops.paintImageXObject && op !== ops.paintInlineImageXObject) {
        imagesUnresolved = true;
        continue;
      }
      const corners = [
        [0, 0],
        [1, 0],
        [0, 1],
        [1, 1],
      ].map(([x, y]) => viewport(ctm[0] * x + ctm[2] * y + ctm[4], ctm[1] * x + ctm[3] * y + ctm[5]));
      const x0 = Math.min(...corners.map((p) => p[0])),
        x1 = Math.max(...corners.map((p) => p[0])),
        y0 = Math.min(...corners.map((p) => p[1])),
        y1 = Math.max(...corners.map((p) => p[1]));
      if (![x0, x1, y0, y1].every(Number.isFinite) || x1 <= x0 || y1 <= y0) imagesUnresolved = true;
      else imageBands.push({ x0, x1, y0, y1 });
      continue;
    }
    if (op === ops.setFillRGBColor) {
      fillColor = rgb(args[0]);
      fillDark = darkColor(args[0]);
      continue;
    }
    if (op === ops.setStrokeRGBColor) {
      strokeColor = rgb(args[0]);
      strokeDark = darkColor(args[0]);
      continue;
    }
    if (op === ops.setLineWidth) {
      lineWidth = typeof args[0] === 'number' && args[0] >= 0 ? args[0] : Number.POSITIVE_INFINITY;
      continue;
    }
    if (otherFillColors.has(op)) {
      fillColor = null;
      fillDark = false;
      continue;
    }
    if (otherStrokeColors.has(op)) {
      strokeColor = null;
      strokeDark = false;
      continue;
    }
    if (op !== ops.constructPath) continue;
    if (typeof args[0] !== 'number' || !paints.has(args[0])) {
      if (args[0] !== ops.endPath && args[0] !== ops.clip && args[0] !== ops.eoClip) unknownPaint();
      continue;
    }
    const bounds = numbers(args[2]);
    if (!bounds || bounds.length !== 4) {
      unknownPaint();
      continue;
    }
    const data = Array.isArray(args[1]) ? numbers(args[1][0]) : null;
    if (!data) {
      unknownPaint();
      issues.push('未対応の描画パス形式');
      continue;
    }
    // DrawOPS constants are pinned by the PDF.js version; split independent subpaths.
    const subpaths: number[][][] = [];
    let points: number[][] = [];
    let valid = true;
    for (let j = 0; j < data.length; ) {
      const command = data[j++];
      if (command === 0) {
        if (points.length) subpaths.push(points);
        points = [];
      } else if (command === 4) {
        if (points.length > 1) points.push(points[0]);
        continue;
      } else if (command !== 1) {
        valid = false;
        break;
      }
      if (j + 1 >= data.length) {
        valid = false;
        break;
      }
      points.push([data[j++], data[j++]]);
    }
    if (!valid) {
      const corner = (x: number, y: number) =>
        viewport(ctm[0] * x + ctm[2] * y + ctm[4], ctm[1] * x + ctm[3] * y + ctm[5]);
      const pts = [
        corner(bounds[0], bounds[1]),
        corner(bounds[0], bounds[3]),
        corner(bounds[2], bounds[1]),
        corner(bounds[2], bounds[3]),
      ];
      if (pts.flat().every(Number.isFinite)) {
        const xs = pts.map((p) => p[0]),
          ys = pts.map((p) => p[1]);
        addFigure({ x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) });
      }
      unknownPaint();
      continue;
    }
    if (points.length) subpaths.push(points);
    const paintStart = paintedPaths.length;
    if (subpaths.length !== 1) paintUnresolved = true;
    for (const pts of subpaths) {
      if (pts.length < 2) {
        unknownPaint();
        continue;
      }
      const transformed = pts.map(([x, y]) =>
        viewport(ctm[0] * x + ctm[2] * y + ctm[4], ctm[1] * x + ctm[3] * y + ctm[5]),
      );
      const x0 = Math.min(...transformed.map((p) => p[0])),
        x1 = Math.max(...transformed.map((p) => p[0]));
      const y0 = Math.min(...transformed.map((p) => p[1])),
        y1 = Math.max(...transformed.map((p) => p[1]));
      const bounds = { x0, x1, y0, y1 };
      const tx = Math.min(axisTol, (x1 - x0) / 4),
        ty = Math.min(axisTol, (y1 - y0) / 4);
      const corners = new Set(
        transformed.map(
          ([x, y]) =>
            `${x1 > x0 && Math.abs(x - x0) <= tx ? '0' : x1 > x0 && Math.abs(x - x1) <= tx ? '1' : '?'}${y1 > y0 && Math.abs(y - y0) <= ty ? '0' : y1 > y0 && Math.abs(y - y1) <= ty ? '1' : '?'}`,
        ),
      );
      const orthogonal = transformed.every((point, j) => {
        const next = transformed[(j + 1) % transformed.length];
        return Math.abs(point[0] - next[0]) <= axisTol || Math.abs(point[1] - next[1]) <= axisTol;
      });
      const rectangle =
        orthogonal && x1 > x0 && y1 > y0 && corners.size === 4 && ['00', '01', '10', '11'].every((c) => corners.has(c));
      const onlyFill = fills.has(args[0]) && !strokes.has(args[0]),
        onlyStroke = strokes.has(args[0]) && !fills.has(args[0]);
      if (onlyFill && rectangle) {
        const n = transformed.length,
          closed =
            n === 5 &&
            Math.abs(transformed[0][0] - transformed[4][0]) <= axisTol &&
            Math.abs(transformed[0][1] - transformed[4][1]) <= axisTol;
        if (n !== 4 && !closed) filledPaintUnresolved = true;
      }
      const narrowLine =
        onlyStroke && transformed.length === 2 && (Math.abs(x1 - x0) <= axisTol || Math.abs(y1 - y0) <= axisTol);
      const origin = viewport(ctm[4], ctm[5]),
        vx = viewport(ctm[0] + ctm[4], ctm[1] + ctm[5]),
        vy = viewport(ctm[2] + ctm[4], ctm[3] + ctm[5]);
      const strokeWidth =
        lineWidth *
        Math.max(Math.hypot(vx[0] - origin[0], vx[1] - origin[1]), Math.hypot(vy[0] - origin[0], vy[1] - origin[1]));
      if (
        args[0] === ops.stroke &&
        subpaths.length === 1 &&
        transformed.length === 2 &&
        strokeDark &&
        strokeWidth > 0 &&
        strokeWidth <= 1 &&
        [x0, x1, y0, y1].every(Number.isFinite) &&
        x1 - x0 >= minRail &&
        y1 - y0 >= minRail
      ) {
        const [from, to] = transformed;
        diagonalLines.push({ from, to });
      }
      paintedPaths.push({
        ...bounds,
        kind: onlyFill && rectangle ? 'rectangle' : narrowLine ? 'line' : 'other',
        color: onlyFill ? fillColor : onlyStroke ? strokeColor : null,
        strokeWidth: onlyStroke ? strokeWidth : 0,
      });
      if (!orthogonal && x1 > x0 && y1 > y0) addFigure(bounds);
      if (
        onlyStroke &&
        rectangle &&
        strokeDark &&
        strokeWidth > 0 &&
        ((transformed.length === 5 &&
          Math.abs(transformed[0][0] - transformed[4][0]) <= axisTol &&
          Math.abs(transformed[0][1] - transformed[4][1]) <= axisTol) ||
          (transformed.length === 4 && [ops.closeStroke, ops.closeFillStroke, ops.closeEOFillStroke].includes(args[0])))
      )
        frames.push(bounds);
      if (x1 - x0 > 0 && y1 - y0 <= (x1 - x0) * 0.2) paths.push(bounds);
      if (strokes.has(args[0])) {
        for (let j = 1; j < transformed.length; j++) axisSegment(transformed[j - 1], transformed[j]);
        if ([ops.closeStroke, ops.closeFillStroke, ops.closeEOFillStroke].includes(args[0]))
          axisSegment(transformed.at(-1)!, transformed[0]);
      }
      if (fills.has(args[0])) {
        // A filled narrow rectangle represents one rail, not four table boundaries.
        const w = x1 - x0,
          h = y1 - y0;
        if (rectangle && h > 0 && w >= h * 5) filledRail(true, (y0 + y1) / 2, x0, x1, h);
        if (rectangle && w > 0 && h >= w * 5) filledRail(false, (x0 + x1) / 2, y0, y1, w);
      }
    }
    if (subpaths.length !== 1) {
      const batch = paintedPaths.slice(paintStart);
      if (
        batch.length !== subpaths.length ||
        batch.some((p) => p.kind !== 'rectangle' || !black(p)) ||
        batch.some((a, i) => batch.slice(i + 1).some((b) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1))
      )
        filledPaintUnresolved = true;
    }
  }
  if (ruledGrid(horizontal, vertical)) issues.push('罫線付きの表・格子構造: 行列関係未解決');
  if (stack.length || unsupported) issues.push('描画状態の終端が未解決');
  const gridRails = [
    ...horizontal.map((r) => ({ ...r, horizontal: true })),
    ...vertical.map((r) => ({ ...r, horizontal: false })),
    ...tableRails.filter((r) => r.end - r.start < minRail),
  ];
  return {
    paths,
    frames,
    issues,
    tableRails,
    gridRails,
    paintedPaths,
    diagonalLines,
    paintUnresolved,
    filledPaintUnresolved: filledPaintUnresolved || issues.some((s) => !s.includes('格子構造')),
    hasVectorFigure: figureBox.x1 - figureBox.x0 >= 36 && figureBox.y1 - figureBox.y0 >= 36,
    imageBands: imagesUnresolved || stack.length || unsupported ? null : imageBands,
  };
}

/** Use the same connected rail components for extraction and notification coverage. */
function railComponents(rails: TableRail[]): TableRail[][] {
  const joined = [
    ...joinedRails(rails.filter((r) => r.horizontal)).map((r) => ({ ...r, horizontal: true })),
    ...joinedRails(rails.filter((r) => !r.horizontal)).map((r) => ({ ...r, horizontal: false })),
  ];
  const remaining = new Set(joined.filter((r) => r.end - r.start >= minRail)),
    components: TableRail[][] = [];
  while (remaining.size) {
    const component = [remaining.values().next().value!];
    remaining.delete(component[0]);
    for (let i = 0; i < component.length; i++)
      for (const r of remaining) {
        if (r.horizontal !== component[i].horizontal && touches(r, component[i])) {
          component.push(r);
          remaining.delete(r);
        }
      }
    components.push(component);
  }
  return components;
}
function rectangularGrid(component: TableRail[]): { xs: number[]; ys: number[] } | null {
  const near = (a: number, b: number) => Math.abs(a - b) <= contact;
  const h = component.filter((r) => r.horizontal).sort((a, b) => a.axis - b.axis),
    v = component.filter((r) => !r.horizontal).sort((a, b) => a.axis - b.axis);
  if (h.length < 2 || v.length < 2 || (h.length - 1) * (v.length - 1) < 2) return null;
  const xs = v.map((r) => r.axis),
    ys = h.map((r) => r.axis);
  if (xs.some((x, i) => i > 0 && near(x, xs[i - 1])) || ys.some((y, i) => i > 0 && near(y, ys[i - 1]))) return null;
  if (
    !h.every((r) => near(r.start, xs[0]) && near(r.end, xs.at(-1)!)) ||
    !v.every((r) => near(r.start, ys[0]) && near(r.end, ys.at(-1)!))
  )
    return null;
  if (!h.every((r) => v.every((c) => touches(r, c)))) return null;
  return { xs, ys };
}
/** Complete rectangular components only. Partial/merged cell grids remain unresolved. */
export function tableGrids(rails: TableRail[]): { xs: number[]; ys: number[]; rails: TableRail[] }[] {
  const near = (a: number, b: number) => Math.abs(a - b) <= contact;
  const grids = railComponents(rails).flatMap((component) => {
    const grid = rectangularGrid(component);
    if (!grid) return [];
    const originals = rails.filter((r) =>
      component.some(
        (c) =>
          c.horizontal === r.horizontal &&
          near(c.axis, r.axis) &&
          r.start >= c.start - contact &&
          r.end <= c.end + contact,
      ),
    );
    return [{ ...grid, rails: originals }];
  });
  return grids.filter(
    (g, i) =>
      !grids.some(
        (o, j) =>
          i !== j &&
          g.xs[0] < o.xs.at(-1)! &&
          o.xs[0] < g.xs.at(-1)! &&
          g.ys[0] < o.ys.at(-1)! &&
          o.ys[0] < g.ys.at(-1)!,
      ),
  );
}
/** Prove coverage of every detected grid, including partial or non-dark components.
 * This is a necessary extraction fact, not a sufficient strict-table projection proof. */
export function allGridComponentsCovered(rails: TableRail[], tables: readonly PhysicalTable[]): boolean {
  if (!tables.length) return false;
  const components = railComponents(rails).filter((c) =>
    ruledGrid(
      c.filter((r) => r.horizontal),
      c.filter((r) => !r.horizontal),
    ),
  );
  if (components.length !== tables.length) return false;
  const same = (a: number[], b: number[]) => a.length === b.length && a.every((n, i) => Math.abs(n - b[i]) <= contact);
  const remaining = new Set(tables);
  for (const component of components) {
    const grid = rectangularGrid(component);
    if (!grid) return false;
    const matches = [...remaining].filter((t) => same(grid.xs, t.xs) && same(grid.ys, t.ys));
    if (matches.length !== 1) return false;
    remaining.delete(matches[0]);
  }
  return remaining.size === 0;
}
function visibleRail(r: TableRail, raster: RailRaster): boolean {
  const { scale, width, height } = raster;
  if (scale < 3) return false;
  const start = Math.ceil(r.start * scale),
    end = Math.floor(r.end * scale);
  const length = r.horizontal ? width : height,
    cross = r.horizontal ? height : width;
  if (end <= start || start < 0 || end > length) return false;
  const min = Math.max(0, Math.ceil((r.axis - contact) * scale - 0.5)),
    max = Math.min(cross - 1, Math.floor((r.axis + contact) * scale - 0.5));
  if (max < min) return false;
  const x = r.horizontal ? start : min,
    y = r.horizontal ? min : start;
  const w = r.horizontal ? end - start : max - min + 1,
    h = r.horizontal ? max - min + 1 : end - start;
  const data = raster.read(x, y, w, h);
  for (let a = start; a < end; a++) {
    let visible = false;
    for (let b = min; b <= max; b++) {
      const k = 4 * (r.horizontal ? (b - min) * w + a - start : (a - start) * w + b - min);
      if (data[k + 3] === 255 && data[k] <= 51 && data[k + 1] <= 51 && data[k + 2] <= 51) {
        visible = true;
        break;
      }
    }
    if (!visible) return false;
  }
  return true;
}
/** Each elementary grid slot has exactly one source-cell owner. Only the owner origin contains text. */
export function tableFromCells(xs: number[], ys: number[], spans: CellSpan[], raw: RawItem[]): PhysicalTable | null {
  const cells = Array.from({ length: ys.length - 1 }, () =>
    Array.from({ length: xs.length - 1 }, () => [] as number[]),
  );
  const owners = Array.from({ length: ys.length - 1 }, () => Array<CellSpan | undefined>(xs.length - 1));
  for (const span of spans)
    for (let r = span.row; r < span.row + span.rowspan; r++)
      for (let c = span.col; c < span.col + span.colspan; c++) {
        if (owners[r][c]) return null;
        owners[r][c] = span;
      }
  const boundarySpaces: number[] = [];
  for (let i = 0; i < raw.length; i++) {
    const a = raw[i];
    if (!a.text) continue;
    const left = a.x,
      right = a.x + a.width,
      top = a.y - a.height,
      bottom = a.y;
    if (right < xs[0] || left > xs.at(-1)! || bottom < ys[0] || top > ys.at(-1)!) continue;
    // Locate the owner by the item midpoint. A midpoint on a missing interior
    // edge is unambiguous only when both adjacent slots have the same owner.
    const at = (bounds: number[], value: number) =>
      value <= bounds[0] || value >= bounds.at(-1)!
        ? []
        : bounds.flatMap((v, i) => (i + 1 < bounds.length && v <= value && value <= bounds[i + 1] ? [i] : []));
    const rr = at(ys, (top + bottom) / 2),
      cc = at(xs, (left + right) / 2);
    const possibilities = new Set(rr.flatMap((r) => cc.map((c) => owners[r][c]))),
      owner = possibilities.size === 1 ? [...possibilities][0] : undefined;
    const rightTol =
      owner && owner.col + owner.colspan === xs.length - 1 && /[。、．，）)」』]$/u.test(a.text.trimEnd())
        ? contact + a.height * 0.35
        : contact;
    if (
      !owner ||
      left < xs[owner.col] - contact ||
      right > xs[owner.col + owner.colspan] + rightTol ||
      top < ys[owner.row] - contact ||
      bottom > ys[owner.row + owner.rowspan] + contact
    ) {
      if (a.text.trim()) return null;
      boundarySpaces.push(i);
      continue;
    }
    if (
      a.dir !== 'ltr' ||
      a.width < 0 ||
      a.height <= 0 ||
      a.transform[0] <= 0 ||
      Math.abs(a.transform[1]) > 0.001 ||
      Math.abs(a.transform[2]) > 0.001
    )
      return null;
    cells[owner.row][owner.col].push(i);
  }
  const baseline = (i: number) => Math.round(raw[i].y * 2) / 2;
  const rows = cells.map((row) =>
    row.map((cell) => {
      const lines: number[][] = [];
      for (const i of cell.sort((a, b) => baseline(a) - baseline(b) || raw[a].x - raw[b].x || a - b)) {
        const line = lines.at(-1);
        if (line && baseline(line[0]) === baseline(i)) line.push(i);
        else lines.push([i]);
      }
      return lines;
    }),
  );
  const merged = spans.filter((c) => c.rowspan > 1 || c.colspan > 1);
  return { xs, ys, rows, boundarySpaces, ...(merged.length ? { spans: merged } : {}) };
}
export function physicalTables(rails: TableRail[], raw: RawItem[], raster: RailRaster): PhysicalTable[] {
  const tables: PhysicalTable[] = [];
  for (const { xs, ys, rails: originals } of tableGrids(rails)) {
    if (!originals.every((r) => visibleRail(r, raster))) continue;
    const spans = ys.slice(1).flatMap((_, row) => xs.slice(1).map((_, col) => ({ row, col, rowspan: 1, colspan: 1 })));
    const table = tableFromCells(xs, ys, spans, raw);
    if (table) tables.push(table);
  }
  return tables;
}

// Positive filled-rail proof: use the actual occupied rectangles, not an enlarged
// centerline tolerance. This numerical epsilon is for PDF float conversion only.
const epsilon = 0.001,
  edgeTol = 0.05;
interface FilledRail extends Band {
  horizontal: boolean;
  low: number;
  high: number;
  start: number;
  end: number;
  paint: PaintedPath;
  isLine?: boolean;
}
interface RailBand {
  low: number;
  high: number;
  intervals: [number, number][];
  hasLine: boolean;
}
interface FilledTableProof {
  bounds: Band;
  table: PhysicalTable | null;
}
const black = (p: PaintedPath) =>
  p.color !== null &&
  /^#[0-9a-f]{6}$/u.test(p.color) &&
  [1, 3, 5].every((i) => Number.parseInt(p.color!.slice(i, i + 2), 16) <= 51);
const intersects = (a: Band, b: Band) =>
  a.x0 <= b.x1 + edgeTol && b.x0 <= a.x1 + edgeTol && a.y0 <= b.y1 + edgeTol && b.y0 <= a.y1 + edgeTol;
function filledRail(p: PaintedPath): FilledRail | null {
  if (!black(p) || ![p.x0, p.x1, p.y0, p.y1].every(Number.isFinite)) return null;
  const w = p.x1 - p.x0,
    h = p.y1 - p.y0;
  if (p.kind === 'rectangle') {
    if (w <= 0 || h <= 0) return null;
    if (h <= 1 + epsilon && w >= 5 * h)
      return { ...p, horizontal: true, low: p.y0, high: p.y1, start: p.x0, end: p.x1, paint: p };
    if (w <= 1 + epsilon && h >= 5 * w)
      return { ...p, horizontal: false, low: p.x0, high: p.x1, start: p.y0, end: p.y1, paint: p };
    return null;
  }
  if (p.kind === 'line' && p.strokeWidth > 0 && p.strokeWidth <= 1 + epsilon) {
    const half = p.strokeWidth / 2;
    if (h <= epsilon && w >= minRail) {
      const axis = (p.y0 + p.y1) / 2;
      return {
        x0: p.x0,
        x1: p.x1,
        y0: axis - half,
        y1: axis + half,
        horizontal: true,
        low: axis - half,
        high: axis + half,
        start: p.x0,
        end: p.x1,
        paint: p,
        isLine: true,
      };
    }
    if (w <= epsilon && h >= minRail) {
      const axis = (p.x0 + p.x1) / 2;
      return {
        x0: axis - half,
        x1: axis + half,
        y0: p.y0,
        y1: p.y1,
        horizontal: false,
        low: axis - half,
        high: axis + half,
        start: p.y0,
        end: p.y1,
        paint: p,
        isLine: true,
      };
    }
  }
  return null;
}
function railBands(rails: FilledRail[], horizontal: boolean): RailBand[] {
  const result: RailBand[] = [];
  for (const r of rails
    .filter((r) => r.horizontal === horizontal)
    .sort((a, b) => (a.low + a.high) / 2 - (b.low + b.high) / 2 || a.low - b.low || a.start - b.start)) {
    const last = result.at(-1);
    const sameRect = !!last && Math.abs(last.low - r.low) <= edgeTol && Math.abs(last.high - r.high) <= edgeTol;
    const sameLine =
      !!last?.hasLine && !!r.isLine && Math.abs((last.low + last.high) / 2 - (r.low + r.high) / 2) <= edgeTol;
    if (last && (sameRect || sameLine)) {
      last.intervals.push([r.start, r.end]);
      if (sameLine) {
        last.low = Math.min(last.low, r.low);
        last.high = Math.max(last.high, r.high);
      }
    } else result.push({ low: r.low, high: r.high, intervals: [[r.start, r.end]], hasLine: !!r.isLine });
  }
  return result;
}
/** 1: proved complete; 0: absent; -1: partial/ambiguous. */
function edgeCoverage(intervals: [number, number][], start: number, end: number): number {
  if (end - start <= edgeTol) return -1;
  const hits = intervals
    .map(([a, b]) => [Math.max(a, start), Math.min(b, end)])
    .filter(([a, b]) => b - a > edgeTol)
    .sort((a, b) => a[0] - b[0]);
  if (!hits.length) return 0;
  let pos = start;
  for (const [a, b] of hits) {
    if (a > pos + edgeTol) return -1;
    pos = Math.max(pos, b);
  }
  return pos >= end - edgeTol ? 1 : -1;
}
function visibleFilledRail(r: FilledRail, raster: RailRaster, allowClippedSeam = false): boolean {
  const { scale, width, height } = raster;
  if (scale < 3) return false;
  const a = Math.ceil(r.start * scale),
    z = Math.floor(r.end * scale),
    b = Math.ceil(r.low * scale - 0.5),
    e = Math.floor(r.high * scale - 0.5) + 1;
  if (z <= a || e <= b || a < 0 || b < 0 || z > (r.horizontal ? width : height) || e > (r.horizontal ? height : width))
    return false;
  const w = r.horizontal ? z - a : e - b,
    h = r.horizontal ? e - b : z - a,
    data = raster.read(r.horizontal ? a : b, r.horizontal ? b : a, w, h);
  const maxSeam = allowClippedSeam ? Math.ceil(scale * 0.75) : 0;
  let darkCount = 0,
    lightRun = 0;
  for (let i = 0; i < z - a; i++) {
    let dark = false;
    for (let j = 0; j < e - b; j++) {
      const k = 4 * (r.horizontal ? j * w + i : i * w + j);
      if (data[k + 3] === 255 && data[k] <= 51 && data[k + 1] <= 51 && data[k + 2] <= 51) {
        dark = true;
        break;
      }
    }
    if (dark) {
      darkCount++;
      lightRun = 0;
    } else if (!allowClippedSeam || ++lightRun > maxSeam) return false;
  }
  return !allowClippedSeam || darkCount >= (z - a) * 0.9;
}
function tableProofRails(paints: PaintedPath[]): FilledRail[] {
  const rects: FilledRail[] = [],
    lines: FilledRail[] = [];
  for (const p of paints) {
    const r = filledRail(p);
    if (r) (r.isLine ? lines : rects).push(r);
  }
  const keptLines = lines.filter((l) => {
    const axis = (l.low + l.high) / 2;
    return !rects.some(
      (r) =>
        r.horizontal === l.horizontal &&
        axis >= r.low - epsilon &&
        axis <= r.high + epsilon &&
        l.start >= r.start - epsilon &&
        l.end <= r.end + epsilon,
    );
  });
  return [...rects, ...keptLines];
}
export function hasTableProofCandidate(paints: PaintedPath[]): boolean {
  const rails = tableProofRails(paints);
  return (
    rails.length >= 4 &&
    rails.length <= 4096 &&
    railBands(rails, true).length >= 2 &&
    railBands(rails, false).length >= 2
  );
}
function provedSpans(h: RailBand[], v: RailBand[]): CellSpan[] | null {
  const nr = h.length - 1,
    nc = v.length - 1;
  if (
    nr * nc > 10000 ||
    h.some((r, i) => i > 0 && r.low - h[i - 1].high <= epsilon) ||
    v.some((r, i) => i > 0 && r.low - v[i - 1].high <= epsilon)
  )
    return null;
  const H = h.map((r) => v.slice(1).map((q, c) => edgeCoverage(r.intervals, v[c].high, q.low)));
  const V = h.slice(1).map((q, r) => v.map((c) => edgeCoverage(c.intervals, h[r].high, q.low)));
  if (
    H.some((row) => row.includes(-1)) ||
    V.some((row) => row.includes(-1)) ||
    H[0].some((x) => x !== 1) ||
    H[nr].some((x) => x !== 1) ||
    V.some((row) => row[0] !== 1 || row[nc] !== 1)
  )
    return null;
  const rest = new Set(Array.from({ length: nr * nc }, (_, i) => i)),
    spans: CellSpan[] = [];
  while (rest.size) {
    const first = rest.values().next().value!,
      queue = [first];
    rest.delete(first);
    let r0 = nr,
      c0 = nc,
      r1 = 0,
      c1 = 0;
    for (let i = 0; i < queue.length; i++) {
      const r = Math.floor(queue[i] / nc),
        c = queue[i] % nc;
      r0 = Math.min(r, r0);
      c0 = Math.min(c, c0);
      r1 = Math.max(r + 1, r1);
      c1 = Math.max(c + 1, c1);
      for (const [rr, cc, edge] of [
        [r - 1, c, H[r][c]],
        [r + 1, c, H[r + 1][c]],
        [r, c - 1, V[r][c]],
        [r, c + 1, V[r][c + 1]],
      ])
        if (rr >= 0 && rr < nr && cc >= 0 && cc < nc && edge === 0 && rest.delete(rr * nc + cc))
          queue.push(rr * nc + cc);
    }
    if (queue.length !== (r1 - r0) * (c1 - c0)) return null;
    for (let r = r0 + 1; r < r1; r++) for (let c = c0; c < c1; c++) if (H[r][c] !== 0) return null;
    for (let r = r0; r < r1; r++) for (let c = c0 + 1; c < c1; c++) if (V[r][c] !== 0) return null;
    spans.push({ row: r0, col: c0, rowspan: r1 - r0, colspan: c1 - c0 });
  }
  return spans;
}
/** Distinct connected rail components (filled rectangles and thin black strokes). Unknown overlapping paint rejects
 * the new proof; matching fine strokes on the same filled rail are not new edges. */
export function filledTableProofs(
  paints: PaintedPath[],
  raw: RawItem[],
  raster: RailRaster,
  paintResolved = true,
): FilledTableProof[] {
  const rails = tableProofRails(paints);
  if (rails.length > 4096) return [];
  const remaining = new Set(rails),
    proofs: FilledTableProof[] = [];
  while (remaining.size) {
    const component = [remaining.values().next().value!];
    remaining.delete(component[0]);
    for (let i = 0; i < component.length; i++)
      for (const r of remaining)
        if (intersects(r, component[i])) {
          remaining.delete(r);
          component.push(r);
        }
    const h = railBands(component, true),
      v = railBands(component, false);
    if (h.length < 2 || v.length < 2 || (h.length - 1) * (v.length - 1) < 2) continue;
    const bounds = { x0: v[0].low, x1: v.at(-1)!.high, y0: h[0].low, y1: h.at(-1)!.high };
    const proof: FilledTableProof = { bounds, table: null };
    proofs.push(proof);
    if (!paintResolved) continue;
    const own = new Set(component.map((r) => r.paint));
    const extra = paints.filter((p) => intersects(p, bounds) && !own.has(p));
    if (
      extra.some((p) => {
        if (
          p.kind === 'rectangle' &&
          black(p) &&
          p.x1 - p.x0 > 0 &&
          p.x1 - p.x0 <= 1 + epsilon &&
          p.y1 - p.y0 > 0 &&
          p.y1 - p.y0 <= 1 + epsilon &&
          h.some((band) => p.y0 >= band.low - edgeTol && p.y1 <= band.high + edgeTol) &&
          v.some((band) => p.x0 >= band.low - edgeTol && p.x1 <= band.high + edgeTol)
        )
          return false;
        if (p.kind !== 'line' || !black(p) || p.strokeWidth <= 0 || p.strokeWidth > 1 + epsilon) return true;
        const horizontal = Math.abs(p.y1 - p.y0) <= epsilon,
          vertical = Math.abs(p.x1 - p.x0) <= epsilon;
        if (!horizontal && !vertical) return true;
        const axis = horizontal ? (p.y0 + p.y1) / 2 : (p.x0 + p.x1) / 2,
          start = horizontal ? p.x0 : p.y0,
          end = horizontal ? p.x1 : p.y1;
        return !component.some(
          (r) =>
            r.horizontal === horizontal &&
            axis >= r.low - epsilon &&
            axis <= r.high + epsilon &&
            start >= r.start - epsilon &&
            end <= r.end + epsilon,
        );
      })
    )
      continue;
    const spans = provedSpans(h, v);
    if (
      !spans ||
      !component.every((r) => {
        const bStart = r.horizontal ? bounds.x0 : bounds.y0,
          bEnd = r.horizontal ? bounds.x1 : bounds.y1,
          start = Math.max(r.start, bStart),
          end = Math.min(r.end, bEnd),
          clippedCorner = r.start < bStart - 1 || r.end > bEnd + 1;
        if (end - start <= edgeTol) return false;
        return r.isLine
          ? visibleRail({ horizontal: r.horizontal, axis: (r.low + r.high) / 2, start, end }, raster)
          : visibleFilledRail({ ...r, start, end }, raster, clippedCorner);
      })
    )
      continue;
    const xs = v.map((r) => (r.low + r.high) / 2),
      ys = h.map((r) => (r.low + r.high) / 2);
    proof.table = tableFromCells(xs, ys, spans, raw);
  }
  return proofs;
}

/** Limited positive evidence: every painted path touching the table is a grid rail or a same-color cell background. */
export function tableMarksResolved(table: PhysicalTable, evidence: PathEvidence): boolean {
  if (evidence.paintUnresolved || evidence.issues.some((issue) => !issue.includes('格子構造'))) return false;
  const { xs, ys } = table,
    near = (a: number, b: number) => Math.abs(a - b) <= contact + 1e-7;
  const within = (a: Band, b: Band) =>
    a.x0 >= b.x0 - contact && a.x1 <= b.x1 + contact && a.y0 >= b.y0 - contact && a.y1 <= b.y1 + contact;
  const outer = { x0: xs[0], x1: xs.at(-1)!, y0: ys[0], y1: ys.at(-1)! };
  const hits = (a: Band, b: Band) =>
    a.x0 <= b.x1 + contact && a.x1 >= b.x0 - contact && a.y0 <= b.y1 + contact && a.y1 >= b.y0 - contact;
  const rgb = (s: string | null) => (s ? [1, 3, 5].map((i) => Number.parseInt(s.slice(i, i + 2), 16)) : []);
  const dark = (p: PaintedPath) => p.color !== null && rgb(p.color).every((c) => c <= 51);
  const light = (p: PaintedPath) => p.color !== null && rgb(p.color).every((c) => c >= 160);
  const paints = evidence.paintedPaths.filter((p) => hits(p, outer));
  const backgrounds = paints.filter(
    (p) =>
      p.kind === 'rectangle' &&
      light(p) &&
      ys
        .slice(1)
        .some((y, r) =>
          xs.slice(1).some((x, c) => near(p.x0, xs[c]) && near(p.x1, x) && near(p.y0, ys[r]) && near(p.y1, y)),
        ),
  );
  const rail = (p: PaintedPath) =>
    within(p, outer) &&
    dark(p) &&
    (p.kind === 'rectangle' || (p.kind === 'line' && p.strokeWidth > 0 && p.strokeWidth <= 1 + 1e-7)) &&
    ((p.y1 - p.y0 <= 1 + 1e-7 && ys.some((y) => near((p.y0 + p.y1) / 2, y))) ||
      (p.x1 - p.x0 <= 1 + 1e-7 && xs.some((x) => near((p.x0 + p.x1) / 2, x))));
  return (
    paints.length > 0 &&
    paints.every(
      (p) =>
        rail(p) ||
        (p.kind === 'rectangle' && light(p) && backgrounds.some((bg) => p.color === bg.color && within(p, bg))),
    )
  );
}
