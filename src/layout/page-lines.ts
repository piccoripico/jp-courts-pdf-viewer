import type { PositionedGlyph } from '../pdf/source-glyphs.js';
import {
  type IndexedItem,
  type Band,
  type Geometry,
  type SpaceProof,
  type Part,
  type RawItem,
  spaceText,
  spaceWidthConflict,
  isolatedSpaceGap,
  type MarginNumberLayout,
  median,
  type Raster,
  type Page,
  type PageImage,
  type Line,
  hasColumnGap,
  namingStart,
  lineText,
} from '../pdf/core-types.js';
import {
  type UnderlineBand,
  type UnderlineRow,
  bindUnderlineRow,
  sourceUnderlineExtent,
  coveredRange,
  sourceUnderlineRange,
  markContinuousSpaces,
  confirmedBands,
} from '../pdf/underline.js';

function suppressSyntheticSpaces(
  items: IndexedItem[],
  g: Geometry,
  scripts: ReadonlyMap<number, 'sup' | 'sub'>,
  sourceGlyphs?: () => PositionedGlyph[] | null,
): Map<number, { start: number; end: number; x0: number; x1: number }[]> {
  const result = new Map<number, { start: number; end: number; x0: number; x1: number }[]>();
  if (!sourceGlyphs || !items.some((e) => e.item.text.trim() && e.item.text.includes(' '))) return result;
  const glyphs = sourceGlyphs();
  if (!glyphs?.length) return result;
  const checkGroup = (groupItems: IndexedItem[], targetY: number, em: number, cjkTol: number) => {
    if (!groupItems.some((e) => e.item.text.includes(' '))) return;
    const row = glyphs.filter((gl) => Math.abs(gl.y - targetY) <= 0.05 + 1e-7).sort((a, b) => a.x0 - b.x0);
    if (!row.length) return;
    const visible: { glyph: PositionedGlyph; rowIndex: number }[] = [];
    for (let i = 0; i < row.length; i++) if (row[i].text.trim()) visible.push({ glyph: row[i], rowIndex: i });
    const itemStarts = new Map<number, number>();
    let at = 0;
    for (const { item, index } of groupItems) {
      const nw = item.text.replace(/\s/gu, '');
      const start = at;
      let content = '';
      while (at < visible.length && content.length < nw.length) content += visible[at++].glyph.text;
      const first = visible[start]?.glyph;
      if (content !== nw || !first || first.x0 < item.x - 0.05 || first.x0 > item.x + item.width + 0.05) return;
      if (!/^\s/u.test(item.text) && Math.abs(first.x0 - item.x) > 0.05 + 1e-7) return;
      itemStarts.set(index, start);
    }
    if (at !== visible.length) return;
    for (const { item, index } of groupItems) {
      if (!item.text.includes(' ')) continue;
      const base = itemStarts.get(index)!;
      const ranges: { start: number; end: number; x0: number; x1: number }[] = [];
      let nonwhiteCount = 0;
      for (let pos = 0; pos < item.text.length; ) {
        if (item.text[pos] === ' ') {
          const spStart = pos;
          while (pos < item.text.length && item.text[pos] === ' ') pos++;
          const left = visible[base + nonwhiteCount - 1];
          const right = visible[base + nonwhiteCount];
          if (left && right && right.rowIndex === left.rowIndex + 1) {
            const gap = right.glyph.x0 - left.glyph.x1;
            const hasNonAscii = /\P{ASCII}/u.test(left.glyph.text) || /\P{ASCII}/u.test(right.glyph.text);
            if (gap >= -0.05 && gap < em * (hasNonAscii ? cjkTol : 0.15)) {
              ranges.push({ start: spStart, end: pos, x0: left.glyph.x1, x1: right.glyph.x0 });
            }
          }
        } else {
          const cp = item.text.codePointAt(pos)!;
          const step = cp > 0xffff ? 2 : 1;
          if (item.text.slice(pos, pos + step).trim()) nonwhiteCount++;
          pos += step;
        }
      }
      if (ranges.length) result.set(index, ranges);
    }
  };
  checkGroup(
    items.filter((e) => !scripts.has(e.index) && e.item.text.trim()),
    g.y,
    g.height,
    0.22,
  );
  const scriptByY = new Map<number, IndexedItem[]>();
  for (const e of items) {
    if (!scripts.has(e.index) || !e.item.text.trim()) continue;
    const key = Math.round(e.item.y * 20) / 20;
    const list = scriptByY.get(key) ?? [];
    list.push(e);
    scriptByY.set(key, list);
  }
  for (const groupItems of scriptByY.values()) {
    const em = groupItems[0].item.height;
    checkGroup(groupItems, groupItems[0].item.y, em, 0.25);
  }
  return result;
}
function partsForLine(
  items: IndexedItem[],
  bands: Band[],
  page: number,
  line: number,
  issues: string[],
  g: Geometry,
  sourceSpaces: ReadonlyMap<number, SpaceProof>,
  sourceGlyphs?: () => PositionedGlyph[] | null,
  scripts: ReadonlyMap<number, 'sup' | 'sub'> = new Map(),
): Part[] {
  const ranges = new Map<number, [number, number][]>();
  const continuous: UnderlineBand[] = [];
  let bound: UnderlineRow | null | undefined;
  const sourceRow = () => {
    if (bound === undefined) bound = bindUnderlineRow(items, g, sourceGlyphs?.() ?? null);
    return bound;
  };
  for (const band of bands) {
    if (
      (band.x0 < g.x0 - g.height * 0.35 || band.x1 > g.x1 + g.height * 0.35) &&
      !sourceUnderlineExtent(band, sourceRow())
    ) {
      issues.push(`行${line}: 下線候補が文字範囲外へ延長`);
      continue;
    }
    let matched = false,
      uncertain = false;
    const bandRanges = new Map<number, [number, number]>();
    for (const { item, index } of items) {
      if (!item.text.trim() || !item.width) continue;
      let range = coveredRange(item, band);
      if (
        range === null &&
        items.every(
          ({ item: i }) =>
            i.dir === 'ltr' &&
            i.transform.length === 6 &&
            i.transform[0] > 0 &&
            i.transform[1] === 0 &&
            i.transform[2] === 0,
        )
      )
        range = sourceUnderlineRange(index, band, sourceRow());
      if (range === undefined) continue;
      if (range === null) {
        uncertain = true;
        continue;
      }
      matched = true;
      bandRanges.set(index, range);
      const rs = ranges.get(index) ?? [];
      rs.push(range);
      ranges.set(index, rs);
    }
    if (!matched || uncertain) issues.push(`行${line}: 下線の文字境界に未解決箇所`);
    else continuous.push({ band, ranges: bandRanges });
  }
  const suppressed = suppressSyntheticSpaces(items, g, scripts, sourceGlyphs);
  const result: Part[] = [];
  let previous: RawItem | undefined;
  for (const [position, { item, index }] of items.entries()) {
    if (
      previous &&
      item.x - (previous.x + previous.width) >= g.height * 0.3 &&
      !/\s$/u.test(previous.text) &&
      !/^\s/u.test(item.text)
    ) {
      const x0 = previous.x + previous.width,
        x1 = item.x,
        space = spaceText(x1 - x0, g.height);
      if (space === null) issues.push(`行${line}: 文字間の空白量が未解決`);
      else result.push({ text: space, underline: false, page, line, origin: 'geometry', x0, x1 });
    }
    previous = item;
    if (/^ +$/u.test(item.text)) {
      const prev = items[position - 1],
        next = items[position + 1];
      if (
        prev?.item.text.trim() &&
        next?.item.text.trim() &&
        next.item.x - (prev.item.x + prev.item.width) < g.height * 0.15 &&
        sourceGlyphs
      ) {
        const glyphs = sourceGlyphs();
        if (glyphs?.length) {
          const leftEnd = prev.item.x + prev.item.width,
            rightStart = next.item.x;
          const hasSpaceGlyph = glyphs.some(
            (gl) =>
              Math.abs(gl.y - g.y) <= 0.05 + 1e-7 &&
              !gl.text.trim() &&
              gl.x0 >= Math.min(leftEnd, rightStart) - 0.5 &&
              gl.x1 <= Math.max(leftEnd, rightStart) + 0.5,
          );
          if (!hasSpaceGlyph) {
            result.push({
              text: '',
              underline: false,
              page,
              line,
              origin: 'geometry',
              x0: item.x,
              x1: item.x + item.width,
              item: index,
              start: 0,
              end: item.text.length,
            });
            continue;
          }
        }
      }
      const conflict = spaceWidthConflict(prev?.item, item, next?.item);
      const space = conflict === null ? spaceText(item.width, g.height) : null;
      if (space === null) {
        const gap = conflict ?? isolatedSpaceGap(prev?.item, item, next?.item);
        const proof =
          gap !== null && prev.index === index - 1 && next.index === index + 1 ? sourceSpaces.get(index) : undefined;
        if (proof && gap !== null) {
          if ('gap' in proof) {
            const text =
              proof.gap === 0
                ? ''
                : conflict !== null && Math.abs(g.height - item.height) <= 0.05 + 1e-7
                  ? spaceText(proof.gap, g.height)
                  : null;
            if (text !== null) {
              result.push({
                text,
                underline: false,
                page,
                line,
                origin: 'geometry',
                x0: item.x,
                x1: item.x + gap,
                item: index,
                start: 0,
                end: item.text.length,
              });
              continue;
            }
          } else {
            const { text, operator, glyphStart, glyphEnd } = proof;
            result.push({
              text,
              underline: false,
              page,
              line,
              origin: 'glyph',
              item: index,
              operator,
              glyphStart,
              glyphEnd,
              x0: item.x,
              x1: item.x + gap,
            });
            continue;
          }
        }
        issues.push(`行${line}: 抽出空白の幅が未解決`);
        if (conflict !== null) {
          result.push({
            text: item.text,
            underline: false,
            page,
            line,
            origin: 'extracted',
            item: index,
            start: 0,
            end: item.text.length,
          });
          continue;
        }
      } else {
        result.push({
          text: space,
          underline: false,
          page,
          line,
          origin: 'geometry',
          x0: item.x,
          x1: item.x + item.width,
          item: index,
          start: 0,
          end: item.text.length,
        });
        continue;
      }
    }
    const rs = (ranges.get(index) ?? []).sort((a, b) => a[0] - b[0]);
    const merged: [number, number][] = [];
    for (const r of rs) {
      const last = merged.at(-1);
      if (last && last[1] >= r[0]) last[1] = Math.max(last[1], r[1]);
      else merged.push([...r]);
    }
    const script = scripts.get(index);
    const skips = suppressed.get(index);
    let cursor = 0;
    const add = (start: number, end: number, underline: boolean) => {
      if (end <= start) return;
      if (!skips?.length) {
        result.push({
          text: item.text.slice(start, end),
          underline,
          ...(script ? { script } : {}),
          page,
          line,
          origin: 'extracted',
          item: index,
          start,
          end,
        });
        return;
      }
      let pos = start;
      for (const sk of skips) {
        if (sk.end <= pos || sk.start >= end) continue;
        const a = Math.max(pos, sk.start),
          b = Math.min(end, sk.end);
        if (a > pos)
          result.push({
            text: item.text.slice(pos, a),
            underline,
            ...(script ? { script } : {}),
            page,
            line,
            origin: 'extracted',
            item: index,
            start: pos,
            end: a,
          });
        result.push({
          text: '',
          underline,
          page,
          line,
          origin: 'geometry',
          x0: sk.x0,
          x1: sk.x1,
          item: index,
          start: a,
          end: b,
        });
        pos = b;
      }
      if (pos < end)
        result.push({
          text: item.text.slice(pos, end),
          underline,
          ...(script ? { script } : {}),
          page,
          line,
          origin: 'extracted',
          item: index,
          start: pos,
          end,
        });
    };
    for (const [a, b] of merged) {
      add(cursor, a, false);
      add(a, b, true);
      cursor = b;
    }
    add(cursor, item.text.length, false);
  }
  markContinuousSpaces(result, items, g, continuous);
  return result;
}
function marginNumbers(
  raw: RawItem[],
  width: number,
  height: number,
  layouts: MarginNumberLayout[],
  hasImages = false,
): number[] {
  const visible = raw.map((item, index) => ({ item, index })).filter(({ item }) => item.text.trim());
  const em = median(
    visible.filter(({ item }) => !/^[0-9０-９]+$/u.test(item.text.trim())).map(({ item }) => item.height),
  );
  if (!(em > 0)) return [];
  const near = (a: number, b: number, tol: number) => Math.abs(a - b) <= tol;
  const matchesEstablishedLayout = (i: RawItem) =>
    layouts.some(
      (v) =>
        near(v.width, width, 1) &&
        near(v.height, height, 1) &&
        v.font === i.fontName &&
        near(v.size, i.height, i.height * 0.1) &&
        near(v.right, i.x + i.width, i.height * 0.1),
    );
  const candidates = visible.filter(
    ({ item: i }) =>
      i.fontName &&
      i.dir === 'ltr' &&
      i.height > 0 &&
      (i.height <= em * 0.8 || (i.height <= em * 0.85 && matchesEstablishedLayout(i))) &&
      i.width > 0 &&
      Number.isFinite(i.x + i.y + i.width + i.height) &&
      i.x >= 0 &&
      i.x + i.width <= width * 0.2 &&
      i.y >= 0 &&
      i.y < height &&
      Math.abs(i.transform[1] ?? 0) <= i.height * 0.05 &&
      Math.abs(i.transform[2] ?? 0) <= i.height * 0.05 &&
      /^[1-9][0-9]*$/u.test(i.text) &&
      Number(i.text) % 5 === 0,
  );
  for (const { item: first } of candidates) {
    if (first.text !== '5') continue;
    const right = first.x + first.width,
      tol = first.height * 0.1;
    const group = candidates
      .filter(
        ({ item: i }) =>
          i.fontName === first.fontName && near(i.height, first.height, tol) && near(i.x + i.width, right, tol),
      )
      .sort((a, b) => a.item.y - b.item.y);
    if (!group.every(({ item: i }, j) => Number(i.text) === 5 * (j + 1))) continue;
    const indices = new Set(group.map(({ index }) => index));
    const body = visible.filter(({ index }) => !indices.has(index));
    if (!body.length || body.some(({ item: i }) => i.x < right + em * 0.8)) continue;
    const pitch = group.length > 1 ? (group.at(-1)!.item.y - first.y) / (group.length - 1) : 0;
    const rows: number[] = [];
    for (const y of body.map(({ item }) => item.y).sort((a, b) => a - b))
      if (!rows.length || !near(y, rows.at(-1)!, em * 0.18)) rows.push(y);
    const rowGrid =
      group.length >= 2 &&
      group.every(
        ({ item: i }, j) => rows[5 * (j + 1) - 1] !== undefined && near(i.y, rows[5 * (j + 1) - 1], em * 0.18),
      );
    const regular =
      group.length >= 2 &&
      pitch >= em * 5 &&
      pitch <= em * 15 &&
      group.every(({ item: i }, j) => near(i.y, first.y + pitch * j, em * 0.25));
    const imageMonotonic =
      hasImages && group.length >= 2 && group.every((e, j) => j === 0 || e.item.y >= group[j - 1].item.y + em * 3);
    // Sparse or truncated pages require an already proved layout. A variable
    // paragraph pitch is permitted only when the numbered physical rows agree,
    // or on image-bearing pages matching an established layout with monotonic spacing.
    const matches = layouts.some(
      (v) =>
        near(v.width, width, 1) &&
        near(v.height, height, 1) &&
        v.font === first.fontName &&
        near(v.right, right, tol) &&
        near(v.size, first.height, tol) &&
        (group.length === 1
          ? near(v.firstY, first.y, em * 0.25)
          : rowGrid || (regular && near(v.pitch, pitch, em * 0.25)) || imageMonotonic),
    );
    const established =
      group.length >= 3 &&
      (rowGrid ||
        (regular && rows.length >= 5) ||
        (hasImages && group.every((e, j) => j === 0 || e.item.y >= group[j - 1].item.y + em * 4)));
    if (!established && !matches) continue;
    if (established && regular && !matches)
      layouts.push({ width, height, right, size: first.height, font: first.fontName!, firstY: first.y, pitch });
    return [...indices].sort((a, b) => a - b);
  }
  return [];
}
export { marginNumbers };
const trailYakumono = (c: string) => (/[、。，．）」』〕】〉》］｝’”]/u.test(c) ? 0.5 : /[・：；]/u.test(c) ? 0.25 : 0);
const leadYakumono = (c: string) => (/[（「『〔【〈《［｛‘“]/u.test(c) ? 0.5 : /[・：；]/u.test(c) ? 0.25 : 0);
function isYakumonoKerning(prev: RawItem, next: RawItem, em: number): boolean {
  if (!(em > 0) || !(next.x > prev.x)) return false;
  const pChars = Array.from(prev.text.trimEnd()),
    nChars = Array.from(next.text.trimStart());
  if (!pChars.length || !nChars.length) return false;
  if (pChars.length === 1 && prev.width < em * 0.85) return false;
  if (nChars.length === 1 && next.width < em * 0.85) return false;
  const margin = trailYakumono(pChars.at(-1)!) + leadYakumono(nChars[0]!);
  if (margin <= 0) return false;
  return prev.x + prev.width - next.x <= (margin + 0.05) * em;
}
export function makePage(
  number: number,
  width: number,
  height: number,
  raw: RawItem[],
  raster: Raster,
  paths: Band[],
  sourceSpaces: ReadonlyMap<number, SpaceProof> = new Map(),
  numberLayouts: MarginNumberLayout[] = [],
  sourceGlyphs?: () => PositionedGlyph[] | null,
  hasImages = false,
): Page {
  const issues: string[] = [];
  if (!raw.some((i) => i.text.trim())) issues.push('抽出テキストなし: 画像PDF/OCR対象外の可能性');
  if (raster.scale < 3) issues.push('描画解像度が3画素/pt未満: 下線精度未確認');
  const groups: { items: IndexedItem[]; y: number; height: number }[] = [];
  const excluded = marginNumbers(raw, width, height, numberLayouts, hasImages),
    marginIndices = new Set(excluded);
  const ordered = raw
    .map((item, index) => ({ item, index }))
    .filter(({ item, index }) => item.text.length > 0 && !marginIndices.has(index))
    .sort((a, b) => a.item.y - b.item.y || a.item.x - b.item.x || a.index - b.index);
  for (const entry of ordered) {
    const { item } = entry;
    if (item.text.includes('\ufffd')) issues.push(`抽出項目${entry.index}: Unicode置換文字`);
    if (
      item.dir !== 'ltr' ||
      !Number.isFinite(item.x + item.y + item.width + item.height) ||
      item.height <= 0 ||
      item.width < 0 ||
      Math.abs(item.transform[1] ?? 0) > item.height * 0.15 ||
      Math.abs(item.transform[2] ?? 0) > item.height * 0.15
    ) {
      issues.push(`抽出項目${entry.index}: 非横書き又は不正な座標`);
    }
    const g = groups.find((g) => Math.abs(g.y - item.y) <= Math.max(g.height, item.height) * 0.18);
    if (g) {
      g.items.push(entry);
      g.y = median(g.items.map((e) => e.item.y));
      g.height = median(g.items.map((e) => e.item.height).filter((v) => v > 0));
    } else groups.push({ items: [entry], y: item.y, height: item.height });
  }
  // Attach standalone superscript/subscript groups to their host line without absorbing ruby.
  const mergedAway = new Set<(typeof groups)[number]>();
  const scriptMap = new Map<number, 'sup' | 'sub'>();
  for (const s of groups) {
    const sVisible = s.items.filter((e) => e.item.text.trim() && e.item.width > 0 && e.item.height > 0);
    if (!sVisible.length) continue;
    const sText = s.items
      .map((e) => e.item.text)
      .join('')
      .trim();
    if (/^[-－−]\s*[0-9０-９]+\s*[-－−]$/u.test(sText) && s.y >= height * 0.9) continue;
    const sX0 = Math.min(...sVisible.map((e) => e.item.x)),
      sX1 = Math.max(...sVisible.map((e) => e.item.x + e.item.width));
    let bestHost: (typeof groups)[number] | undefined,
      bestKind: 'sup' | 'sub' | undefined,
      bestDist = Number.POSITIVE_INFINITY;
    for (const host of groups) {
      if (host === s || mergedAway.has(host) || !(host.height > 0)) continue;
      if (!sVisible.every((e) => e.item.height <= host.height * 0.72)) continue;
      const hostMain = host.items.filter(
        (e) => e.item.text.trim() && e.item.width > 0 && e.item.height >= host.height * 0.85,
      );
      if (!hostMain.length) continue;
      const dy = host.y - s.y;
      const kind: 'sup' | 'sub' | null =
        dy >= host.height * 0.12 && dy <= host.height * 0.65
          ? 'sup'
          : dy <= -host.height * 0.08 && dy >= -host.height * 0.45
            ? 'sub'
            : null;
      if (!kind) continue;
      const hX0 = Math.min(...hostMain.map((e) => e.item.x)),
        hX1 = Math.max(...hostMain.map((e) => e.item.x + e.item.width));
      if (sX1 < hX0 - host.height * 0.6 || sX0 > hX1 + host.height * 1.5) continue;
      const overlapsRuby = sVisible.some((e) =>
        hostMain.some((m) => {
          const ov = Math.min(e.item.x + e.item.width, m.item.x + m.item.width) - Math.max(e.item.x, m.item.x);
          return ov > Math.max(e.item.width * 0.5, host.height * 0.35);
        }),
      );
      if (overlapsRuby) continue;
      const dist = Math.abs(dy);
      if (dist < bestDist) {
        bestDist = dist;
        bestHost = host;
        bestKind = kind;
      }
    }
    if (bestHost && bestKind) {
      for (const e of s.items) {
        bestHost.items.push(e);
        if (e.item.text.trim()) scriptMap.set(e.index, bestKind);
      }
      mergedAway.add(s);
    }
  }
  const activeGroups = groups.filter((gr) => !mergedAway.has(gr));
  const separatedRows: number[] = [];
  const lines: Line[] = activeGroups
    .sort((a, b) => a.y - b.y)
    .map((group, i) => {
      const items = group.items.sort((a, b) => a.item.x - b.item.x || a.index - b.index);
      const maxH = Math.max(...items.map((e) => e.item.height).filter((v) => v > 0), group.height);
      const mainEntries = items.filter((e) => e.item.text.trim() && e.item.height >= maxH * 0.8);
      const mainH = mainEntries.length ? median(mainEntries.map((e) => e.item.height)) : group.height;
      const mainY = mainEntries.length ? median(mainEntries.map((e) => e.item.y)) : group.y;
      for (const e of items) {
        if (scriptMap.has(e.index) || !e.item.text.trim() || !(e.item.height > 0) || e.item.height > mainH * 0.72)
          continue;
        const dy = mainY - e.item.y;
        if (dy >= mainH * 0.12 && dy <= mainH * 0.65) scriptMap.set(e.index, 'sup');
        else if (dy <= -mainH * 0.08 && dy >= -mainH * 0.45) scriptMap.set(e.index, 'sub');
      }
      const text = items.map((e) => e.item.text).join('');
      const g = {
        x0: Math.min(...items.map((e) => e.item.x)),
        x1: Math.max(...items.map((e) => e.item.x + e.item.width)),
        y: mainY,
        height: mainH,
      };
      const digits = text.trim().match(/^[-－−]\s*([0-9０-９]+)\s*[-－−]$/u)?.[1];
      const footer = digits !== undefined && Number(digits.normalize('NFKC')) === number && g.y >= height * 0.9;
      const heading = /^(主文|理由|事実|事実及び理由|事実および理由|判決要旨|決定要旨)$/u.test(
        text.replace(/\s/gu, ''),
      );
      const kind = footer ? 'footer' : heading ? 'heading' : 'body';
      const visibleEntries = items.filter((e) => e.item.text.trim() && e.item.width > 0);
      const visible = visibleEntries.map((e) => e.item);
      if (
        visibleEntries.some((entry, j) => {
          if (j === 0) return false;
          const prev = visibleEntries[j - 1];
          const ov = prev.item.x + prev.item.width - entry.item.x;
          if (ov <= g.height * 0.25) return false;
          if (isYakumonoKerning(prev.item, entry.item, g.height)) return false;
          if (
            (scriptMap.has(prev.index) || scriptMap.has(entry.index)) &&
            ov <= Math.max(Math.min(prev.item.width, entry.item.width) * 0.5, g.height * 0.35)
          )
            return false;
          return true;
        })
      )
        issues.push(`行${i + 1}: 文字項目の重複・読み順未解決`);
      if (kind === 'body' && hasColumnGap(visible, g.height)) separatedRows.push(i);
      const bands = footer ? [] : confirmedBands(raster, g, paths, i + 1, issues);
      const parts = partsForLine(
        items,
        bands,
        number,
        i + 1,
        issues,
        g,
        sourceSpaces,
        kind === 'body' ? sourceGlyphs : undefined,
        scriptMap,
      );
      let trailingSourceSpace: true | undefined;
      if (kind === 'body' && sourceGlyphs && !/\s$/u.test(text) && /[A-Za-z0-9,;:]$/u.test(text.trimEnd())) {
        const glyphs = sourceGlyphs();
        if (glyphs?.length) {
          const row = glyphs.filter((gl) => Math.abs(gl.y - g.y) <= 0.05 + 1e-7).sort((a, b) => a.x0 - b.x0);
          let lastNwIdx = -1;
          for (let k = row.length - 1; k >= 0; k--) {
            if (row[k].text.trim()) {
              lastNwIdx = k;
              break;
            }
          }
          if (
            lastNwIdx >= 0 &&
            lastNwIdx + 1 < row.length &&
            row[lastNwIdx + 1].text === ' ' &&
            row[lastNwIdx + 1].x0 >= row[lastNwIdx].x1 - 0.1 &&
            row[lastNwIdx + 1].x0 <= row[lastNwIdx].x1 + g.height * 0.25 &&
            (Math.abs(row[lastNwIdx].x1 - g.x1) <= g.height * 0.25 ||
              Math.abs(row[lastNwIdx + 1].x1 - g.x1) <= g.height * 0.6)
          )
            trailingSourceSpace = true;
        }
      }
      return { ...g, kind, parts, bands, ...(trailingSourceSpace ? { trailingSourceSpace } : {}) };
    });
  const naming = namingStart(lines);
  if (separatedRows.filter((i) => naming < 0 || i < naming).length >= 2)
    issues.push('複数段・表の可能性: 読み順未解決');
  return {
    number,
    width,
    height,
    raw,
    paths,
    lines,
    issues,
    ...(excluded.length ? { marginLineNumbers: excluded } : {}),
  };
}
export interface InlineImageCandidate {
  band: Band;
  lineIndex: number;
}
export interface InlineImageAttachment extends InlineImageCandidate {
  image: PageImage;
}
export function mergeImageBands(bands: readonly Band[], gap = 1.5): Band[] {
  const merged = bands
    .filter((b) => Number.isFinite(b.x0 + b.x1 + b.y0 + b.y1) && b.x1 > b.x0 && b.y1 > b.y0)
    .map((b) => ({ ...b }));
  let changed = true;
  while (changed) {
    changed = false;
    for (let i = 0; i < merged.length; i++) {
      for (let j = i + 1; j < merged.length; j++) {
        const a = merged[i],
          b = merged[j];
        if (a.x0 <= b.x1 + gap && b.x0 <= a.x1 + gap && a.y0 <= b.y1 + gap && b.y0 <= a.y1 + gap) {
          merged[i] = {
            x0: Math.min(a.x0, b.x0),
            x1: Math.max(a.x1, b.x1),
            y0: Math.min(a.y0, b.y0),
            y1: Math.max(a.y1, b.y1),
          };
          merged.splice(j, 1);
          changed = true;
          break;
        }
      }
      if (changed) break;
    }
  }
  return merged.sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0);
}
export function classifyInlineImages(
  bands: readonly Band[],
  lines: readonly Line[],
  raw: readonly RawItem[],
): InlineImageCandidate[] | null {
  const merged = mergeImageBands(bands);
  if (!merged.length) return null;
  const visible = raw.filter(
    (item) =>
      item.text.trim() &&
      item.width > 0 &&
      item.height > 0 &&
      Number.isFinite(item.x + item.y + item.width + item.height),
  );
  const result: InlineImageCandidate[] = [];
  for (const band of merged) {
    const nonBody = lines.some(
      (l) =>
        l.kind !== 'body' &&
        l.height > 0 &&
        lineText(l).trim() &&
        band.y1 >= l.y - l.height * 1.05 &&
        band.y0 <= l.y + l.height * 0.35,
    );
    if (nonBody) return null;
    const matches: number[] = [];
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      if (l.kind !== 'body' || !(l.height > 0) || !lineText(l).trim()) continue;
      if (band.y1 >= l.y - l.height * 1.05 && band.y0 <= l.y + l.height * 0.35) matches.push(i);
    }
    if (matches.length !== 1) return null;
    const lineIndex = matches[0],
      line = lines[lineIndex],
      em = line.height;
    const maxW = band.y1 - band.y0 <= em * 1.3 ? em * 8.0 : em * 3.0;
    if (
      band.x1 - band.x0 > maxW ||
      band.y1 - band.y0 > em * 1.5 ||
      band.y0 < line.y - em * 1.35 ||
      band.y1 > line.y + em * 0.5 ||
      band.x1 < line.x0 - em * 3 ||
      band.x0 > line.x1 + em * 3
    )
      return null;
    let clamped = band;
    const overlapping = visible.filter(
      (item) =>
        clamped.y0 < item.y + item.height * 0.3 &&
        clamped.y1 > item.y - item.height * 1.05 &&
        Math.min(clamped.x1, item.x + item.width) - Math.max(clamped.x0, item.x) > em * 0.15,
    );
    if (overlapping.length === 1) {
      const ov = overlapping[0];
      if (
        clamped.y1 - clamped.y0 <= em * 1.3 &&
        ov.x >= clamped.x0 + em * 0.8 &&
        ov.x + ov.width >= clamped.x1 - em * 0.5
      )
        clamped = { ...clamped, x1: ov.x };
      else return null;
    } else if (overlapping.length > 1) return null;
    result.push({ band: clamped, lineIndex });
  }
  return result.sort((a, b) => a.lineIndex - b.lineIndex || a.band.x0 - b.band.x0);
}
export function attachInlineImages(
  lines: Line[],
  attachments: readonly InlineImageAttachment[],
  raw: readonly RawItem[] = [],
): void {
  const byLine = new Map<number, InlineImageAttachment[]>();
  for (const att of attachments) {
    const list = byLine.get(att.lineIndex) ?? [];
    list.push(att);
    byLine.set(att.lineIndex, list);
  }
  const span = (part: Part): [number, number] | null => {
    if ('x0' in part && 'x1' in part) return [part.x0, part.x1];
    if (part.origin === 'extracted') {
      const item = raw[part.item];
      if (item && item.text.length > 0)
        return [
          item.x + item.width * (part.start / item.text.length),
          item.x + item.width * (part.end / item.text.length),
        ];
    }
    return null;
  };
  for (const [lineIndex, list] of byLine) {
    const line = lines[lineIndex];
    if (!line) continue;
    const em = line.height,
      page = line.parts.find((p) => p.page > 0)?.page ?? 1,
      row = lineIndex + 1;
    for (const { band, image } of list.sort((a, b) => a.band.x0 - b.band.x0)) {
      const part: Part = {
        text: '［画像］',
        underline: false,
        page,
        line: row,
        origin: 'inline-image',
        x0: band.x0,
        x1: band.x1,
        image,
      };
      if (band.x1 <= line.x0 + em * 0.15) line.parts.unshift(part);
      else if (band.x0 >= line.x1 - em * 0.15) line.parts.push(part);
      else {
        const spaceIdx = line.parts.findIndex(
          (p) =>
            (p.origin === 'geometry' || p.origin === 'glyph' || p.origin === 'source-glyph') &&
            !p.text.trim() &&
            band.x0 < p.x1 + em * 0.15 &&
            band.x1 > p.x0 - em * 0.15,
        );
        if (spaceIdx >= 0) {
          const gapPart = line.parts[spaceIdx] as Extract<Part, { x0: number; x1: number }>;
          const replacement: Part[] = [];
          const leftW = band.x0 - gapPart.x0,
            rightW = gapPart.x1 - band.x1;
          const ls = leftW >= em * 0.3 ? spaceText(leftW, em) : null;
          if (ls)
            replacement.push({
              text: ls,
              underline: false,
              page,
              line: row,
              origin: 'geometry',
              x0: gapPart.x0,
              x1: band.x0,
            });
          replacement.push(part);
          const rs = rightW >= em * 0.3 ? spaceText(rightW, em) : null;
          if (rs)
            replacement.push({
              text: rs,
              underline: false,
              page,
              line: row,
              origin: 'geometry',
              x0: band.x1,
              x1: gapPart.x1,
            });
          line.parts.splice(spaceIdx, 1, ...replacement);
        } else {
          const insertAt = line.parts.findIndex((p) => {
            const s = span(p);
            return s !== null && s[0] >= band.x0 - em * 0.15;
          });
          if (insertAt >= 0) line.parts.splice(insertAt, 0, part);
          else line.parts.push(part);
        }
      }
      line.x0 = Math.min(line.x0, band.x0);
      line.x1 = Math.max(line.x1, band.x1);
    }
  }
}
export interface BlockImagePlacement {
  band: Band;
  afterLine: number;
}
export function isMonochromeWhiteBg(data: Uint8ClampedArray, width: number, height: number): boolean {
  if (!(width > 0) || !(height > 0) || data.length < width * height * 4) return false;
  const total = width * height;
  let opaque = 0,
    white = 0,
    ink = 0,
    chromatic = 0,
    borderTotal = 0,
    borderWhite = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const r = data[i],
        g = data[i + 1],
        b = data[i + 2],
        a = data[i + 3];
      if (a >= 240) opaque++;
      const isWhite = a >= 240 && r >= 230 && g >= 230 && b >= 230;
      if (isWhite) white++;
      if (a >= 240 && (r + g + b) / 3 <= 185) ink++;
      if (a >= 240 && Math.max(r, g, b) - Math.min(r, g, b) > 28) chromatic++;
      if (x === 0 || y === 0 || x === width - 1 || y === height - 1) {
        borderTotal++;
        if (isWhite) borderWhite++;
      }
    }
  }
  return (
    opaque >= total * 0.9 &&
    chromatic <= total * 0.003 &&
    white >= total * 0.3 &&
    ink >= 1 &&
    borderWhite >= borderTotal * 0.75
  );
}
export function mergeVerticalImageBands(bands: readonly Band[], gap = 12): Band[] {
  const merged = bands
    .filter((b) => Number.isFinite(b.x0 + b.x1 + b.y0 + b.y1) && b.x1 > b.x0 && b.y1 > b.y0)
    .map((b) => ({ ...b }));
  let changed = true;
  while (changed) {
    changed = false;
    for (let i = 0; i < merged.length; i++) {
      for (let j = i + 1; j < merged.length; j++) {
        const a = merged[i],
          b = merged[j];
        if (a.y0 <= b.y1 + gap && b.y0 <= a.y1 + gap) {
          merged[i] = {
            x0: Math.min(a.x0, b.x0),
            x1: Math.max(a.x1, b.x1),
            y0: Math.min(a.y0, b.y0),
            y1: Math.max(a.y1, b.y1),
          };
          merged.splice(j, 1);
          changed = true;
          break;
        }
      }
      if (changed) break;
    }
  }
  return merged.sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0);
}
export function classifyBlockImages(
  bands: readonly Band[] | null,
  lines: readonly Line[],
  pageWidth: number,
  pageHeight: number,
): BlockImagePlacement[] | null {
  if (!bands || !bands.length) return null;
  const visible = lines
    .map((line, i) => ({ line, number: i + 1 }))
    .filter(({ line }) => line.kind !== 'footer' && line.height > 0 && lineText(line).trim());
  if (!visible.length) return null;
  const merged = mergeVerticalImageBands(bands);
  if (!merged.length) return null;
  const result: BlockImagePlacement[] = [];
  for (const band of merged) {
    if (band.x1 - band.x0 >= pageWidth * 0.9 && band.y1 - band.y0 >= pageHeight * 0.85) return null;
    const overlapping = visible.filter(
      ({ line: l }) => band.y1 >= l.y - l.height * 1.05 && band.y0 <= l.y + l.height * 0.35,
    );
    if (overlapping.length >= 4) return null;
    let afterLine = 0;
    for (const { line: l, number } of visible) if (l.y - l.height * 0.35 < band.y0) afterLine = number;
    result.push({ band, afterLine });
  }
  return result.sort((a, b) => a.afterLine - b.afterLine || a.band.y0 - b.band.y0);
}
