import {
  type Line,
  type Page,
  median,
  type BodyRegion,
  lineText,
  unsupportedPage,
  hasSeparatedColumns,
  adjacentBody,
  endsSentence,
  spaceText,
  type Part,
  uniformFullwidth,
} from '../pdf/core-types.js';
import {
  type PhysicalRow,
  documentOrigin,
  frontMatterRows,
  judicialRole,
  alignedPartyRows,
  beginsNaming,
  ordinaryPage,
  standaloneAppendixLabel,
} from './layout-regions.js';

const omissionNotice = (line: Line) =>
  /^[（(]?(?:別紙|目録|添付資料)(?:[0-9０-９一二三四五六七八九十百〇の、，・及び〜～\-]|別紙|一覧|目録|資料|図面|添付資料)*(?:は)?省略[）)]?$/u.test(
    lineText(line).replace(/\s/gu, ''),
  );
export const judicialRoleLabel = (line: Line | undefined) =>
  !!line && /^(?:裁判長裁判官|裁判官)$/u.test(lineText(line).replace(/\s/gu, ''));
export const nameOnly = (line: Line) =>
  /^[\p{Script=Han}々\p{Script=Hiragana}\p{Script=Katakana}ー]{1,12}$/u.test(lineText(line).replace(/\s/gu, ''));
export function appendixRows(pages: Page[]): Set<Line> {
  const result = new Set<Line>();
  let previous: PhysicalRow | undefined,
    signature = false;
  for (const page of pages)
    for (const line of page.lines) {
      if (line.kind === 'footer' || !lineText(line).trim()) continue;
      const standaloneAppendix =
        standaloneAppendixLabel(line) &&
        previous &&
        page.number === previous.page.number + 1 &&
        (/^(?:裁判長裁判官|裁判官)[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}々ー]{2,12}$/u.test(
          lineText(previous.line).replace(/\s/gu, ''),
        ) ||
          (signature && nameOnly(previous.line))) &&
        page.lines.slice(0, page.lines.indexOf(line)).every((l) => l.kind === 'footer' || !lineText(l).trim()) &&
        page.lines.slice(page.lines.indexOf(line) + 1).some((l) => l.kind === 'body' && lineText(l).trim());
      if (
        signature &&
        previous &&
        ((omissionNotice(line) &&
          (page.number === previous.page.number + 1 || (page === previous.page && line.y > previous.line.y))) ||
          (standaloneAppendix && page.number === previous.page.number + 1))
      )
        result.add(line);
      signature =
        judicialRole(line) ||
        (signature &&
          !!previous &&
          nameOnly(line) &&
          line.kind === 'body' &&
          (page === previous.page || page.number === previous.page.number + 1));
      previous = { page, line };
    }
  return result;
}
/** Original glyph sequence is the independent whitespace proof. Match every
 * nonwhite UTF-16 source span; never reconstruct a name from a lexical list. */
