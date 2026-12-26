import { projectTables } from '../tables/body-tables.js';
import {
  type Block,
  type Page,
  defaultRestoration,
  type DocumentItem,
  type ImageItem,
  type Line,
  lineText,
  median,
  type Restoration,
  type SourceLeadingSpaces,
  type ImageBands,
  type LabelColumns,
  type NavigationEvidence,
  namingStart,
  addIssue,
  type Part,
  sameSourcePosition,
  hasSeparatedColumns,
  spaceText,
  endsSentence,
  numberedRow,
  adjacentBody,
  sameLeft,
  bracketSameLeft,
  unsupportedPage,
  alignedSpace,
  columnWarning,
  type BodyRegion,
  type LeadingSpaceRun,
  type NumberedLine,
} from '../pdf/core-types.js';
import {
  terminalNamingRows,
  physicalSuccessors,
  contentsStarts,
  beginsNaming,
  imageTextGroups,
  numberedLines,
  bodyRegions,
  documentOrigin,
  appendixOrigins,
  standaloneAppendixLabel,
  ordinaryPageWraps,
  frontMatterIndents,
  frontMatterWraps,
  framedTitleWraps,
  centeredTitle,
  indentUnit,
  judicialRole,
  ordinaryPage,
  quotedIndented,
  hangingShift,
  paragraphLayout,
  returnsToBodyLeft,
  signatureTableTransition,
  sourceIndent,
  leadingItem,
  markPrintedIndent,
} from './layout-regions.js';
import {
  type NamingEvidence,
  analyzeNamingLine,
  appendixRows,
  documentPitches,
  compoundLayout,
  completedWraps,
  parentheticWraps,
  numberedDispositionWraps,
  numberedBodyWraps,
  distributedPartyParts,
  dispositionWraps,
  terminalRegionHanging,
  terminalPeerHanging,
  terminalPrintedLabelHanging,
  terminalBeforePageParagraph,
  sourcePitch,
  judicialRoleLabel,
  nameOnly,
  peerPlacement,
  alignedIndependentPlacement,
  localParagraphIndent,
  printedNamingWrap,
  navigationPage,
  navigationSectionEntry,
} from './layout-wraps.js';

/** Preserve source text parts; interleave cropped block images and page images at source positions. */
export function documentItems(
  blocks: Block[],
  pages: Page[],
  paragraph = defaultRestoration.paragraph,
): DocumentItem[] {
  type AnchoredImage = { page: number; afterLine: number; item: ImageItem };
  const images: AnchoredImage[] = pages.flatMap((page): AnchoredImage[] =>
    page.blockImages?.length
      ? [...page.blockImages]
          .sort((a, b) => a.afterLine - b.afterLine)
          .map((img) => ({
            page: page.number,
            afterLine: img.afterLine,
            item: {
              kind: 'image',
              page: page.number,
              image: { width: img.width, height: img.height, dataUrl: img.dataUrl },
              cropped: true,
            },
          }))
      : page.image
        ? [
            {
              page: page.number,
              afterLine: Number.POSITIVE_INFINITY,
              item: { kind: 'image', page: page.number, image: page.image },
            },
          ]
        : [],
  );
  const result: DocumentItem[] = [];
  let next = 0;
  for (const block of blocks) {
    let start = 0;
    for (const [index, part] of block.parts.entries()) {
      if (
        next >= images.length ||
        !(part.page > images[next].page || (part.page === images[next].page && part.line > images[next].afterLine))
      )
        continue;
      if (index > start) result.push({ ...block, parts: block.parts.slice(start, index) });
      while (
        next < images.length &&
        (part.page > images[next].page || (part.page === images[next].page && part.line > images[next].afterLine))
      )
        result.push(images[next++].item);
      start = index;
    }
    if (start < block.parts.length) result.push(start === 0 ? block : { ...block, parts: block.parts.slice(start) });
  }
  while (next < images.length) result.push(images[next++].item);
  return projectTables(result, pages, paragraph);
}
// Bare numerals are footer evidence only as a repeated, aligned document-level run.
function separateBareFooters(pages: Page[]): void {
  type Candidate = { page: Page; line: Line; center: number; offset: number };
  function candidate(page: Page): Candidate | null {
    const visible = page.lines.filter((l) => lineText(l).trim());
    const line = visible.at(-1),
      previous = visible.at(-2);
    if (!line || !previous || line.kind === 'heading' || line.bands.length || line.parts.some((p) => p.underline))
      return null;
    const text = lineText(line).trim(),
      center = (line.x0 + line.x1) / 2;
    if (!/^[0-9\uff10-\uff19]+$/u.test(text)) return null;
    const printed = Number(text.normalize('NFKC'));
    if (!Number.isSafeInteger(printed) || printed < 1) return null;
    if (
      [...(page.physicalTables ?? []), ...(page.referenceTables ?? [])].some(
        (t) => line.x0 < t.xs.at(-1)! && line.x1 > t.xs[0] && line.y > t.ys[0] && line.y - line.height < t.ys.at(-1)!,
      )
    )
      return null;
    if (
      line.height <= 0 ||
      line.y < page.height * 0.9 ||
      Math.abs(center - page.width / 2) > page.width * 0.1 ||
      line.y - previous.y < line.height * 2
    )
      return null;
    return { page, line, center, offset: printed - page.number };
  }
  const sameLayout = (a: Candidate, b: Candidate) =>
    Math.abs(a.page.width - b.page.width) <= 1 &&
    Math.abs(a.page.height - b.page.height) <= 1 &&
    Math.abs(a.center - b.center) <= 1 &&
    Math.abs(a.line.y - b.line.y) <= 1 &&
    Math.abs(a.line.height - b.line.height) <= Math.min(a.line.height, b.line.height) * 0.05;
  let run: Candidate[] = [];
  function shortDocumentProof(): boolean {
    if (
      pages.length !== 2 ||
      run.length !== 2 ||
      run.some((c, i) => c.page !== pages[i] || c.page.number !== i + 1 || c.offset !== 0)
    )
      return false;
    const rows = run.flatMap(({ page, line }) =>
      page.lines.filter((r) => r !== line && r.kind !== 'footer' && lineText(r).trim()),
    );
    if (!rows.length) return false;
    const center = (Math.min(...rows.map((r) => r.x0)) + Math.max(...rows.map((r) => r.x1))) / 2;
    return run.every(({ page, line, center: ordinalCenter }) => {
      if (
        page.image ||
        page.blank ||
        !page.marginLineNumbers ||
        page.marginLineNumbers.length < 2 ||
        Math.abs(ordinalCenter - center) > line.height * 0.5
      )
        return false;
      const first = page.raw.findIndex((r) => r.text.trim()),
        raw = page.raw[first];
      if (
        !raw?.fontName ||
        !line.parts.every((p) => p.origin === 'extracted' && p.item === first) ||
        raw.text.trim() !== lineText(line).trim()
      )
        return false;
      const body = page.raw.filter((r) => /[^\s0-9０-９]/u.test(r.text) && r.height > 0 && r.fontName);
      if (
        !body.length ||
        raw.height >= median(body.map((r) => r.height)) ||
        body.some((r) => r.fontName === raw.fontName)
      )
        return false;
      return true;
    });
  }
  const allCandidates = new Map<number, Candidate>();
  function finish() {
    if (run.length >= 3 || shortDocumentProof()) for (const c of run) c.line.kind = 'footer';
    run = [];
  }
  for (const page of pages) {
    const c = candidate(page);
    if (!c) {
      finish();
      continue;
    }
    allCandidates.set(page.number, c);
    if (
      run.length &&
      (page.number !== run.at(-1)!.page.number + 1 || !sameLayout(c, run[0]) || c.offset !== run[0].offset)
    )
      finish();
    run.push(c);
  }
  finish();
  for (const c of allCandidates.values()) {
    if (c.line.kind === 'footer') continue;
    const prev = allCandidates.get(c.page.number - 1),
      next = allCandidates.get(c.page.number + 1);
    if (
      prev?.line.kind === 'footer' &&
      next?.line.kind === 'footer' &&
      c.offset === prev.offset &&
      c.offset === next.offset
    )
      c.line.kind = 'footer';
  }
}
function clearTerminalNamingColumnWarnings(pages: Page[], terminalRows: ReadonlySet<Line>): void {
  for (const page of pages) {
    if (
      page.issues.includes(columnWarning) &&
      page.lines.filter((l) => l.kind === 'body' && !terminalRows.has(l) && hasSeparatedColumns(page, l)).length < 2 &&
      page.lines.filter((l) => l.kind === 'body' && hasSeparatedColumns(page, l)).some((l) => terminalRows.has(l))
    )
      page.issues = page.issues.filter((s) => s !== columnWarning);
  }
}

