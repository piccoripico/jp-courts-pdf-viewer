import {
  type Page,
  type Line,
  type NumberedLine,
  numberedRow,
  lineText,
  unsupportedPage,
  adjacentBody,
  sameLeft,
  bracketSameLeft,
  endsSentence,
  hasSeparatedColumns,
  type BodyRegion,
  isolatedSpaceGap,
  type SourceLeadingSpaces,
  median,
  namingStart,
  columnWarning,
  SECTION_HEADING_RE,
  STANDALONE_APPENDIX_RE,
} from '../pdf/core-types.js';
import { ordinaryPage, clearWrapRow, sourceIndent } from './front-matter.js';

// Parentheses opened by the label row and closed by its short continuation are
// structural evidence; a close in isolation is not a sentence terminator.
export function closesOpenParenthesis(before: Line, line: Line): boolean {
  const stack: string[] = [];
  const consume = (text: string) => {
    for (const c of text) {
      if (c === '（' || c === '(') stack.push(c === '（' ? '）' : ')');
      else if (c === '）' || c === ')') {
        if (stack.pop() !== c) return false;
      }
    }
    return true;
  };
  return (
    consume(lineText(before)) &&
    stack.length > 0 &&
    consume(lineText(line)) &&
    stack.length === 0 &&
    /[）)]$/u.test(lineText(line).trimEnd())
  );
}
export function parenthesizedSubheading(line: Line, after: Line | undefined, right: number): boolean {
  const text = lineText(line),
    trimmed = text.trimEnd(),
    em = line.height;
  if (/^\s/u.test(text) || numberedRow.test(text) || !/^[（(〔【＜《]/u.test(text)) return false;
  const bracketPairs = new Map([
    ['（', '）'],
    ['(', ')'],
    ['〔', '〕'],
    ['【', '】'],
    ['＜', '＞'],
    ['《', '》'],
  ]);
  const closeBracket = bracketPairs.get(Array.from(trimmed)[0] ?? '');
  if (closeBracket && trimmed.endsWith(closeBracket) && !/[。．]/u.test(trimmed) && right - line.x1 > em * 2) {
    const stack: string[] = [];
    let ok = true;
    const chars = Array.from(trimmed);
    for (const [i, c] of chars.entries()) {
      const closing = bracketPairs.get(c);
      if (closing) stack.push(closing);
      else if (c === '）' || c === ')' || c === '〕' || c === '】' || c === '＞' || c === '》') {
        if (stack.pop() !== c || (!stack.length && i !== chars.length - 1)) {
          ok = false;
          break;
        }
      }
    }
    if (ok && !stack.length) return true;
  }
  if (!/^[（(]/u.test(text)) return false;
  return (
    !!after &&
    adjacentBody(line, after) &&
    after.y > line.y &&
    after.x0 - line.x0 >= em * 0.65 &&
    after.x0 - line.x0 <= em * 3.15 &&
    closesOpenParenthesis(line, after) &&
    line.x1 - line.x0 >= em * 8 &&
    right - line.x1 <= em * 2 &&
    right - after.x1 > em * 2
  );
}
/** Matches ordinary-body rows that open a quotation directly with a numbered item marker. */
export function quotedNumbered(line: Line): boolean {
  const text = lineText(line);
  return /^「/u.test(text) && numberedRow.test(text.slice(1));
}
/** Matches ordinary-body rows that open a hanging quotation with an indented first paragraph. */
export function quotedIndented(line: Line): boolean {
  return /^[「『][ \u3000]+(?=\S)/u.test(lineText(line));
}
export type PhysicalRow = { page: Page; line: Line };
// Only proven print footers are transparent. Headings, empty physical rows and
// unsupported pages are not skipped when finding the next physical body row.
export function physicalSuccessors(pages: Page[]): Map<Line, PhysicalRow> {
  const result = new Map<Line, PhysicalRow>();
  let previous: Line | undefined;
  for (const page of pages)
    for (const line of page.lines) {
      if (line.kind === 'footer') continue;
      if (previous) result.set(previous, { page, line });
      previous = line;
    }
  return result;
}
/** Contents entries end at witnessed right-aligned print ordinals, not at a
 * numbered-row pattern. Only a bounded series following an explicit title is eligible. */
export function contentsStarts(pages: Page[]): { starts: Set<Line>; entries: Set<Line> } {
  const rows = pages.flatMap((page) =>
    page.lines.filter((line) => line.kind !== 'footer' && lineText(line).trim()).map((line) => ({ page, line })),
  );
  const starts = new Set<Line>(),
    entries = new Set<Line>();
  const leader = (line: Line) =>
    lineText(line)
      .trimEnd()
      .match(/[.．]{3,}\s*([0-9]{1,5})$/u);
  const ordinal = (line: Line) =>
    lineText(line)
      .trimEnd()
      .match(/[^0-9０-９]([0-9]{1,5})$/u);
  const eligible = ({ page, line }: PhysicalRow) =>
    line.kind === 'body' &&
    !page.image &&
    !page.blank &&
    !page.physicalTables?.length &&
    !page.referenceTables?.length &&
    !page.tablePreview &&
    line.height > 0 &&
    Number.isFinite(line.x0 + line.x1 + line.y + line.height);
  for (let i = 0; i < rows.length; i++) {
    const title = rows[i];
    if (!eligible(title) || !/^(?:目次|【目次】)$/u.test(lineText(title.line).replace(/\s/gu, ''))) continue;
    const first = rows[i + 1];
    if (!first || !eligible(first) || !leader(first.line)) continue;
    const aligned = (line: Line) =>
      Math.abs(line.x1 - first.line.x1) <= first.line.height * 0.05 &&
      Math.abs(line.height - first.line.height) <= first.line.height * 0.05;
    const ends: number[] = [];
    let prior = Number(leader(first.line)![1]),
      last = i;
    for (let j = i + 1; j < rows.length; j++) {
      const row = rows[j],
        before = rows[j - 1];
      if (
        j - last > 4 ||
        !eligible(row) ||
        Math.abs(row.page.width - title.page.width) > 1 ||
        Math.abs(row.page.height - title.page.height) > 1 ||
        Math.abs(row.line.height - first.line.height) > first.line.height * 0.05 ||
        (row.page === before.page ? row.line.y <= before.line.y : row.page.number !== before.page.number + 1)
      )
        break;
      const m = leader(row.line);
      if (!m || !aligned(row.line)) continue;
      const n = Number(m[1]);
      if (n < prior || n < 1) break;
      ends.push(j);
      last = j;
      prior = n;
    }
    if (ends.length < 3) continue;
    starts.add(first.line);
    entries.add(first.line);
    for (let k = 0; k < ends.length; k++) {
      const end = ends[k],
        next = ends[k + 1];
      if (rows[end + 1]) {
        starts.add(rows[end + 1].line);
        if (next !== undefined) entries.add(rows[end + 1].line);
      }
      if (next === undefined) continue;
      const low = Number(leader(rows[end].line)![1]),
        high = Number(leader(rows[next].line)![1]);
      for (let j = end + 1; j < next; j++) {
        const line = rows[j].line,
          m = ordinal(line);
        if (m && aligned(line) && Number(m[1]) >= low && Number(m[1]) <= high && rows[j + 1]) {
          starts.add(rows[j + 1].line);
          entries.add(rows[j + 1].line);
        }
      }
    }
    i = last;
  }
  return { starts, entries };
}
export function beginsNaming(line: Line): boolean {
  return /^[（(]裁判(?:長)?裁判官/u.test(lineText(line).replace(/\s/gu, ''));
}
/** A complete previous paragraph establishes the left edge to which a first
 * inset line can return after a physical page break. */
export function returnsToBodyLeft(
  page: Page,
  line: Line,
  after: Line,
  regions: ReadonlyMap<Line, BodyRegion>,
  numbered: NumberedLine,
): boolean {
  const prior = page.lines[page.lines.indexOf(line) - 1],
    shift = prior ? line.x0 - prior.x0 : 0;
  const title = page.lines[page.lines.indexOf(line) - 2];
  const region = regions.get(line);
  const shortClausePrior =
    !!prior &&
    !!region &&
    region.right - prior.x1 > prior.height * 2 &&
    /[、，]$/u.test(lineText(prior).trimEnd()) &&
    page.lines.some((r, k) => {
      const nxt = page.lines[k + 1];
      return (
        r !== line &&
        !!nxt &&
        regions.get(r) === region &&
        regions.get(nxt) === region &&
        adjacentBody(r, nxt) &&
        nxt.y > r.y &&
        sameLeft(r, line) &&
        sameLeft(nxt, after) &&
        !numbered(r) &&
        !numbered(nxt) &&
        !endsSentence(r, nxt) &&
        r.x1 - r.x0 >= r.height * 8 &&
        region.right - r.x1 <= r.height * 2
      );
    });
  const completed =
    !!prior &&
    (endsSentence(prior, line) ||
      shortClausePrior ||
      (adjacentBody(title, prior) &&
        (numbered(title) || /^[（(]/u.test(lineText(title))) &&
        regions.get(title) === regions.get(prior) &&
        closesOpenParenthesis(title, prior)));
  const returnDist = line.x0 - after.x0;
  return (
    adjacentBody(prior, line) &&
    line.y > prior.y &&
    regions.get(prior) === regions.get(line) &&
    ((sameLeft(prior, after) && shift >= line.height * 0.65 && shift <= line.height * 3) ||
      (shortClausePrior &&
        sameLeft(prior, line) &&
        returnDist >= line.height * 0.65 &&
        returnDist <= line.height * 3)) &&
    completed &&
    !numbered(line) &&
    !/^\s/u.test(lineText(line))
  );
}
// The same directed relation proves the next-page wrap and supplies its row as
// lookahead for the preceding page's hanging-indent decision. No synthetic y.
/** A non-numbered row may occupy the hanging column of a numbered row only
 * when the physical successor confirms the column or the end of that section. */
export function hangingShift(before: Line, line: Line, numbered: NumberedLine): boolean {
  const dx = line.x0 - before.x0;
  return (
    numbered(before) &&
    !numbered(line) &&
    !/^\s/u.test(lineText(line)) &&
    dx >= line.height * 0.65 &&
    dx <= line.height * 3
  );
}
/** Number-end placement is evidence from three physically adjacent raw items. */
export function printedLabelEnd(page: Page, line: Line, pattern: RegExp): number | null {
  const [label, space, body] = line.parts;
  if (
    label?.origin !== 'extracted' ||
    !pattern.test(label.text) ||
    space?.origin !== 'geometry' ||
    space.item === undefined ||
    space.text.trim() ||
    body?.origin !== 'extracted' ||
    label.item + 1 !== space.item ||
    space.item + 1 !== body.item
  )
    return null;
  const a = page.raw[label.item],
    b = page.raw[space.item],
    c = page.raw[body.item];
  if (
    !a ||
    !b ||
    !c ||
    label.start !== 0 ||
    label.end !== a.text.length ||
    label.text !== a.text ||
    body.start !== 0 ||
    c.text.slice(0, body.end) !== body.text ||
    isolatedSpaceGap(a, b, c) === null ||
    Math.abs(a.x - line.x0) > 0.05 ||
    Math.abs(a.y - line.y) > 0.05 ||
    Math.abs(space.x0 - b.x) > 0.05 ||
    Math.abs(space.x1 - c.x) > 0.05
  )
    return null;
  return a.x + a.width;
}
const numericHeading = /^[0-9０-９一二三四五六七八九十百〇]+$/u;
export const nestedKana = /^[ア-ンｱ-ﾝ](?:\([ア-ンｱ-ﾝ]\)|（[ア-ンｱ-ﾝ]）)$/u;
function closesNumberedHeading(
  page: Page,
  before: Line,
  following: Page,
  line: Line,
  after: Line | undefined,
  right: number,
): boolean {
  const edge = printedLabelEnd(page, before, numericHeading),
    em = line.height;
  return (
    edge !== null &&
    !!after &&
    clearWrapRow(page, before, page.lines.indexOf(before)) &&
    clearWrapRow(following, line, following.lines.indexOf(line)) &&
    clearWrapRow(following, after, following.lines.indexOf(after)) &&
    Math.abs(edge - line.x0) <= em * 0.2 &&
    closesOpenParenthesis(before, line) &&
    right - line.x1 > em * 2 &&
    right - after.x1 > em * 2 &&
    adjacentBody(line, after) &&
    after.y > line.y &&
    after.x0 > line.x0 + em * 0.2 &&
    after.x0 - before.x0 <= em * 3 &&
    /^[ \u3000]*(?:\([0-9０-９]+\)|（[0-9０-９]+）)[ \u3000]+(?=\S)/u.test(lineText(after))
  );
}
function nextHangingColumn(
  before: Line,
  line: Line,
  after: Line | undefined,
  right: number,
  numbered: NumberedLine,
  afterReturnsToLine = false,
  afterReturnsLeft = false,
): boolean {
  const shift = line.x0 - before.x0,
    em = line.height;
  return (
    !!after &&
    adjacentBody(line, after) &&
    after.y > line.y &&
    ((sameLeft(line, after) && !numbered(after)) ||
      (numbered(after) && after.x0 <= before.x0 + em * 0.2) ||
      (afterReturnsToLine &&
        !numbered(after) &&
        right - line.x1 > em * 2 &&
        right - after.x1 <= em * 2 &&
        after.x0 - line.x0 >= em * 0.65 &&
        after.x0 - line.x0 <= em * 1.5) ||
      (afterReturnsLeft &&
        !numbered(after) &&
        !endsSentence(line, after) &&
        right - line.x1 > em * 2 &&
        right - after.x1 <= em * 2 &&
        after.x0 > before.x0 + em * 0.65 &&
        after.x0 - before.x0 <= em * 3 &&
        (() => {
          let d = 0;
          for (const ch of lineText(before)) {
            if (ch === '（' || ch === '(') d++;
            else if (ch === '）' || ch === ')') d = Math.max(0, d - 1);
          }
          if (d <= 0) return false;
          for (const ch of lineText(line)) {
            if (ch === '（' || ch === '(') d++;
            else if (ch === '）' || ch === ')') d = Math.max(0, d - 1);
          }
          return d === 0;
        })()) ||
      (endsSentence(line, after) && right - line.x1 > em * 2 && numbered(after) && sameLeft(line, after)) ||
      (endsSentence(line, after) &&
        !numbered(after) &&
        (Math.abs(after.x0 - line.x0 - shift) <= em * 0.2 ||
          (after.x0 > line.x0 + em * 0.2 && /^[「『]/u.test(lineText(after).trimStart())))))
  );
}
export function compatiblePageEdge(page: Page, line: Line, next: PhysicalRow, namingRows: ReadonlySet<Line>): boolean {
  const { page: following, line: after } = next;
  if (
    following.number !== page.number + 1 ||
    page.blank ||
    following.blank ||
    page.image ||
    following.image ||
    line.kind !== 'body' ||
    after.kind !== 'body' ||
    !lineText(line).trim() ||
    !lineText(after).trim() ||
    namingRows.has(line) ||
    namingRows.has(after) ||
    Math.abs(page.width - following.width) > 1 ||
    Math.abs(page.height - following.height) > 1 ||
    line.y < page.height * 0.8 ||
    after.y > following.height * 0.2 ||
    Math.abs(line.height - after.height) > after.height * 0.05
  )
    return false;
  const lineNum = page.lines.indexOf(line) + 1,
    afterNum = following.lines.indexOf(after) + 1;
  return (
    !page.blockImages?.some((img) => img.afterLine >= lineNum) &&
    !following.blockImages?.some((img) => img.afterLine < afterNum)
  );
}
function adjacentBodyPages(
  page: Page,
  line: Line,
  next: PhysicalRow,
  namingRows: ReadonlySet<Line>,
  regions: ReadonlyMap<Line, BodyRegion>,
): boolean {
  const before = regions.get(line),
    after = regions.get(next.line);
  return (
    before?.ordinary === true &&
    after?.ordinary === true &&
    before.section === after.section &&
    compatiblePageEdge(page, line, next, namingRows)
  );
}
export function standaloneAppendixLabel(line: Line): boolean {
  return STANDALONE_APPENDIX_RE.test(lineText(line).replace(/\s/gu, ''));
}
/** A distinct sibling's actual return, not the magnitude of a conjectured indent. */
function structuralPageReturns(
  pages: Page[],
  successors: ReadonlyMap<Line, PhysicalRow>,
  namingRows: ReadonlySet<Line>,
  regions: ReadonlyMap<Line, BodyRegion>,
  numbered: NumberedLine,
  sourceLeading: SourceLeadingSpaces,
  appendices: ReadonlySet<Line>,
): Set<Line> {
  const scopes = new Map<Line, number>();
  let scope = 0,
    priorPage: Page | undefined;
  for (const page of pages) {
    if (
      !priorPage ||
      page.number !== priorPage.number + 1 ||
      Math.abs(page.width - priorPage.width) > 1 ||
      Math.abs(page.height - priorPage.height) > 1
    )
      scope++;
    priorPage = page;
    if (page.blank || page.image) {
      scope++;
      continue;
    }
    const firstHead = page.number === 1 ? page.lines.findIndex((l) => l.kind === 'heading') : -1;
    const frontOnlyWarn =
      page.number === 1 &&
      firstHead >= 0 &&
      page.issues.includes(columnWarning) &&
      !unsupportedPage(page) &&
      page.lines.filter((l, idx) => idx < firstHead && l.kind === 'body' && hasSeparatedColumns(page, l)).length >= 2 &&
      !page.lines.some((l, idx) => idx > firstHead && l.kind === 'body' && hasSeparatedColumns(page, l));
    const safePage = ordinaryPage(page) || frontOnlyWarn;
    let body = false;
    for (const line of page.lines) {
      if (line.kind === 'footer') continue;
      if (appendices.has(line) || standaloneAppendixLabel(line)) {
        scope++;
        continue;
      }
      const region = regions.get(line);
      if (
        line.kind !== 'body' ||
        !lineText(line).trim() ||
        !region?.ordinary ||
        region.disposition ||
        (!safePage && !region.leadingTail) ||
        namingRows.has(line) ||
        hasSeparatedColumns(page, line)
      ) {
        scope++;
        continue;
      }
      scopes.set(line, scope);
      body = true;
    }
    if (!body) scope++;
  }
  const token = (line: Line) => numberedRow.exec(lineText(line))?.[0].trim().normalize('NFKC');
  const family = (value: string) =>
    value
      .replace(/[0-9一二三四五六七八九十百〇]+/gu, '#')
      .replace(/[ア-ン]/gu, 'カ')
      .replace(/[A-Za-z]/gu, 'A');
  const full = (line: Line) =>
    line.x1 - line.x0 >= line.height * 8 && regions.get(line)!.right - line.x1 <= line.height * 2;
  const context = (page: Page, line: Line) => {
    const prior = page.lines[page.lines.indexOf(line) - 1],
      label = token(line);
    if (
      !adjacentBody(prior, line) ||
      line.y <= prior.y ||
      scopes.get(prior) !== scopes.get(line) ||
      regions.get(prior) !== regions.get(line)
    )
      return null;
    const subHead = parenthesizedSubheading(prior, undefined, regions.get(prior)!.right);
    const numHead = token(prior);
    const heading = numHead ?? (subHead ? lineText(prior).trim().normalize('NFKC') : undefined),
      shortPrior = !full(prior),
      shortHeading = !!heading && shortPrior;
    if (label && (endsSentence(prior, line) || shortPrior))
      return { token: label, family: family(label), heading: null };
    if (!numbered(line) && shortHeading) {
      const fam = numHead
        ? family(numHead)
        : heading!.startsWith('(')
          ? '(#)'
          : heading!.startsWith('〔')
            ? '〔#〕'
            : heading!.startsWith('【')
              ? '【#】'
              : family(heading!);
      return { token: heading!, family: fam, heading: prior };
    }
    return null;
  };
  const candidates = pages.flatMap((page) =>
    page.lines.flatMap((line) => {
      const next = successors.get(line),
        id = scopes.get(line);
      if (!next || id === undefined || id !== scopes.get(next.line)) return [];
      const after = next.line,
        index = next.page.lines.indexOf(after),
        label = context(page, line),
        shift = line.x0 - after.x0;
      if (
        !label ||
        shift < line.height * 0.65 ||
        (label.heading && shift > line.height * 3) ||
        !full(line) ||
        endsSentence(line, after) ||
        numbered(after) ||
        /^\s/u.test(lineText(after)) ||
        sourceLeading.get(next.page.number)?.has(index + 1)
      )
        return [];
      if (next.page === page) {
        if (!adjacentBody(line, after) || after.y <= line.y || regions.get(line) !== regions.get(after)) return [];
      } else if (!adjacentBodyPages(page, line, next, namingRows, regions)) return [];
      return [{ page, line, next, id, label }];
    }),
  );
  const witnesses = candidates.filter((c) => c.next.page === c.page);
  return new Set(
    candidates
      .filter(
        (c) =>
          c.next.page !== c.page &&
          witnesses.some(
            (w) =>
              w.id === c.id &&
              w.label.family === c.label.family &&
              w.label.token !== c.label.token &&
              Math.abs(w.line.height - c.line.height) <= c.line.height * 0.05 &&
              sameLeft(w.line, c.line) &&
              sameLeft(w.next.line, c.next.line) &&
              Math.abs(regions.get(w.line)!.right - regions.get(c.line)!.right) <= c.line.height * 2 &&
              (w.label.heading && c.label.heading
                ? sameLeft(w.label.heading, c.label.heading)
                : !w.label.heading && !c.label.heading),
          ),
      )
      .map((c) => c.line),
  );
}
function continuesAcrossPage(
  page: Page,
  line: Line,
  right: number,
  next: PhysicalRow,
  namingRows: ReadonlySet<Line>,
  regions: ReadonlyMap<Line, BodyRegion>,
  numbered: NumberedLine,
  sourceLeading: SourceLeadingSpaces,
  structuralReturn: boolean,
  paragraph: boolean,
): boolean {
  const { page: following, line: after } = next,
    text = lineText(after);
  const index = following.lines.indexOf(after),
    successor = following.lines[index + 1];
  const printedLeading = sourceLeading.get(following.number)?.has(index + 1);
  const run = sourceLeading.get(page.number)?.get(page.lines.indexOf(line) + 1);
  const fullAdvances = run ? run.advances.filter((a) => a >= line.height * 0.85 && a <= line.height * 1.15) : [];
  const unit = run ? (fullAdvances.length ? median(fullAdvances) : median(run.advances)) : undefined;
  const runUnit =
    unit !== undefined && unit >= line.height * 0.9 && unit <= line.height * 1.1
      ? unit
      : run?.advances.every((a) => a >= line.height * 0.45 && a <= line.height * 1.1)
        ? line.height
        : undefined;
  const samePageDeepReturn =
    line.x0 - after.x0 > line.height * 3 &&
    line.x0 - after.x0 <= line.height * 7 &&
    page.lines.some((r, k) => {
      const nxt = page.lines[k + 1];
      return (
        r !== line &&
        !!nxt &&
        adjacentBody(r, nxt) &&
        nxt.y > r.y &&
        sameLeft(nxt, after) &&
        r.x0 - nxt.x0 >= line.height * 0.65 &&
        r.x0 - nxt.x0 <= line.height * 7 &&
        !numbered(nxt) &&
        !endsSentence(r, nxt)
      );
    });
  const printedReturn =
    !printedLeading &&
    run !== undefined &&
    runUnit !== undefined &&
    line.x0 - after.x0 >= line.height * 0.65 &&
    (line.x0 - after.x0 <= line.height * 3 || samePageDeepReturn) &&
    !!sourceIndent(run, after.x0, line, runUnit);
  const followingRight = regions.get(after)?.right ?? right;
  const afterNext = following.lines[index + 2];
  const afterReturnsToLine =
    !!successor &&
    !!afterNext &&
    adjacentBody(successor, afterNext) &&
    afterNext.y > successor.y &&
    regions.get(afterNext) === regions.get(after) &&
    !numbered(afterNext) &&
    sameLeft(afterNext, after);
  const afterReturnsLeft =
    !!successor &&
    !!afterNext &&
    adjacentBody(successor, afterNext) &&
    afterNext.y > successor.y &&
    regions.get(afterNext) === regions.get(after) &&
    !numbered(afterNext) &&
    successor.x0 - afterNext.x0 >= after.height * 0.65 &&
    successor.x0 - afterNext.x0 <= after.height * 3;
  const hanging =
    !printedLeading &&
    hangingShift(line, after, numbered) &&
    (nextHangingColumn(line, after, successor, followingRight, numbered, afterReturnsToLine, afterReturnsLeft) ||
      (paragraph && closesNumberedHeading(page, line, following, after, successor, right))) &&
    regions.get(after) === regions.get(successor);
  const crossCitationTail =
    sameLeft(line, after) &&
    /[」』]$/u.test(lineText(line).trimEnd()) &&
    /^[（(](?:【[^】]+】(?:[、，・～〜\-]【[^】]+】)*|[0-9０-９～〜\-－、，・]+頁(?:[。．・、，][^（）()\n]{0,20})?)[）)]$/u.test(
      text.trim(),
    );
  const afterNext2 = following.lines[index + 3];
  const completedCrossPageHanging =
    paragraph &&
    !printedLeading &&
    endsSentence(line, after) &&
    hangingShift(line, after, numbered) &&
    !!successor &&
    adjacentBody(after, successor) &&
    successor.y > after.y &&
    regions.get(successor) === regions.get(after) &&
    numbered(successor) &&
    sameLeft(successor, line) &&
    successor.x1 - successor.x0 >= successor.height * 8 &&
    followingRight - successor.x1 <= successor.height * 2 &&
    afterReturnsToLine &&
    !!afterNext &&
    !!afterNext2 &&
    adjacentBody(afterNext, afterNext2) &&
    afterNext2.y > afterNext.y &&
    regions.get(afterNext2) === regions.get(after) &&
    !numbered(afterNext2) &&
    sameLeft(afterNext2, after);
  const completedCrossPageSameLeft = (() => {
    if (
      !paragraph ||
      printedLeading ||
      !endsSentence(line, after) ||
      !sameLeft(line, after) ||
      numbered(line) ||
      numbered(after) ||
      /^\s/u.test(text) ||
      !successor ||
      !adjacentBody(after, successor) ||
      successor.y <= after.y ||
      regions.get(successor) !== regions.get(after) ||
      !sameLeft(after, successor) ||
      numbered(successor)
    )
      return false;
    const reg = regions.get(line);
    if (!reg?.ordinary || reg.disposition) return false;
    let indentReturns = 0,
      colWraps = 0;
    for (let j = 1; j < page.lines.length; j++) {
      const x = page.lines[j - 1],
        y = page.lines[j];
      if (
        regions.get(x) !== reg ||
        regions.get(y) !== reg ||
        !adjacentBody(x, y) ||
        y.y <= x.y ||
        !sameLeft(y, line) ||
        Math.abs(y.height - line.height) > line.height * 0.05 ||
        x.x1 - x.x0 < x.height * 8 ||
        reg.right - x.x1 > x.height * 2 ||
        endsSentence(x, y) ||
        numbered(y) ||
        /^\s/u.test(lineText(y))
      )
        continue;
      if (sameLeft(x, line) && !numbered(x)) colWraps++;
      if (x.x0 - y.x0 >= line.height * 0.65 && x.x0 - y.x0 <= line.height * 3) indentReturns++;
    }
    return colWraps >= 2 && indentReturns >= 2;
  })();
  return (
    adjacentBodyPages(page, line, next, namingRows, regions) &&
    line.x1 - line.x0 >= line.height * 8 &&
    right - line.x1 <= line.height * 2 &&
    (crossCitationTail ||
      completedCrossPageHanging ||
      completedCrossPageSameLeft ||
      ((bracketSameLeft(line, after) ||
        (!numbered(line) &&
          after.x0 - line.x0 > 0 &&
          after.x0 - line.x0 <= line.height * 0.3 &&
          ((!!successor && sameLeft(after, successor)) ||
            /[」』](?:[（(][^（）()\n]{1,40}[）)])*$/u.test(text.trimEnd()))) ||
        (!printedLeading && returnsToBodyLeft(page, line, after, regions, numbered)) ||
        hanging ||
        structuralReturn ||
        printedReturn) &&
        !endsSentence(line, after) &&
        !numbered(after) &&
        !/^\s/u.test(text)))
  );
}
/** Compute the ordinary directed page-wrap evidence once for all consumers. */
export function ordinaryPageWraps(
  pages: Page[],
  successors: ReadonlyMap<Line, PhysicalRow>,
  namingRows: ReadonlySet<Line>,
  regions: ReadonlyMap<Line, BodyRegion>,
  numbered: NumberedLine,
  sourceLeading: SourceLeadingSpaces,
  appendices: ReadonlySet<Line>,
  paragraph: boolean,
): Map<Line, PhysicalRow> {
  const wraps = new Map<Line, PhysicalRow>(),
    structural = structuralPageReturns(pages, successors, namingRows, regions, numbered, sourceLeading, appendices);
  for (const page of pages)
    for (const line of page.lines) {
      const next = successors.get(line),
        region = regions.get(line);
      if (
        next &&
        next.page !== page &&
        region?.ordinary &&
        !region.disposition &&
        continuesAcrossPage(
          page,
          line,
          region.right,
          next,
          namingRows,
          regions,
          numbered,
          sourceLeading,
          structural.has(line),
          paragraph,
        )
      )
        wraps.set(line, next);
    }
  return wraps;
}
export const judicialRole = (line: Line) => /^裁判(?:長裁判)?官/u.test(lineText(line).replace(/\s/gu, ''));
// Confirm the terminal signature across the whole document, not merely one page.
function endsWithSignature(previous: Page): boolean {
  const nonFooter = previous.lines.filter((line) => line.kind !== 'footer' && lineText(line).trim()),
    last = nonFooter.at(-1),
    prev = nonFooter.at(-2);
  return (
    !!last &&
    (judicialRole(last) ||
      (!!prev &&
        /^(?:裁判長裁判官|裁判官)$/u.test(lineText(prev).replace(/\s/gu, '')) &&
        /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}々ー]{2,12}$/u.test(lineText(last).replace(/\s/gu, ''))))
  );
}
export function signatureTableTransition(previous: Page, page: Page): boolean {
  const nonFooter = previous.lines.filter((line) => line.kind !== 'footer' && lineText(line).trim()),
    last = nonFooter.at(-1),
    prev = nonFooter.at(-2);
  const endsSignature =
    !!last &&
    (judicialRole(last) ||
      (!!prev &&
        /^(?:裁判長裁判官|裁判官)$/u.test(lineText(prev).replace(/\s/gu, '')) &&
        /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}々ー]{2,12}$/u.test(
          lineText(last).replace(/\s/gu, ''),
        )));
  return (
    page.number === previous.number + 1 &&
    endsSignature &&
    page.issues.some((s) => s.includes('格子構造')) &&
    (Math.abs(page.width - previous.width) > 1 || Math.abs(page.height - previous.height) > 1)
  );
}
export function terminalNamingRows(pages: Page[]): Set<Line> {
  // A separately ruled or standalone appendix does not belong to the signature sequence.
  const boundary = pages.findIndex((page, i) => {
    if (i <= 0) return false;
    if (signatureTableTransition(pages[i - 1], page)) return true;
    const first = page.lines.find((line) => line.kind !== 'footer' && lineText(line).trim());
    return (
      page.number === pages[i - 1].number + 1 &&
      !!first &&
      standaloneAppendixLabel(first) &&
      endsWithSignature(pages[i - 1])
    );
  });
  const body = boundary < 0 ? pages : pages.slice(0, boundary);
  const lines = body.flatMap((p) => p.lines),
    start = namingStart(lines);
  if (start < 0) return new Set();
  const first = body.findIndex((p) => p.lines.includes(lines[start]));
  const tail = body.slice(first),
    base = tail[0];
  if (
    tail.some(
      (p, i) =>
        p.number !== base.number + i ||
        Math.abs(p.width - base.width) > 1 ||
        Math.abs(p.height - base.height) > 1 ||
        p.physicalTables?.length ||
        p.image,
    )
  )
    return new Set();
  return new Set(lines.slice(start).filter((l) => l.kind !== 'footer' && lineText(l).trim()));
}
/** Prove independent left-origin per appendix segment from >=2 aligned 第N headings.
 * Never inherits the main judgment origin. */