export type NamingEvidence = { parts: Part[]; trailing: Part | null };
function sourceRowProof(line: Line) {
  const glyphs = line.sourceGlyphs;
  if (!glyphs?.length || line.parts.some((p) => p.underline)) return null;
  const chars: { char: string; part: Part & { origin: 'extracted' } }[] = [];
  for (const part of line.parts) {
    if (part.origin !== 'extracted') {
      if (part.text.trim()) return null;
      continue;
    }
    let start = part.start;
    for (const char of part.text) {
      const end = start + char.length;
      if (char.trim()) chars.push({ char, part: { ...part, text: char, start, end } });
      start = end;
    }
  }
  const nonwhite = glyphs.filter((g) => g.text.trim());
  if (
    nonwhite.map((g) => g.text).join('') !== chars.map((c) => c.char).join('') ||
    nonwhite.length !== chars.length ||
    !chars.length
  )
    return null;
  if (
    glyphs.some(
      (g, i) =>
        !Number.isFinite(g.x0 + g.x1 + g.y) ||
        Math.abs(g.y - line.y) > 0.05 ||
        g.x1 <= g.x0 ||
        (i > 0 &&
          glyphs[i - 1].x1 > g.x0 + 0.05 &&
          !((!g.text.trim() || !glyphs[i - 1].text.trim()) && glyphs[i - 1].x1 - g.x0 <= 0.5)),
    )
  )
    return null;
  if (Math.abs(nonwhite[0].x0 - line.x0) > 0.05) return null;
  const addresses = new Set<string>();
  for (const g of glyphs) {
    if (!Number.isSafeInteger(g.operator) || g.operator < 0 || !Number.isSafeInteger(g.index) || g.index < 0)
      return null;
    const address = `${g.operator}:${g.index}`;
    if (addresses.has(address)) return null;
    addresses.add(address);
  }
  return { glyphs, chars, nonwhite };
}
export function analyzeNamingLine(line: Line): NamingEvidence | null {
  const proof = sourceRowProof(line);
  if (!proof) return null;
  const { glyphs, chars } = proof;
  const advances = glyphs
    .flatMap((g, i) =>
      g.text.trim() && glyphs[i + 1]?.text.trim() && g.x1 - g.x0 >= line.height * 0.9 ? [glyphs[i + 1].x0 - g.x0] : [],
    )
    .filter((w) => w >= line.height * 0.9 && w <= line.height * 1.25);
  const unit = median(advances) || line.height;
  // A gap that could encode a half-em space is not proved letter tracking.
  if (
    glyphs.some((g, i) => i > 0 && g.text.trim() && glyphs[i - 1].text.trim() && g.x0 - glyphs[i - 1].x1 >= unit * 0.25)
  )
    return null;
  const parts: Part[] = [],
    { page, line: lineNumber } = chars[0].part;
  let at = 0,
    trailing: Part | null = null;
  for (const [i, g] of glyphs.entries()) {
    if (g.text.trim()) {
      const part = chars[at++].part,
        previous = parts.at(-1);
      if (
        previous?.origin === 'extracted' &&
        previous.item === part.item &&
        previous.end === part.start &&
        previous.underline === part.underline
      ) {
        previous.text += part.text;
        previous.end = part.end;
      } else parts.push(part);
      continue;
    }
    if (at === 0 || !/^([ \u3000])$/u.test(g.text)) continue;
    const next = glyphs[i + 1];
    const width = next ? next.x0 - g.x0 : g.x1 - g.x0;
    const text = g.text === '　' ? g.text : (spaceText(width, unit) ?? g.text);
    const part: Part = {
      text,
      underline: false,
      page,
      line: lineNumber,
      origin: 'source-glyph',
      operator: g.operator,
      glyphStart: g.index,
      glyphEnd: g.index + 1,
      x0: g.x0,
      x1: g.x1,
    };
    if (at === chars.length) {
      if (!trailing) trailing = part;
      continue;
    }
    parts.push(part);
  }
  return { parts, trailing };
}
/** Align label-to-value blank gaps across front-matter rows sharing a uniform fullwidth grid. */
function alignedFrontMatterColumnParts(page: Page): Map<Line, Part[]> {
  const result = new Map<Line, Part[]>();
  const origin = documentOrigin([page]);
  if (!origin) return result;
  const rows = frontMatterRows(
    page,
    page.lines.findIndex((l) => l.kind === 'heading'),
    origin.x,
  );
  if (rows.length < 3) return result;
  const left = rows[0].x0,
    em = rows[0].height;
  const candidates = rows.filter(
    (l) =>
      !l.bands.length &&
      Math.abs(l.x0 - left) <= 0.05 &&
      Math.abs(l.height - em) <= em * 0.05 &&
      l.parts.length >= 3 &&
      l.parts[0].origin === 'extracted' &&
      uniformFullwidth.test(l.parts[0].text) &&
      l.parts[1].origin === 'geometry' &&
      !l.parts[1].text.trim() &&
      l.parts[1].x0 > left &&
      l.parts[1].x1 > l.parts[1].x0,
  );
  if (candidates.length < 3) return result;
  const valueX = (candidates[0].parts[1] as Extract<Part, { origin: 'geometry' }>).x1;
  if (candidates.some((l) => Math.abs((l.parts[1] as Extract<Part, { origin: 'geometry' }>).x1 - valueX) > 0.05))
    return result;
  const pitches = candidates.flatMap((l) => {
    const roleLen = Array.from(l.parts[0].text).length;
    if (roleLen < 4) return [];
    const gap = l.parts[1] as Extract<Part, { origin: 'geometry' }>;
    return [(gap.x0 - left) / roleLen];
  });
  if (pitches.length < 2) return result;
  const pitch = median(pitches);
  if (pitch < em * 0.95 || pitch > em * 1.1 || pitches.some((p) => Math.abs(p - pitch) > em * 0.03)) return result;
  const exactCols = (valueX - left) / pitch,
    cols = Math.round(exactCols);
  if (cols < 6 || Math.abs(exactCols - cols) > 0.15) return result;
  for (const l of candidates) {
    const roleLen = Array.from(l.parts[0].text).length,
      need = cols - roleLen;
    if (need < 1) continue;
    const target = '　'.repeat(need),
      gap = l.parts[1] as Extract<Part, { origin: 'geometry' }>;
    if (gap.text === target) continue;
    const nextParts = [...l.parts];
    nextParts[1] = { ...gap, text: target };
    result.set(l, nextParts);
  }
  return result;
}
/** Project complete aligned fields onto a half-em row grid. The original
 * glyph addresses/coordinates and extracted UTF-16 spans remain untouched. */