function collectNamingRowsAndEvidence(
  pages: Page[],
  terminalRows: ReadonlySet<Line>,
  localNaming: ReadonlyMap<Page, number>,
): { namingRows: Set<Line>; namingEvidence: Map<Line, NamingEvidence>; closedNaming: Set<Line> } {
  const namingRows = new Set(terminalRows);
  const namingEvidence = new Map<Line, NamingEvidence>();
  const closedNaming = new Set<Line>();
  let parenthesized = false;
  let namingRun: Line[] = [];
  for (const page of pages) {
    const start = localNaming.get(page)!,
      firstHeading = page.number === 1 ? page.lines.findIndex((l) => l.kind === 'heading') : -1;
    for (const [index, line] of page.lines.entries()) {
      const text = lineText(line);
      if (line.kind === 'footer' || !text.trim()) continue;
      if (line.kind === 'heading') {
        parenthesized = false;
        namingRun = [];
      }
      if (beginsNaming(line)) {
        parenthesized = true;
        namingRun = [];
      }
      if (parenthesized || (start >= 0 && index >= start)) namingRows.add(line);
      if (parenthesized) namingRun.push(line);
      // Establish source evidence and warnings before selecting any restoration view.
      if (parenthesized && line.kind === 'body' && index > firstHeading && line.sourceGlyphs) {
        const proof = analyzeNamingLine(line);
        if (proof) namingEvidence.set(line, proof);
        else addIssue(page, `行${index + 1}: 記名欄の空白量が未解決`);
      }
      if (parenthesized && /[）)]\s*$/u.test(text)) {
        for (const r of namingRun) closedNaming.add(r);
        parenthesized = false;
        namingRun = [];
      }
    }
  }
  return { namingRows, namingEvidence, closedNaming };
}

function matchCenteredHeadingRow(
  page: Page,
  line: Line,
  text: string,
  previous: Line | undefined,
  previousPage: Page | undefined,
  namingRows: ReadonlySet<Line>,
  right: number,
  lineDocumentMargin: number,
  numbered: NumberedLine,
): { parts: Part[]; appendixPartyOrigin: number | undefined } | null {
  const catalogHeading = /目録$/u.test(text.replace(/\s/gu, ''));
  const leadSpaces = text.match(/^[ \u3000]+/u)?.[0] ?? '';
  const visibleX0 = leadSpaces
    ? line.x0 + Array.from(leadSpaces).reduce((acc, ch) => acc + (ch === '　' ? line.height : line.height * 0.5), 0)
    : line.x0;
  const centeredAppendixTitle =
    line.kind === 'body' &&
    !!previous &&
    ((previousPage === page && standaloneAppendixLabel(previous)) ||
      (previousPage !== page && namingRows.has(previous) && catalogHeading)) &&
    (!numbered(line) || catalogHeading) &&
    !endsSentence(line) &&
    !page.physicalTables?.length &&
    !hasSeparatedColumns(page, line) &&
    !line.parts.some((p) => p.origin === 'inline-image') &&
    line.y < page.height * 0.35 &&
    right > lineDocumentMargin + line.height * 12 &&
    visibleX0 - lineDocumentMargin >= line.height * 4 &&
    right - line.x1 >= line.height * 4 &&
    Math.abs((visibleX0 + line.x1) / 2 - (lineDocumentMargin + right) / 2) <= line.height * 2.5;
  const centeredKi =
    line.kind === 'body' &&
    text.replace(/\s/gu, '') === '記' &&
    line.x0 - lineDocumentMargin >= line.height * 6 &&
    page.width - line.x1 >= line.height * 8 &&
    Math.abs((line.x0 + line.x1) / 2 - page.width / 2) <= page.width * 0.15;
  if (!centeredAppendixTitle && !centeredKi) return null;
  const centeredParts = leadSpaces
    ? line.parts.flatMap((p) => {
        if (p.origin !== 'extracted' || !/^[ \u3000]+/u.test(p.text)) return [p];
        const trimmed = p.text.replace(/^[ \u3000]+/u, '');
        const cut = p.text.length - trimmed.length;
        return trimmed ? [{ ...p, text: trimmed, start: p.start + cut }] : [];
      })
    : [...line.parts];
  return {
    parts: centeredParts.length ? centeredParts : [...line.parts],
    appendixPartyOrigin:
      centeredAppendixTitle && /^当事者目録$/u.test(text.replace(/\s/gu, '')) && previous ? previous.x0 : undefined,
  };
}

function resolveAlignedIndentSpace(ctx: {
  page: Page;
  prevPhysPage: Page | undefined;
  line: Line;
  index: number;
  text: string;
  previous: Line | undefined;
  samePageNext: Line | undefined;
  disposition: boolean;
  namingRow: boolean;
  placementStart: boolean;
  lineDocumentMarginProved: boolean;
  baseMargin: number;
  spaceUnit: number | null;
  placementUnit: number | null;
  measuredPitch: number | null;
  pitches: ReadonlyMap<number, number>;
  sourceLeading: SourceLeadingSpaces;
  terminalRows: ReadonlySet<Line>;
  terminalNaming: number;
}): string | null {
  const {
    page,
    prevPhysPage,
    line,
    index,
    text,
    previous,
    samePageNext,
    disposition,
    namingRow,
    placementStart,
    lineDocumentMarginProved,
    baseMargin,
    spaceUnit,
    placementUnit,
    measuredPitch,
    pitches,
    sourceLeading,
    terminalRows,
    terminalNaming,
  } = ctx;
  const run: LeadingSpaceRun | undefined =
    (disposition && !numberedRow.test(text)) || namingRow ? sourceLeading.get(page.number)?.get(index + 1) : undefined;
  const directSignature =
    namingRow && run && measuredPitch !== null ? sourceIndent(run, baseMargin, line, measuredPitch) : null;
  const centeredDisposition =
    disposition &&
    placementStart &&
    previous?.kind === 'heading' &&
    samePageNext?.kind === 'heading' &&
    Math.abs(line.x0 + line.x1 - previous.x0 - previous.x1) <= line.height * 0.4 &&
    Math.abs(line.x0 + line.x1 - samePageNext.x0 - samePageNext.x1) <= line.height * 0.4;
  const dispositionPitch =
    ((disposition && !numberedRow.test(text)) || namingRow) && !run
      ? sourcePitch(page, line.height, sourceLeading)
      : null;
  const unit =
    lineDocumentMarginProved && disposition && placementStart
      ? centeredDisposition
        ? (pitches.get(line.height) ?? spaceUnit)
        : placementUnit
      : (dispositionPitch ?? spaceUnit);
  const namingPitch = namingRow
    ? (sourcePitch(page, line.height, sourceLeading) ??
      (prevPhysPage ? sourcePitch(prevPhysPage, line.height, sourceLeading) : null) ??
      pitches.get(line.height) ??
      null)
    : null;
  const pitchUnit = disposition ? (pitches.get(line.height) ?? null) : namingPitch;
  const namingPeerSnap = (() => {
    if (!namingRow) return null;
    const u = pitchUnit ?? unit;
    if (u === null) return null;
    const units = Math.round((line.x0 - baseMargin) / u);
    if (!(units > 0) || Math.abs((line.x0 - baseMargin) / u - units) > 0.1) return null;
    const hasPeer = page.lines.some(
      (other) =>
        other !== line &&
        (terminalRows.has(other) || (terminalNaming >= 0 && page.lines.indexOf(other) >= terminalNaming)) &&
        Math.abs(other.x0 - line.x0) <= line.height * 0.15,
    );
    return hasPeer ? '　'.repeat(units) : null;
  })();
  return (
    directSignature ??
    (unit === null
      ? null
      : (sourceIndent(run, baseMargin, line, unit) ??
        alignedSpace(line.x0 - baseMargin, unit) ??
        (pitchUnit !== null && pitchUnit !== unit ? alignedSpace(line.x0 - baseMargin, pitchUnit) : null) ??
        namingPeerSnap ??
        (centeredDisposition ? spaceText(line.x0 - baseMargin, unit) : null)))
  );
}