export function appendixOrigins(pages: Page[], appendices: ReadonlySet<Line>): Map<Line, { page: Page; x: number }> {
  const result = new Map<Line, { page: Page; x: number }>();
  type Entry = { page: Page; line: Line };
  const segments: { startPage: Page; entries: Entry[] }[] = [];
  let current: { startPage: Page; entries: Entry[] } | undefined;
  for (const page of pages)
    for (const line of page.lines) {
      if (line.kind === 'footer' || !lineText(line).trim()) continue;
      const isTopOfPage = page.lines.find((l) => l.kind !== 'footer' && lineText(l).trim()) === line;
      if (appendices.has(line) || (current && isTopOfPage && standaloneAppendixLabel(line))) {
        current = { startPage: page, entries: [] };
        segments.push(current);
      }
      if (current) current.entries.push({ page, line });
    }
  for (const seg of segments) {
    const base = seg.startPage;
    if (unsupportedPage(base) || !ordinaryPage(base)) continue;
    const sameSize = (p: Page) =>
      Math.abs(p.width - base.width) <= 1 &&
      Math.abs(p.height - base.height) <= 1 &&
      !unsupportedPage(p) &&
      ordinaryPage(p);
    const matching = seg.entries.filter((e) => sameSize(e.page));
    const body = matching.filter((e) => e.line.kind === 'body' && !standaloneAppendixLabel(e.line)).map((e) => e.line);
    const sections = body.filter((l) => SECTION_HEADING_RE.test(lineText(l)));
    const firstLabel = seg.entries[0]?.line;
    if (
      sections.length >= 2 &&
      sections.every((l) => sameLeft(l, sections[0])) &&
      !body.some((l) => l.x0 < sections[0].x0 - l.height * 0.2)
    ) {
      const origin = { page: base, x: sections[0].x0 };
      for (const e of matching) result.set(e.line, origin);
    } else if (
      firstLabel &&
      standaloneAppendixLabel(firstLabel) &&
      !body.some((l) => l.x0 < firstLabel.x0 - l.height * 0.2) &&
      body.some((l) => sameLeft(l, firstLabel)) &&
      body.filter(
        (l) => /^[一二三四五六七八九十百〇]+[ \u3000]/u.test(lineText(l)) && l.x0 > firstLabel.x0 + l.height * 0.65,
      ).length >= 3
    ) {
      const origin = { page: base, x: firstLabel.x0 };
      for (const e of matching) result.set(e.line, origin);
    }
  }
  return result;
}