export function distributedPartyParts(page: Page): Map<Line, Part[]> {
  const result = new Map<Line, Part[]>(),
    rows = alignedPartyRows(page);
  if (!rows.length) return alignedFrontMatterColumnParts(page);
  const proofs = rows.map(({ line, roleLength }) => ({ line, roleLength, proof: sourceRowProof(line) }));
  if (proofs.some((p) => !p.proof)) return result;
  const valueXs = proofs.map(({ roleLength, proof }) => proof!.nonwhite[roleLength]?.x0);
  if (valueXs.some((x) => x === undefined)) return result;
  const valueX = median(valueXs as number[]);
  if (
    proofs.some(({ line, roleLength, proof }) => Math.abs(proof!.nonwhite[roleLength].x0 - valueX) > line.height * 0.35)
  )
    return result;
  const leftX = median(proofs.filter((p) => p.roleLength > 0).map(({ proof }) => proof!.nonwhite[0].x0));
  const sharedValueX = median(proofs.map(({ roleLength, proof }) => proof!.nonwhite[roleLength].x0));
  const isUniformTracking = (
    glyphs: (typeof proofs)[0]['proof'] extends infer P ? (P extends { nonwhite: infer N } ? N : never) : never,
    glyphEm: number,
    maxGap: number,
  ) => {
    if (glyphs.length < 4) return false;
    const gaps = glyphs.slice(1).map((g, i) => g.x0 - (glyphs[i].x0 + glyphEm));
    return (
      gaps.every((d) => d >= -glyphEm * 0.05 && d <= maxGap) && Math.max(...gaps) - Math.min(...gaps) <= glyphEm * 0.15
    );
  };
  const validGroupWidths = (
    glyphs: (typeof proofs)[0]['proof'] extends infer P ? (P extends { nonwhite: infer N } ? N : never) : never,
    em: number,
  ) =>
    glyphs.every((g, i) => {
      if (!uniformFullwidth.test(g.text)) return false;
      const w = g.x1 - g.x0;
      if (Math.abs(w - em) <= em * 0.05) return true;
      return w > em && w <= em * 2.6 && i + 1 < glyphs.length && Math.abs(w - (glyphs[i + 1].x0 - g.x0)) <= em * 0.15;
    });
  for (const { line, roleLength, proof } of proofs) {
    const { nonwhite, chars } = proof!,
      roleGlyphs = nonwhite.slice(0, roleLength),
      valueGlyphs = nonwhite.slice(roleLength),
      valWidths = valueGlyphs.map((g) => g.x1 - g.x0),
      unit = valWidths.some((w) => Math.abs(w - line.height) <= line.height * 0.05) ? line.height : median(valWidths),
      roleWidths = roleGlyphs.map((g) => g.x1 - g.x0),
      roleUnit = roleGlyphs.length
        ? roleWidths.some((w) => Math.abs(w - line.height) <= line.height * 0.05)
          ? line.height
          : median(roleWidths)
        : unit;
    if (
      !(unit > 0) ||
      Math.abs(unit - line.height) > line.height * 0.05 ||
      roleUnit < unit * 0.5 ||
      roleUnit > unit * 1.05 ||
      !validGroupWidths(valueGlyphs, unit) ||
      !validGroupWidths(roleGlyphs, roleUnit)
    )
      return new Map();
    const collapseRole =
      roleLength >= 4 && isUniformTracking(roleGlyphs, roleUnit, unit * (roleLength >= 5 ? 1.15 : 0.75));
    const collapseValue =
      valueGlyphs.length >= 5 && isUniformTracking(valueGlyphs, unit, unit * (valueGlyphs.length >= 6 ? 1.6 : 0.9));
    const pageOrigin = documentOrigin([page]);
    const hasValueOnly = proofs.some((p) => p.roleLength === 0);
    const valueCol =
      hasValueOnly && pageOrigin && leftX > pageOrigin.x
        ? Math.round(((sharedValueX - pageOrigin.x) / unit) * 2) - Math.round(((leftX - pageOrigin.x) / unit) * 2)
        : Math.round(((sharedValueX - leftX) / unit) * 2);
    const parts: Part[] = [],
      x = nonwhite[0].x0;
    let end = 0;
    for (const [i, g] of nonwhite.entries()) {
      const part = chars[i].part;
      let gap: number;
      let nextEnd: number;
      if (i === 0) {
        gap = 0;
        nextEnd = 2;
      } else if (i < roleLength) {
        if (collapseRole) {
          gap = 0;
          nextEnd = end + 2;
        } else {
          const start = Math.round(((g.x0 - x) / unit) * 2);
          gap = start - end;
          nextEnd = start + 2;
        }
      } else if (roleLength > 0 && i === roleLength) {
        gap = valueCol - end;
        nextEnd = valueCol + 2;
      } else if (collapseValue) {
        gap = 0;
        nextEnd = end + 2;
      } else {
        const prior = nonwhite[i - 1];
        gap = Math.round(((g.x0 - prior.x1) / unit) * 2);
        nextEnd = end + gap + 2;
      }
      if (gap < 0 || !Number.isSafeInteger(gap)) return new Map();
      if (gap > 0) {
        const prior = nonwhite[i - 1];
        if (!prior || g.x0 <= prior.x1) return new Map();
        parts.push({
          text: '　'.repeat(Math.floor(gap / 2)) + ' '.repeat(gap % 2),
          underline: false,
          page: part.page,
          line: part.line,
          origin: 'geometry',
          x0: prior.x1,
          x1: g.x0,
        });
      }
      const previous = parts.at(-1);
      if (
        previous?.origin === 'extracted' &&
        previous.item === part.item &&
        previous.end === part.start &&
        previous.underline === part.underline
      ) {
        previous.text += part.text;
        previous.end = part.end;
      } else parts.push(part);
      end = nextEnd;
    }
    result.set(line, parts);
  }
  return result;
}
export function printedNamingWrap(
  before: Line | undefined,
  line: Line,
  right: number,
  evidence: ReadonlyMap<Line, NamingEvidence>,
  crossPage = false,
  closed = true,
): Part | null {
  if (
    !before ||
    (!crossPage && (!adjacentBody(before, line) || line.y <= before.y)) ||
    before.x1 - before.x0 < before.height * 8 ||
    right - before.x1 > before.height * 2 ||
    !closed ||
    /[）)]$/u.test(lineText(before).trimEnd()) ||
    !evidence.has(line)
  )
    return null;
  const trailing = evidence.get(before)?.trailing;
  if (!trailing) return null;
  const withinOpening = line.x0 >= before.x0 - before.height * 0.2 && line.x0 - before.x0 <= before.height;
  const [opening, role] = before.sourceGlyphs?.filter((g) => g.text.trim()) ?? [];
  const roleColumn =
    beginsNaming(before) &&
    !!opening &&
    /^[（(]$/u.test(opening.text) &&
    role?.text === '裁' &&
    Math.abs(line.x0 - role.x0) <= Math.min(before.height, line.height) * 0.2;
  return withinOpening || roleColumn ? trailing : null;
}
export function navigationPage(page: Page): boolean {
  return (
    !page.blank &&
    !page.image &&
    !page.tablePreview &&
    !page.referenceTables?.length &&
    ordinaryPage(page) &&
    !unsupportedPage(page) &&
    !page.issues.some((s) => /読み順未解決|非横書き/u.test(s))
  );
}
export function navigationSectionEntry(
  page: Page | undefined,
  regions: ReadonlyMap<Line, BodyRegion>,
  namingRows: ReadonlySet<Line>,
  appendices: ReadonlySet<Line>,
): Line | undefined {
  if (!page || page.number !== 1 || page.issues.length || !navigationPage(page)) return undefined;
  const rows = page.lines.filter((l) => l.kind !== 'footer'),
    headings = rows.filter((l) => l.kind === 'heading');
  const [disposition, reasons] = headings;
  if (
    !disposition ||
    !reasons ||
    lineText(disposition).replace(/\s/gu, '') !== '主文' ||
    !/^(理由|事実|事実及び理由|事実および理由)$/u.test(lineText(reasons).replace(/\s/gu, ''))
  )
    return undefined;
  const a = rows.indexOf(disposition),
    b = rows.indexOf(reasons),
    between = rows.slice(a + 1, b),
    first = rows[b + 1];
  if (!first || !between.length || !endsSentence(between.at(-1)!)) return undefined;
  const ordinary = (l: Line) =>
    l.kind === 'body' &&
    !!lineText(l).trim() &&
    regions.get(l)?.ordinary === true &&
    !namingRows.has(l) &&
    !appendices.has(l) &&
    !hasSeparatedColumns(page, l);
  if (!between.every(ordinary) || !ordinary(first) || regions.get(first)?.disposition !== false) return undefined;
  const sequence = rows.slice(a, b + 2);
  if (
    !sequence.every(
      (l, i) =>
        l.height > 0 && Number.isFinite(l.x0 + l.x1 + l.y + l.height) && l.x1 > l.x0 && (!i || l.y > sequence[i - 1].y),
    )
  )
    return undefined;
  if (
    Math.abs(disposition.height - reasons.height) > reasons.height * 0.05 ||
    Math.abs(disposition.x0 + disposition.x1 - reasons.x0 - reasons.x1) > reasons.height * 0.4
  )
    return undefined;
  const body = rows.slice(b + 1).filter(ordinary),
    left = Math.min(...body.map((l) => l.x0)),
    right = Math.max(...body.map((l) => l.x1));
  return reasons.x0 > left && reasons.x1 < right && disposition.x0 > left && disposition.x1 < right ? first : undefined;
}