function resolveLatinLineJoin(
  previous: Line | undefined,
  text: string,
  startsBlock: boolean,
  naming: boolean,
  isTocStart: boolean,
  placementStart: boolean,
  terminalBoundary: boolean,
): { latinSourceSpace: boolean; latinBoundary: boolean; unresolvedLatinBoundary: boolean } {
  const prevText = previous ? lineText(previous) : '';
  const latinCommaSpace =
    !startsBlock &&
    !naming &&
    !!previous &&
    !/\s$/u.test(prevText) &&
    /[,;]$/u.test(prevText.trimEnd()) &&
    /^[A-Za-z]/u.test(text);
  const englishProseSpace =
    !startsBlock &&
    !naming &&
    !!previous &&
    !/\s$/u.test(prevText) &&
    /[A-Za-z]{2,}[ \u3000]+[A-Za-z]{2,}$/u.test(prevText.trimEnd()) &&
    /^[A-Za-z]{2,}[ \u3000]+[A-Za-z]{2,}/u.test(text);
  const latinSourceSpace =
    latinCommaSpace ||
    englishProseSpace ||
    (!startsBlock &&
      !naming &&
      !!previous?.trailingSourceSpace &&
      !/\s$/u.test(prevText) &&
      /^[A-Za-z0-9(]/u.test(text));
  const latinBoundary = !!previous && /[A-Za-z0-9]$/u.test(prevText) && /^[A-Za-z0-9]/u.test(text);
  const unresolvedLatinBoundary =
    !isTocStart && !placementStart && !terminalBoundary && !naming && latinBoundary && !latinSourceSpace;
  return { latinSourceSpace, latinBoundary, unresolvedLatinBoundary };
}

function projectRestorationBlocks(
  result: Block[],
  pages: Page[],
  partyEvidence: ReadonlyMap<Line, Part[]>,
  restoration: Readonly<Restoration>,
): Block[] {
  if (restoration.leading && restoration.internal && restoration.paragraph) return result;
  const physicalParts = new Set([
    ...pages.flatMap((page) => page.lines.flatMap((line) => line.parts)),
    ...Array.from(partyEvidence.values()).flat(),
  ]);
  const pageByNumber = new Map(pages.map((page) => [page.number, page]));
  const projected: Block[] = [];
  for (const block of result) {
    let current: Block | undefined;
    let previous: Part | undefined;
    for (const part of block.parts) {
      if (!restoration.paragraph && part.origin === 'line-break') continue;
      if (!restoration.leading && part.origin === 'geometry' && !physicalParts.has(part)) continue;
      let value = part;
      if (!restoration.internal && physicalParts.has(part) && (part.origin === 'geometry' || part.origin === 'glyph')) {
        if (part.item === undefined) continue;
        const item = pageByNumber.get(part.page)!.raw[part.item];
        const start = part.origin === 'geometry' ? (part.start ?? 0) : 0,
          end = part.origin === 'geometry' ? (part.end ?? item.text.length) : item.text.length;
        value = {
          text: item.text.slice(start, end),
          underline: part.underline,
          ...(part.script ? { script: part.script } : {}),
          page: part.page,
          line: part.line,
          origin: 'extracted',
          item: part.item,
          start,
          end,
        };
      }
      if (
        !current ||
        (!restoration.paragraph && previous && (previous.page !== part.page || previous.line !== part.line))
      ) {
        current = { kind: block.kind, ...(block.centered ? { centered: true } : {}), parts: [] };
        projected.push(current);
      }
      current.parts.push(value);
      previous = part;
    }
  }
  return projected;
}

export function documentBlocks(
  pages: Page[],
  fontSpaceWidths: ReadonlyMap<string, number | null>,
  restoration: Readonly<Restoration> = defaultRestoration,
  sourceLeading: SourceLeadingSpaces = new Map(),
  imageBands: ImageBands = new Map(),
  labelColumns: LabelColumns = new Map(),
  navigation?: NavigationEvidence,
): Block[] {
  navigation?.pageWraps.clear();
  navigation?.localWraps.clear();
  navigation?.judgmentStarts.clear();
  separateBareFooters(pages);
  const result: Block[] = [];
  const terminalRows = terminalNamingRows(pages),
    successors = physicalSuccessors(pages);
  clearTerminalNamingColumnWarnings(pages, terminalRows);
  const allToc = contentsStarts(pages);
  const tocStarts = restoration.paragraph ? allToc.starts : new Set<Line>(),
    tocEntries = restoration.paragraph ? allToc.entries : new Set<Line>();
  const localNaming = new Map(pages.map((page) => [page, namingStart(page.lines)]));
  const { namingRows, namingEvidence, closedNaming } = collectNamingRowsAndEvidence(pages, terminalRows, localNaming);
  const imageGroups = imageTextGroups(pages, namingRows, imageBands),
    numbered = numberedLines(pages, imageGroups),
    omissions = appendixRows(pages),
    regions = bodyRegions(pages, namingRows, numbered, imageGroups, sourceLeading),
    origin = documentOrigin(pages, allToc.entries),
    appOrigins = appendixOrigins(pages, omissions);
  const unstructured = !origin && pages.every((page) => page.lines.every((line) => line.kind !== 'heading'));
  const pitches = documentPitches(pages, origin, regions, numbered, omissions),
    compound = compoundLayout(
      pages,
      regions,
      numbered,
      namingRows,
      omissions,
      sourceLeading,
      labelColumns,
      restoration.paragraph,
    );
  const pageWraps = ordinaryPageWraps(
      pages,
      successors,
      namingRows,
      regions,
      numbered,
      sourceLeading,
      omissions,
      restoration.paragraph,
    ),
    completed = restoration.paragraph
      ? completedWraps(pages, regions, numbered, namingRows, omissions, sourceLeading)
      : new Set<Line>();
  const noteWraps = restoration.paragraph ? parentheticWraps(pages, regions, numbered, sourceLeading) : new Set<Line>();
  const numberedDispositionLines = restoration.paragraph
    ? numberedDispositionWraps(pages, regions, numbered, namingRows, sourceLeading)
    : new Set<Line>();
  const bodyNumberedWraps =
    restoration.paragraph || navigation
      ? numberedBodyWraps(pages, regions, numbered, namingRows, sourceLeading)
      : new Set<Line>();
  const ordinalWraps = new Set(numberedDispositionLines);
  const partyEvidence = new Map<Line, Part[]>();
  for (const page of pages) for (const [line, parts] of distributedPartyParts(page)) partyEvidence.set(line, parts);
  let namingMargin: number | undefined;
  let previous: Line | undefined,
    previousPage: Page | undefined,
    previousRight = 0,
    naming = false,
    disposition = false,
    appendix = false,
    blockAnchorX0 = 0;
  let blockStartLine: Line | undefined,
    blockNumbered = false,
    nestedRegion: BodyRegion | undefined,
    nestedLevels: Line[] = [],
    valueColumnX: number | undefined,
    appendixPartyOrigin: number | undefined;
  for (const [pageIndex, page] of pages.entries()) {
    const firstHeading = page.number === 1 ? page.lines.findIndex((l) => l.kind === 'heading') : -1;
    const structuralHeading = page.lines[firstHeading];
    const titleIndex =
      firstHeading >= 0 ? page.lines.findIndex((l, i) => i < firstHeading && centeredTitle(l, structuralHeading)) : -1;
    const body = page.lines.filter((l, i) => l.kind === 'body' && lineText(l).trim() && i > firstHeading);
    const ordinaryBody = body.filter((l) => !terminalRows.has(l));
    const terminalOnPage = body.some((l) => terminalRows.has(l));
    const pageMargin =
      terminalOnPage && !ordinaryBody.length && namingMargin !== undefined
        ? namingMargin
        : body.length
          ? Math.min(...body.map((l) => l.x0))
          : 0;
    const originMatches =
      origin && Math.abs(page.width - origin.page.width) <= 1 && Math.abs(page.height - origin.page.height) <= 1;
    const margin = pageMargin;
    const documentMargin =
      originMatches && body.length && (pageMargin >= origin.x || sameSourcePosition(pageMargin, origin.x))
        ? origin.x
        : margin;
    if (terminalOnPage && namingMargin === undefined) namingMargin = margin;
    const right = body.length ? Math.max(...body.map((l) => l.x1)) : 0;
    const terminalNaming = localNaming.get(page)!,
      frontIndents = frontMatterIndents(page, firstHeading, documentMargin, fontSpaceWidths),
      frontWraps = frontMatterWraps(
        page,
        firstHeading,
        firstHeading < 0 ? right : Math.max(right, ...page.lines.slice(0, firstHeading).map((l) => l.x1)),
      );
    if (restoration.paragraph) for (const line of framedTitleWraps(page, firstHeading)) frontWraps.wraps.add(line);
    const localDispositionWraps = restoration.paragraph
      ? dispositionWraps(page, imageBands, sourceLeading)
      : new Set<Line>();
    for (const [index, line] of page.lines.entries()) {
      const text = lineText(line);
      if (line.kind === 'footer' || !text.trim()) continue;
      if (omissions.has(line)) {
        appendix = true;
        appendixPartyOrigin = undefined;
      }
      if (line.kind === 'heading' || (firstHeading >= 0 && index < firstHeading)) {
        const title = structuralHeading && index < firstHeading && centeredTitle(line, structuralHeading);
        const parts = [...(restoration.internal ? (partyEvidence.get(line) ?? line.parts) : line.parts)],
          unit = indentUnit(page, line, fontSpaceWidths);
        const frontSourceIndent =
          titleIndex > 0 && !title && line.kind === 'body' && unit !== null && !/^\s/u.test(text)
            ? sourceIndent(sourceLeading.get(page.number)?.get(index + 1), documentMargin, line, unit)
            : null;
        const space = frontWraps.wraps.has(line)
          ? null
          : (frontIndents.get(line) ??
            frontSourceIndent ??
            (frontWraps.starts.has(line) && unit !== null && !/^\s/u.test(text)
              ? spaceText(line.x0 - documentMargin, unit)
              : null));
        if (space)
          parts.unshift({
            text: space,
            underline: false,
            page: page.number,
            line: index + 1,
            origin: 'geometry',
            x0: documentMargin,
            x1: line.x0,
          });
        if (frontWraps.wraps.has(line) && result.at(-1)?.kind === 'paragraph') result.at(-1)!.parts.push(...parts);
        else {
          result.push({ kind: line.kind === 'heading' || title ? 'heading' : 'paragraph', parts });
          blockAnchorX0 = line.x0;
          blockStartLine = line;
          blockNumbered = false;
          nestedRegion = undefined;
          nestedLevels = [];
          valueColumnX = undefined;
        }
        naming = false;
        if (line.kind === 'heading') disposition = text.replace(/\s/gu, '') === '主文';
      } else {
        const activeOrigin = appendix ? appOrigins.get(line) : origin;
        const lineOriginMatches =
          activeOrigin &&
          Math.abs(page.width - activeOrigin.page.width) <= 1 &&
          Math.abs(page.height - activeOrigin.page.height) <= 1;
        const lineDocumentMargin =
          lineOriginMatches &&
          body.length &&
          (pageMargin >= activeOrigin.x || sameSourcePosition(pageMargin, activeOrigin.x))
            ? activeOrigin.x
            : margin;
        const lineDocumentMarginProved = !!activeOrigin && !!lineOriginMatches && lineDocumentMargin === activeOrigin.x;
        const centeredMatch = matchCenteredHeadingRow(
          page,
          line,
          text,
          previous,
          previousPage,
          namingRows,
          right,
          lineDocumentMargin,
          numbered,
        );
        if (centeredMatch) {
          result.push({ kind: 'paragraph', centered: true, parts: centeredMatch.parts });
          blockAnchorX0 = line.x0;
          blockStartLine = line;
          blockNumbered = false;
          nestedRegion = undefined;
          nestedLevels = [];
          valueColumnX = undefined;
          appendixPartyOrigin = centeredMatch.appendixPartyOrigin;
          naming = false;
          previous = line;
          previousPage = page;
          previousRight = right;
          continue;
        }
        const last = result.at(-1);
        const prevIndex = previous && previousPage === page ? page.lines.indexOf(previous) : -1;
        const blockImageBetween =
          prevIndex >= 0 &&
          !!page.blockImages?.some((img) => prevIndex + 1 <= img.afterLine && img.afterLine < index + 1);
        const blockImageAfter = !!page.blockImages?.some((img) => img.afterLine === index + 1);
        const gap =
          previous !== undefined &&
          previousPage === page &&
          line.y - previous.y > Math.max(line.height, previous.height) * 2.8;
        const prevTrim = previous ? lineText(previous).trim() : '';
        const bulletLine = /^(?:[・〇○●]|[0-9０-９]+[．.]\S|[⑴-⒇①-⑳]\S|例[）)])/u.test(text);
        const quoteBoundary =
          previous !== undefined &&
          previousPage === page &&
          previous.kind === 'body' &&
          ((/^[「『]/u.test(text) &&
            ((/[」』](?:[（(][^（）()\n]{1,40}[）)])*$/u.test(prevTrim) &&
              (previousRight - previous.x1 > previous.height * 2 ||
                endsSentence(previous, line) ||
                line.x0 > previous.x0 + line.height * 0.5 ||
                /^[「『]/u.test(prevTrim) ||
                /^[「『](?:《|【|＜|第[0-9０-９一二三四五六七八九十百〇]+章)/u.test(text))) ||
              /【[^】]+】[）)]$/u.test(prevTrim) ||
              previousRight - previous.x1 > previous.height * 2)) ||
            /^[「『](?:《[^》]+》|【[^】]+】|＜[^＞]+＞)$/u.test(prevTrim) ||
            (previousRight - previous.x1 > previous.height * 2 &&
              ((/^「/u.test(prevTrim) &&
                (numberedRow.test(prevTrim.slice(1)) ||
                  /^第[0-9０-９一二三四五六七八九十百〇]+章/u.test(prevTrim.slice(1)))) ||
                bulletLine))) &&
          adjacentBody(previous, line);
        const shortLeftBreak =
          previous !== undefined &&
          previousPage === page &&
          previous.kind === 'body' &&
          previousRight - previous.x1 > previous.height * 2 &&
          (hasSeparatedColumns(page, line) ||
            (valueColumnX !== undefined &&
              Math.abs(previous.x0 - valueColumnX) <= previous.height * 0.2 &&
              line.x0 < previous.x0 - line.height * 3));
        const shortEnd =
          (previous !== undefined &&
            previous.kind === 'body' &&
            endsSentence(previous, line) &&
            previousRight - previous.x1 > previous.height * 2) ||
          quoteBoundary ||
          shortLeftBreak;
        const startsNaming = beginsNaming(line);
        const evidence = namingEvidence.get(line);
        const parts = [...((startsNaming || naming) && restoration.internal && evidence ? evidence.parts : line.parts)];
        const namingRow = terminalRows.has(line) || (terminalNaming >= 0 && index >= terminalNaming);
        const spaceUnit = indentUnit(page, line, fontSpaceWidths);
        const region = regions.get(line),
          regionRight = region?.ordinary ? region.right : right;
        if (region) disposition = region.disposition;
        const ordinary = region?.ordinary ?? ordinaryPage(page);
        const ordinaryRegion = ordinary && !namingRow && !naming && !startsNaming && !omissions.has(line);
        const numberedDisposition =
          disposition &&
          previousPage === page &&
          last?.kind === 'paragraph' &&
          !last.centered &&
          numberedRow.test(last.parts.map((p) => p.text).join(''));
        const mode = ordinaryRegion
          ? !disposition
            ? 'ordinary'
            : numberedDisposition
              ? 'numbered-disposition'
              : 'independent'
          : 'independent';
        const before =
          mode !== 'independent' &&
          !blockImageBetween &&
          !last?.centered &&
          previousPage === page &&
          adjacentBody(previous, line) &&
          regions.get(previous) === region
            ? previous
            : undefined;
        const next = successors.get(line);
        const samePageNext = page.lines[index + 1];
        const after =
          mode === 'independent' || blockImageAfter
            ? undefined
            : adjacentBody(samePageNext, line) &&
                (regions.get(samePageNext) === region || (!page.image && numbered(samePageNext)))
              ? samePageNext
              : mode === 'ordinary'
                ? pageWraps.get(line)?.line
                : undefined;
        const printedLeading = sourceLeading.get(page.number)?.has(index + 1);
        const beforeIndex = before ? page.lines.indexOf(before) : -1;
        const rowClean = (row: Line, rowIndex: number) =>
          !hasSeparatedColumns(page, row) &&
          !page.issues.some(
            (issue) =>
              issue.includes('読み順未解決') &&
              issue !== columnWarning &&
              (!/^行[1-9][0-9]*:/u.test(issue) || issue.startsWith(`行${rowIndex + 1}:`)),
          );
        const siblingHangingPeer =
          !!before &&
          numbered(before) &&
          page.lines.some((peer, peerIndex) => {
            if (
              peer === before ||
              peer.kind !== 'body' ||
              regions.get(peer) !== region ||
              !numbered(peer) ||
              !sameLeft(peer, before) ||
              Math.abs(peer.height - before.height) > before.height * 0.05
            )
              return false;
            const h1 = page.lines[peerIndex + 1],
              h2 = page.lines[peerIndex + 2];
            return (
              !!h1 &&
              !!h2 &&
              regions.get(h1) === region &&
              regions.get(h2) === region &&
              adjacentBody(peer, h1) &&
              h1.y > peer.y &&
              hangingShift(peer, h1, numbered) &&
              sameLeft(h1, line) &&
              adjacentBody(h1, h2) &&
              h2.y > h1.y &&
              !numbered(h2) &&
              sameLeft(h2, h1) &&
              Math.abs(h2.height - h1.height) <= h1.height * 0.05
            );
          });
        const siblingOutdent =
          !!before &&
          !printedLeading &&
          siblingHangingPeer &&
          hangingShift(before, line, numbered) &&
          !endsSentence(line) &&
          !!samePageNext &&
          adjacentBody(line, samePageNext) &&
          samePageNext.y > line.y &&
          samePageNext.x0 <= line.x0 - line.height * 0.65 &&
          samePageNext.x0 >= before.x0 - line.height * 0.2;
        const terminalHanging =
          !!before &&
          !printedLeading &&
          hangingShift(before, line, numbered) &&
          (siblingOutdent ||
            (mode === 'numbered-disposition' &&
              (!samePageNext || samePageNext.kind !== 'body' || regions.get(samePageNext) !== region) &&
              endsSentence(line) &&
              !page.tablePreview &&
              !page.referenceTables?.length &&
              rowClean(before, beforeIndex) &&
              rowClean(line, index)) ||
            (mode === 'ordinary' &&
              ((!!samePageNext &&
                adjacentBody(line, samePageNext) &&
                samePageNext.y > line.y &&
                endsSentence(line, samePageNext) &&
                (samePageNext.x0 < before.x0 - line.height * 0.65 ||
                  (regions.get(samePageNext)?.ordinary === false && hasSeparatedColumns(page, samePageNext)))) ||
                terminalRegionHanging(page, before, line, region, numbered) ||
                terminalPeerHanging(page, before, line, samePageNext, region, regions, numbered, !next) ||
                terminalPrintedLabelHanging(page, before, line, region, regions, numbered) ||
                terminalBeforePageParagraph(page, before, line, next, region, regions, numbered, successors))));
        const inHangingBlock = !!before && last?.kind === 'paragraph' && blockAnchorX0 < before.x0 - line.height * 0.65;
        const afterNext = after === samePageNext ? page.lines[index + 2] : undefined;
        const afterReturnsToLine =
          !!after &&
          !!afterNext &&
          adjacentBody(after, afterNext) &&
          afterNext.y > after.y &&
          regions.get(afterNext) === region &&
          !numbered(afterNext) &&
          sameLeft(afterNext, line);
        const layout = paragraphLayout(
          line,
          before,
          after,
          margin,
          regionRight,
          mode,
          spaceUnit,
          numbered,
          terminalHanging,
          inHangingBlock,
          afterReturnsToLine,
        );
        const crossPage =
          ordinaryRegion &&
          !disposition &&
          !blockImageBetween &&
          !last?.centered &&
          previous &&
          previousPage &&
          previousPage !== page &&
          pageWraps.get(previous)?.line === line;
        const compoundStart = compound.starts.has(line),
          compoundWrap =
            compound.wraps.has(line) ||
            localDispositionWraps.has(line) ||
            noteWraps.has(line) ||
            ordinalWraps.has(line) ||
            (restoration.paragraph && bodyNumberedWraps.has(line));
        const completedWrap = completed.has(line);
        const paragraphStart =
          compoundStart || (!compoundWrap && !completedWrap && layout.paragraphStart && !crossPage);
        const afterHeading = previous?.kind === 'heading' && line.x0 - margin >= line.height * 2;
        const peer =
          afterHeading &&
          (disposition || line.x0 - margin <= line.height * 3.15) &&
          ordinary &&
          previousPage === page &&
          numberedRow.test(text)
            ? page.lines
                .slice(index + 1)
                .find((l) => l.kind === 'heading' || (l.kind === 'body' && numberedRow.test(lineText(l))))
            : undefined;
        const sharedIndent =
          peer?.kind === 'body' && sameLeft(peer, line) && Math.abs(peer.height - line.height) <= line.height * 0.05;
        const mainPeer =
          disposition &&
          ordinary &&
          numberedRow.test(text) &&
          region?.peers.some(
            (p) =>
              p !== line &&
              numberedRow.test(lineText(p)) &&
              sameLeft(p, line) &&
              Math.abs(p.height - line.height) <= line.height * 0.05,
          );
        const pageReturnIndent =
          ordinaryRegion &&
          before &&
          next &&
          next.page !== page &&
          lineOriginMatches &&
          spaceUnit !== null &&
          pageWraps.get(line) === next &&
          returnsToBodyLeft(page, line, next.line, regions, numbered)
            ? spaceText(line.x0 - lineDocumentMargin, spaceUnit)
            : null;
        const regionBoundary =
          previousPage === page &&
          previous &&
          regions.has(previous) &&
          (regions.get(previous)?.ordinary !== ordinary ||
            ((!!page.image || !!page.blockImages?.length) && ordinary && regions.get(previous) !== region));
        const signatureTableBoundary =
          !!previousPage && previousPage !== page && signatureTableTransition(previousPage, page);
        // Independent placement evidence does not include a merely preserved physical break.
        const placementStart =
          signatureTableBoundary ||
          blockImageBetween ||
          !!last?.centered ||
          tocEntries.has(line) ||
          !last ||
          last.kind === 'heading' ||
          startsNaming ||
          namingRow ||
          omissions.has(line) ||
          (!!previous && omissions.has(previous)) ||
          (!compoundWrap &&
            !naming &&
            (paragraphStart ||
              gap ||
              shortEnd ||
              regionBoundary ||
              mainPeer ||
              (!ordinaryRegion && !disposition && page.issues.includes(columnWarning) && numbered(line))));
        const indentEm =
          spaceUnit !== null && spaceUnit >= line.height * 0.5 && spaceUnit < line.height ? spaceUnit : line.height;
        const localReturn =
          !!samePageNext &&
          adjacentBody(line, samePageNext) &&
          regions.get(samePageNext) === region &&
          !numbered(samePageNext) &&
          line.x0 - samePageNext.x0 >= indentEm * 0.65 &&
          line.x0 - samePageNext.x0 <= line.height * 3.15;
        const run = sourceLeading.get(page.number)?.get(index + 1);
        const measuredPitch = run && spaceUnit !== null ? sourcePitch(page, line.height, sourceLeading) : null;
        const measuredLocalIndent =
          run &&
          measuredPitch !== null &&
          Math.abs(measuredPitch - line.height) > line.height * 0.03 &&
          lineDocumentMarginProved &&
          ordinaryRegion &&
          !namingRow &&
          (!appendix || !!activeOrigin)
            ? sourceIndent(run, run.x0, line, measuredPitch)
            : null;
        const originalIndent =
          measuredLocalIndent ?? (spaceUnit === null ? null : sourceIndent(run, lineDocumentMargin, line, spaceUnit));
        const signatureLabel =
          judicialRoleLabel(line) || (judicialRoleLabel(previous) && nameOnly(line) && previousPage === page);
        const item = leadingItem(page, line);
        const placementUnit =
          spaceUnit !== null && (!item?.fontName || !fontSpaceWidths.has(item.fontName))
            ? (pitches.get(line.height) ?? spaceUnit)
            : spaceUnit;
        if (
          region?.section !== nestedRegion?.section ||
          !ordinaryRegion ||
          disposition ||
          (appendix && !activeOrigin) ||
          signatureLabel ||
          !!last?.centered
        ) {
          nestedRegion = region;
          nestedLevels = [];
        }
        const nestedPrev =
          before ??
          (!blockImageBetween &&
          !last?.centered &&
          previousPage === page &&
          previous &&
          regions.get(previous) === region &&
          line.y - previous.y <= Math.max(line.height, previous.height) * 3.5
            ? previous
            : undefined);
        const nestedBase =
          ordinaryRegion &&
          !disposition &&
          paragraphStart &&
          !hasSeparatedColumns(page, line) &&
          line.x0 - lineDocumentMargin <= line.height * 12 &&
          line.x0 < page.width * 0.5;
        const nestedChild =
          nestedBase &&
          !!nestedPrev &&
          (nestedPrev.x1 < regionRight - line.height * 2 || endsSentence(nestedPrev, line)) &&
          line.x0 > nestedPrev.x0 + line.height * 0.5 &&
          line.x0 - nestedPrev.x0 <= line.height * 3.15 &&
          (numbered(nestedPrev) ||
            /^[「『]/u.test(lineText(nestedPrev)) ||
            /^[・〇○●【〔＜《]/u.test(lineText(nestedPrev)) ||
            (blockNumbered && endsSentence(nestedPrev, line)) ||
            (!!blockStartLine && nestedLevels.includes(blockStartLine))) &&
          (!after ||
            !adjacentBody(line, after) ||
            bracketSameLeft(line, after) ||
            after.x0 <= line.x0 + line.height * 0.2 ||
            bulletLine ||
            (line.x1 < regionRight - line.height * 2 && !numbered(after)));
        const nestedPeer = nestedLevels.find(
          (n) =>
            (sameLeft(n, line) || Math.abs(n.x0 - line.x0) <= line.height * 0.35) &&
            Math.abs(n.height - line.height) <= line.height * 0.05,
        );
        const nestedPeerReturn =
          nestedBase &&
          !!nestedPeer &&
          ((!!nestedPrev &&
            !numbered(line) &&
            !numbered(nestedPrev) &&
            (nestedPrev.x0 > line.x0 + line.height * 0.5 ||
              nestedPrev.x1 < regionRight - line.height * 2 ||
              (sameLeft(nestedPrev, nestedPeer) && !!blockStartLine && nestedLevels.includes(blockStartLine)))) ||
            (!!previousPage && previousPage !== page && !crossPage && !numbered(line)));
        const nestedBodyBlock = nestedChild || nestedPeerReturn;
        const independentPlacement =
          !!region &&
          !disposition &&
          !namingRow &&
          !naming &&
          !startsNaming &&
          !omissions.has(line) &&
          (!unsupportedPage(page) || ordinaryRegion) &&
          (!!originalIndent ||
            peerPlacement(page, index, regions, numbered, sourceLeading) ||
            alignedIndependentPlacement(
              page,
              index,
              lineDocumentMargin,
              regions,
              numbered,
              fontSpaceWidths,
              sourceLeading,
              placementUnit,
            ));
        const localRun =
          !!run &&
          spaceUnit !== null &&
          run.x0 >= lineDocumentMargin - 0.05 &&
          !judicialRole(line) &&
          !(samePageNext && judicialRole(samePageNext)) &&
          sourceIndent(run, run.x0, line, measuredPitch ?? spaceUnit) !== null;
        const quotedHangingStart =
          quotedIndented(line) &&
          !!samePageNext &&
          adjacentBody(line, samePageNext) &&
          samePageNext.y > line.y &&
          regions.get(samePageNext) === region &&
          !numbered(samePageNext) &&
          samePageNext.x0 - line.x0 >= line.height * 0.65 &&
          samePageNext.x0 - line.x0 <= line.height * 1.5;
        const quotedBlockStart =
          (/^[「『]/u.test(text) || bulletLine) &&
          !quotedIndented(line) &&
          !hasSeparatedColumns(page, line) &&
          line.x0 - lineDocumentMargin <= line.height * 12 &&
          line.x0 < page.width * 0.5 &&
          (blockImageAfter ||
            bulletLine ||
            /^[「『](?:《[^》]+》|【[^】]+】|＜[^＞]+＞|第[0-9０-９一二三四五六七八九十百〇]+章)/u.test(text.trim()) ||
            (!!samePageNext &&
              adjacentBody(line, samePageNext) &&
              samePageNext.y > line.y &&
              regions.get(samePageNext) === region &&
              !numbered(samePageNext) &&
              ((!endsSentence(line, samePageNext) && bracketSameLeft(line, samePageNext)) ||
                (samePageNext.x0 - line.x0 >= line.height * 0.65 && samePageNext.x0 - line.x0 <= line.height * 1.5))));
        const pageTopQuoteStart =
          quotedBlockStart && !!previousPage && previousPage !== page && !crossPage && !compoundWrap;
        const valueColumnFollow =
          ordinaryRegion &&
          !disposition &&
          valueColumnX !== undefined &&
          Math.abs(line.x0 - valueColumnX) <= line.height * 0.2;
        const appendixLabelRow =
          appendix &&
          !!activeOrigin &&
          hasSeparatedColumns(page, line) &&
          line.x0 > lineDocumentMargin + indentEm * 0.65 &&
          line.x0 - lineDocumentMargin <= line.height * 3.15;
        const crossPagePeerIndent =
          ordinaryRegion &&
          !disposition &&
          !appendix &&
          placementStart &&
          !!previousPage &&
          previousPage !== page &&
          !crossPage &&
          endsSentence(line) &&
          line.x0 - lineDocumentMargin >= indentEm * 0.65 &&
          line.x0 - lineDocumentMargin <= line.height * 4 &&
          previousPage.lines.some((r, k) => {
            const nxt = previousPage!.lines[k + 1];
            return (
              r.kind === 'body' &&
              regions.get(r)?.ordinary === true &&
              regions.get(r)?.section === region?.section &&
              sameLeft(r, line) &&
              !!nxt &&
              adjacentBody(r, nxt) &&
              nxt.y > r.y &&
              r.x0 - nxt.x0 >= line.height * 0.65 &&
              r.x0 - nxt.x0 <= line.height * 3
            );
          });
        const documentPlacement =
          lineDocumentMarginProved &&
          (!appendix || !!activeOrigin) &&
          !signatureLabel &&
          (placementStart || pageTopQuoteStart) &&
          line.x0 - lineDocumentMargin >= indentEm * 0.65 &&
          ((ordinaryRegion &&
            (compoundStart ||
              numbered(line) ||
              layout.subheadingBoundary ||
              tocEntries.has(line) ||
              localReturn ||
              !!originalIndent ||
              localRun ||
              quotedHangingStart ||
              quotedBlockStart ||
              valueColumnFollow ||
              crossPagePeerIndent ||
              !!layout.indentText ||
              nestedBodyBlock)) ||
            independentPlacement ||
            appendixLabelRow);
        // A local run proves pitch and placement eligibility, not the complete document-origin span.
        const documentUnit = measuredLocalIndent !== null ? measuredPitch : placementUnit;
        const documentIndent =
          documentPlacement && documentUnit !== null
            ? ((measuredLocalIndent === null ? originalIndent : null) ??
              spaceText(line.x0 - lineDocumentMargin, documentUnit))
            : null;
        if (documentPlacement && !documentIndent && !/^\s/u.test(text))
          addIssue(page, `行${index + 1}: 字下げの空白量が未解決`);
        const mainIndent = compoundWrap
          ? null
          : documentPlacement
            ? documentIndent
            : ((mainPeer && spaceUnit !== null ? spaceText(line.x0 - lineDocumentMargin, spaceUnit) : null) ??
              pageReturnIndent);
        const localIndent =
          unstructured &&
          ordinaryRegion &&
          placementStart &&
          !compoundWrap &&
          !completedWrap &&
          !appendix &&
          !signatureLabel &&
          !/^\s/u.test(text) &&
          spaceUnit !== null
            ? localParagraphIndent(page, index, regions, numbered, sourceLeading, spaceUnit)
            : null;
        if (mainIndent && !/^\s/u.test(text))
          parts.unshift({
            text: mainIndent,
            underline: false,
            page: page.number,
            line: index + 1,
            origin: 'geometry',
            x0: lineDocumentMargin,
            x1: line.x0,
          });
        else if (localIndent)
          parts.unshift({
            text: localIndent.text,
            underline: false,
            page: page.number,
            line: index + 1,
            origin: 'geometry',
            x0: localIndent.x0,
            x1: line.x0,
          });
        else if (
          !documentPlacement &&
          paragraphStart &&
          !namingRow &&
          !naming &&
          !startsNaming &&
          (!afterHeading || sharedIndent) &&
          !/^\s/u.test(text)
        ) {
          const explicitMarginRun =
            !layout.indentText &&
            !layout.unresolvedIndent &&
            !lineDocumentMarginProved &&
            !!run &&
            spaceUnit !== null &&
            sameSourcePosition(run.x0, margin) &&
            !judicialRole(line) &&
            !(samePageNext && judicialRole(samePageNext))
              ? sourceIndent(run, margin, line, measuredPitch ?? spaceUnit)
              : null;
          if (layout.unresolvedIndent) addIssue(page, `行${index + 1}: 字下げの空白量が未解決`);
          else if (layout.indentText)
            parts.unshift({
              text: layout.indentText,
              underline: false,
              page: page.number,
              line: index + 1,
              origin: 'geometry',
              x0: layout.indentOrigin,
              x1: line.x0,
            });
          else if (explicitMarginRun)
            parts.unshift({
              text: explicitMarginRun,
              underline: false,
              page: page.number,
              line: index + 1,
              origin: 'geometry',
              x0: margin,
              x1: line.x0,
            });
        }
        const baseMargin = lineDocumentMarginProved ? lineDocumentMargin : margin;
        const alignedIndent =
          line.x0 > baseMargin &&
          (namingRow || (disposition && placementStart && line.x0 - baseMargin > line.height * 3));
        if (alignedIndent && spaceUnit === null && !/^\s/u.test((evidence?.parts ?? line.parts)[0]?.text ?? ''))
          addIssue(page, `行${index + 1}: 字下げの空白量が未解決`);
        if (
          appendix &&
          appendixPartyOrigin !== undefined &&
          !documentPlacement &&
          !alignedIndent &&
          line.x0 > appendixPartyOrigin + line.height * 0.65 &&
          !/^\s/u.test(parts[0]?.text ?? '') &&
          spaceUnit !== null
        ) {
          const apSpace = spaceText(line.x0 - appendixPartyOrigin, spaceUnit);
          if (apSpace)
            parts.unshift({
              text: apSpace,
              underline: false,
              page: page.number,
              line: index + 1,
              origin: 'geometry',
              x0: appendixPartyOrigin,
              x1: line.x0,
            });
        }
        if (alignedIndent && !documentPlacement && !/^\s/u.test(parts[0]?.text ?? '')) {
          const space = resolveAlignedIndentSpace({
            page,
            prevPhysPage: pageIndex > 0 ? pages[pageIndex - 1] : undefined,
            line,
            index,
            text,
            previous,
            samePageNext,
            disposition,
            namingRow,
            placementStart,
            lineDocumentMarginProved,
            baseMargin,
            spaceUnit,
            placementUnit,
            measuredPitch,
            pitches,
            sourceLeading,
            terminalRows,
            terminalNaming,
          });
          if (space)
            parts.unshift({
              text: space,
              underline: false,
              page: page.number,
              line: index + 1,
              origin: 'geometry',
              x0: baseMargin,
              x1: line.x0,
            });
        }
        const compatibleNamingPageWrap =
          naming &&
          !!previous &&
          !!previousPage &&
          previousPage !== page &&
          page.number === previousPage.number + 1 &&
          Math.abs(page.width - previousPage.width) <= 1 &&
          Math.abs(page.height - previousPage.height) <= 1 &&
          !previousPage.image &&
          !page.image &&
          !previousPage.blank &&
          !page.blank &&
          !previousPage.physicalTables?.length &&
          !page.physicalTables?.length &&
          successors.get(previous)?.line === line &&
          previous.y >= previousPage.height * 0.7 &&
          line.y <= page.height * 0.3 &&
          closedNaming.has(line);
        const namingWrap =
          naming && (previousPage === page || compatibleNamingPageWrap)
            ? printedNamingWrap(
                previous,
                line,
                previousPage === page ? right : previousRight,
                namingEvidence,
                compatibleNamingPageWrap,
                closedNaming.has(line),
              )
            : null;
        if ((startsNaming || naming) && !namingWrap && !/^\s/u.test(text) && spaceUnit !== null) {
          const space = spaceText(line.x0 - margin, spaceUnit);
          if (space)
            parts.unshift({
              text: space,
              underline: false,
              page: page.number,
              line: index + 1,
              origin: 'geometry',
              x0: margin,
              x1: line.x0,
            });
        }
        if (ordinaryRegion && ordinaryPage(page) && !page.image && !page.tablePreview && !page.referenceTables?.length)
          markPrintedIndent(parts, line, run, spaceUnit);
        // A completed same-column row is not positive proof of a printed wrap.
        // Retain its physical break without inferring a new leading-space placement.
        const terminalBoundary =
          !disposition &&
          !naming &&
          !compoundWrap &&
          !completedWrap &&
          !appendix &&
          !!previous &&
          !!region &&
          !namingRows.has(previous) &&
          !namingRows.has(line) &&
          (sameLeft(previous, line) || line.x0 < previous.x0 - line.height * 0.2) &&
          endsSentence(previous, line) &&
          /[。．！？.!?]$/u.test(lineText(previous).trimEnd()) &&
          successors.get(previous)?.line === line &&
          previousPage === page &&
          regions.get(previous) === region &&
          adjacentBody(previous, line);
        const provedCompoundPageWrap = compoundWrap && !!previous && successors.get(previous)?.line === line;
        const unprovedPageBoundary =
          !!previousPage && previousPage !== page && !crossPage && !provedCompoundPageWrap && !compatibleNamingPageWrap;
        const startsBlock =
          !last ||
          blockImageBetween ||
          !!last.centered ||
          tocStarts.has(line) ||
          placementStart ||
          terminalBoundary ||
          unprovedPageBoundary;
        const { latinSourceSpace, latinBoundary, unresolvedLatinBoundary } = resolveLatinLineJoin(
          previous,
          text,
          startsBlock,
          naming,
          tocStarts.has(line),
          placementStart,
          terminalBoundary,
        );
        if (unresolvedLatinBoundary) addIssue(page, `行${index + 1}: 英数文字の行境界未解決`);
        // The target row is proof of its immediate physical predecessor only, independent of the display setting.
        if (
          navigation &&
          bodyNumberedWraps.has(line) &&
          previousPage === page &&
          previous === page.lines[index - 1] &&
          previous?.kind === 'body' &&
          !latinBoundary &&
          page.issues.includes(columnWarning) &&
          page.issues
            .filter((issue) => issue.includes('読み順未解決') && issue !== columnWarning)
            .every((issue) => {
              const row = Number(/^行([1-9][0-9]*):/u.exec(issue)?.[1]);
              return Number.isSafeInteger(row) && row <= page.lines.length && row !== index && row !== index + 1;
            })
        )
          navigation.localWraps.add(line);
        if (
          navigation &&
          crossPage &&
          !startsBlock &&
          !unresolvedLatinBoundary &&
          previous &&
          previousPage &&
          navigationPage(previousPage) &&
          navigationPage(page)
        )
          navigation.pageWraps.set(previous, line);
        if (startsBlock) {
          result.push({ kind: 'paragraph', parts });
          blockAnchorX0 = line.x0;
          blockStartLine = line;
          blockNumbered = numbered(line);
          if (nestedBodyBlock || quotedBlockStart) {
            if (!nestedLevels.some((n) => sameLeft(n, line))) nestedLevels.push(line);
          } else if ((numbered(line) && line.x0 <= lineDocumentMargin + indentEm * 2) || layout.subheadingBoundary) {
            nestedLevels = [];
          }
          if (valueColumnX !== undefined && Math.abs(line.x0 - valueColumnX) > line.height * 0.2)
            valueColumnX = undefined;
        } else {
          const prev = previous;
          if (
            prev &&
            line.x0 > prev.x0 + line.height * 3 &&
            (/^(?:引用文献|参考文献)[0-9０-９A-Za-zＡ-Ｚａ-ｚ]+[：:]\S/u.test(lineText(prev)) ||
              prev.parts.some(
                (p) =>
                  (p.origin === 'geometry' || p.origin === 'glyph') &&
                  !p.text.trim() &&
                  p.x0 > prev.x0 &&
                  p.x1 - p.x0 >= line.height * 1.5 &&
                  Math.abs(p.x1 - line.x0) <= line.height * 0.2,
              ))
          )
            valueColumnX = line.x0;
          if (naming)
            last.parts.push(
              (restoration.paragraph ? namingWrap : null) ?? {
                text: '\n',
                underline: false,
                page: page.number,
                line: index + 1,
                origin: 'line-break',
              },
            );
          if (layout.inQuoteLatinWrap && previous) {
            const qSpace = (run && spaceUnit !== null ? sourceIndent(run, previous.x0, line, spaceUnit) : null) ?? '　';
            last.parts.push({
              text: qSpace,
              underline: false,
              page: page.number,
              line: index + 1,
              origin: 'line-break',
            });
          } else if (latinSourceSpace)
            last.parts.push({ text: ' ', underline: false, page: page.number, line: index + 1, origin: 'line-break' });
          else if (unresolvedLatinBoundary)
            last.parts.push({ text: '\n', underline: false, page: page.number, line: index + 1, origin: 'line-break' });
          last.parts.push(...parts);
        }
        naming = (naming || startsNaming) && !/[）)]\s*$/u.test(text);
      }
      previous = line;
      previousPage = page;
      previousRight = regions.get(line)?.ordinary ? regions.get(line)!.right : right;
    }
  }
  if (navigation) {
    const start = navigationSectionEntry(pages[0], regions, namingRows, omissions);
    if (start) navigation.judgmentStarts.add(start);
  }
  return projectRestorationBlocks(result, pages, partyEvidence, restoration);
}
