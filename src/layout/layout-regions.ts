import {
  type Page,
  type Line,
  type NumberedLine,
  numberedRow,
  lineText,
  unsupportedPage,
  patentLabel,
  adjacentBody,
  sameLeft,
  bracketSameLeft,
  endsSentence,
  compoundNumber,
  spaceText,
  hasSeparatedColumns,
  type BodyRegion,
  type SourceLeadingSpaces,
  type ImageBands,
  columnWarning,
} from '../pdf/core-types.js';
import { ordinaryPage } from './front-matter.js';
import {
  closesOpenParenthesis,
  parenthesizedSubheading,
  quotedNumbered,
  quotedIndented,
  compatiblePageEdge,
} from './page-boundaries.js';

export {
  leadingItem,
  indentUnit,
  centeredTitle,
  ordinaryPage,
  clearWrapRow,
  documentOrigin,
  frontMatterRows,
  frontMatterIndents,
  alignedPartyRows,
  sourceIndent,
  markPrintedIndent,
  framedTitleWraps,
  frontMatterWraps,
} from './front-matter.js';
export {
  parenthesizedSubheading,
  quotedNumbered,
  quotedIndented,
  type PhysicalRow,
  physicalSuccessors,
  contentsStarts,
  beginsNaming,
  returnsToBodyLeft,
  hangingShift,
  printedLabelEnd,
  nestedKana,
  compatiblePageEdge,
  standaloneAppendixLabel,
  ordinaryPageWraps,
  judicialRole,
  signatureTableTransition,
  terminalNamingRows,
  appendixOrigins,
} from './page-boundaries.js';

/** A lexical label is not by itself an enumeration: prove its physical role. */
export function numberedLines(pages: Page[], imageGroups: ReadonlyMap<Page, Line[][]>): NumberedLine {
  const proved = new Set<Line>();
  for (const page of pages) {
    const groups =
      imageGroups.get(page)?.filter((rows) => numberedRow.test(lineText(rows[0]))) ??
      (unsupportedPage(page) ? [] : [page.lines.filter((l) => l.kind !== 'footer')]);
    for (const rows of groups) {
      const right = Math.max(0, ...rows.filter((l) => l.kind === 'body').map((l) => l.x1));
      const candidates = rows.filter((line, i) => {
        if (line.kind !== 'body' || !patentLabel(line)) return false;
        const prior = rows[i - 1];
        return (
          !adjacentBody(prior, line) ||
          !sameLeft(prior, line) ||
          endsSentence(prior, line) ||
          right - prior.x1 > prior.height * 2 ||
          patentLabel(prior) === patentLabel(line)
        );
      });
      const anchors = candidates.filter((line) => {
        const next = rows[rows.indexOf(line) + 1];
        return (
          !!next &&
          adjacentBody(line, next) &&
          next.y > line.y &&
          next.x0 - line.x0 >= line.height * 0.65 &&
          next.x0 - line.x0 <= line.height * 3.15 &&
          !patentLabel(next) &&
          !numberedRow.test(lineText(next)) &&
          line.x1 - line.x0 >= line.height * 8 &&
          right - line.x1 <= line.height * 2 &&
          !endsSentence(line, next)
        );
      });
      for (const line of candidates) {
        const prior = rows[rows.indexOf(line) - 1];
        if (
          anchors.includes(line) ||
          (prior &&
            anchors.some(
              (a) =>
                a !== line &&
                patentLabel(a) === patentLabel(line) &&
                sameLeft(a, line) &&
                Math.abs(a.height - line.height) <= line.height * 0.05,
            ) &&
            (endsSentence(prior, line) ||
              prior.x0 > line.x0 + line.height * 0.65 ||
              right - prior.x1 > prior.height * 2 ||
              patentLabel(prior) === patentLabel(line)))
        )
          proved.add(line);
      }
      for (const [i, line] of rows.entries()) {
        if (
          line.kind !== 'body' ||
          line.parts[0]?.origin !== 'inline-image' ||
          !line.parts.some((p) => p.origin === 'extracted' && p.text.trim())
        )
          continue;
        const next = rows[i + 1],
          after = rows[i + 2];
        if (
          !next ||
          !adjacentBody(line, next) ||
          next.y <= line.y ||
          next.x0 - line.x0 < line.height * 0.65 ||
          next.x0 - line.x0 > line.height * 3 ||
          numberedRow.test(lineText(next)) ||
          line.x1 - line.x0 < line.height * 8 ||
          right - line.x1 > line.height * 2 ||
          endsSentence(line, next)
        )
          continue;
        const corroborated =
          (!!after &&
            adjacentBody(next, after) &&
            after.y > next.y &&
            sameLeft(next, after) &&
            !numberedRow.test(lineText(after))) ||
          (endsSentence(next) &&
            right - next.x1 > next.height * 2 &&
            (!after || after.x0 <= line.x0 + line.height * 0.2));
        if (corroborated) proved.add(line);
      }
    }
  }
  return (line) => numberedRow.test(lineText(line)) || proved.has(line);
}
export function paragraphLayout(
  line: Line,
  before: Line | undefined,
  after: Line | undefined,
  margin: number,
  right: number,
  mode: 'ordinary' | 'numbered-disposition' | 'independent',
  spaceUnit: number | null,
  numbered: NumberedLine,
  terminalHanging: boolean,
  inHangingBlock = false,
  afterReturnsToLine = false,
) {
  const ordinaryBody = mode === 'ordinary';
  const offset = line.x0 - margin,
    em = line.height,
    indentEm = spaceUnit !== null && spaceUnit >= em * 0.5 && spaceUnit < em ? spaceUnit : em,
    text = lineText(line);
  const fullBefore = !!before && before.x1 - before.x0 >= before.height * 8 && right - before.x1 <= before.height * 2;
  const katakanaWordWrap =
    ordinaryBody &&
    !!before &&
    fullBefore &&
    !endsSentence(before, line) &&
    /[ァ-ヶー]$/u.test(lineText(before).trimEnd()) &&
    /^[ァ-ヶ] (?=\S)/u.test(text);
  const sameListFamily =
    !!before &&
    numbered(before) &&
    sameLeft(before, line) &&
    ((/^[一二三四五六七八九十百〇]+[ \u3000]/u.test(lineText(before)) &&
      /^[一二三四五六七八九十百〇]+[ \u3000]/u.test(text)) ||
      (/^[0-9０-９]+[ \u3000]/u.test(lineText(before)) && /^[0-9０-９]+[ \u3000]/u.test(text)));
  const numberBoundary =
    !katakanaWordWrap &&
    numbered(line) &&
    (mode === 'numbered-disposition' ||
      sameListFamily ||
      (ordinaryBody &&
        (offset >= indentEm * 0.65 ||
          !before ||
          !fullBefore ||
          endsSentence(before, line) ||
          sameListFamily ||
          (!!patentLabel(line) && patentLabel(before) === patentLabel(line) && sameLeft(before, line)) ||
          (line.x0 < before.x0 - em * 0.65 &&
            right - line.x1 > em * 2 &&
            /[」』]$/u.test(lineText(before).trimEnd())))));
  const bracketFieldLabel =
    ordinaryBody &&
    /^【[^】\s]{1,14}】\S/u.test(text) &&
    !!before &&
    (!fullBefore || endsSentence(before, line) || line.x0 < before.x0 - em * 0.65);
  const subheadingBoundary =
    bracketFieldLabel ||
    (ordinaryBody &&
      parenthesizedSubheading(line, after, right) &&
      (!before || !fullBefore || endsSentence(before, line) || /[）)]$/u.test(lineText(before).trimEnd())));
  const local =
    ordinaryBody &&
    before &&
    after &&
    sameLeft(before, after) &&
    endsSentence(before, line) &&
    line.x0 - before.x0 >= indentEm * 0.65 &&
    line.x0 - before.x0 <= em * 3.15
      ? before.x0
      : undefined;
  const shift = before ? line.x0 - before.x0 : 0;
  let beforeTextX0 = before ? before.x0 : 0;
  if (before && /^\s/u.test(lineText(before))) {
    for (const p of before.parts) {
      if (p.text.trim()) break;
      if ('x1' in p && Number.isFinite(p.x1)) beforeTextX0 = Math.max(beforeTextX0, p.x1);
    }
  }
  const textShift = before ? line.x0 - beforeTextX0 : 0;
  const returnsLeft =
    !inHangingBlock &&
    textShift >= -em * 3.15 &&
    (textShift <= -indentEm * 0.65 ||
      (ordinaryBody &&
        textShift <= -indentEm * 0.55 &&
        ((!!after && sameLeft(after, line) && !numbered(after)) || right - line.x1 > em * 2)));
  const bulletHead = (l: Line) => /^[「『]?[・〇○●]/u.test(lineText(l).trimStart());
  const shallowDispositionHang =
    !!before &&
    !!after &&
    shift >= indentEm * 0.45 &&
    shift < indentEm * 0.65 &&
    ((mode === 'numbered-disposition' && numbered(before) && numbered(after) && sameLeft(after, before)) ||
      (ordinaryBody &&
        (numbered(before) || bulletHead(before)) &&
        !bulletHead(line) &&
        (sameLeft(after, line) ||
          (right - line.x1 > em * 2 &&
            ((numbered(after) && after.x0 <= before.x0 + em * 0.2) ||
              (bulletHead(before) && bulletHead(after) && sameLeft(after, before)))))));
  const quoteOpenHang =
    ordinaryBody &&
    !!before &&
    ((/^[「『]/u.test(lineText(before)) && !/[」』]$/u.test(lineText(before).trimEnd())) ||
      (/^[（(]/u.test(lineText(before)) && !/[）)]$/u.test(lineText(before).trimEnd()))) &&
    shift >= indentEm * 0.65 &&
    shift <= em * 1.5 &&
    !!after &&
    sameLeft(after, line);
  const bulletHang =
    ordinaryBody &&
    !!before &&
    !!after &&
    bulletHead(before) &&
    !bulletHead(line) &&
    shift >= indentEm * 0.65 &&
    shift <= em * 2.5 &&
    (sameLeft(after, line) ||
      (right - line.x1 > em * 2 &&
        (bulletHead(after) || (endsSentence(line, after) && !numbered(after) && after.x0 > line.x0 + em * 0.2))));
  const bulletParenTail =
    ordinaryBody &&
    !!before &&
    bulletHead(before) &&
    !bulletHead(line) &&
    shift >= indentEm * 0.45 &&
    shift < indentEm * 0.65 &&
    closesOpenParenthesis(before, line) &&
    right - line.x1 > em * 2 &&
    (!after || after.x0 <= before.x0 + em * 0.2);
  const hanging =
    shallowDispositionHang ||
    bulletParenTail ||
    bulletHang ||
    (!!before &&
      !!after &&
      shift >= indentEm * 0.65 &&
      shift <= em * 3.15 &&
      ((parenthesizedSubheading(before, line, right) && closesOpenParenthesis(before, line)) ||
        ((numbered(before) || (ordinaryBody && quotedNumbered(before))) &&
          (sameLeft(after, line) ||
            (sameLeft(after, before) && numbered(after)) ||
            (compoundNumber.test(lineText(before)) && numbered(after) && after.x0 < line.x0) ||
            (quotedNumbered(before) && numbered(after) && after.x0 < line.x0 - em * 0.2) ||
            (numbered(after) && after.x0 < before.x0) ||
            (ordinaryBody &&
              ((closesOpenParenthesis(before, line) &&
                after.x0 < line.x0 - em * 0.2 &&
                /^[（(]/u.test(lineText(after).trimStart())) ||
                (endsSentence(line, after) &&
                  !numbered(after) &&
                  (after.x0 > line.x0 + em * 0.2 || (right - line.x1 > em * 2 && after.x0 > before.x0 + em * 0.2)) &&
                  /^[「『]/u.test(lineText(after).trimStart())) ||
                (!endsSentence(line, after) &&
                  right - line.x1 > em * 2 &&
                  numbered(after) &&
                  (after.x0 < line.x0 - em * 0.2 ||
                    (after.x0 > before.x0 + em * 0.65 && after.x0 <= line.x0 + em * 0.5))) ||
                (right - line.x1 > em * 2 &&
                  after.x0 < line.x0 - em * 0.2 &&
                  parenthesizedSubheading(after, undefined, right)) ||
                (afterReturnsToLine &&
                  !numbered(after) &&
                  right - line.x1 > em * 2 &&
                  right - after.x1 <= em * 2 &&
                  after.x0 - line.x0 >= em * 0.65 &&
                  after.x0 - line.x0 <= em * 1.5) ||
                (Math.abs(after.x0 - line.x0 - shift) <= em * 0.2 &&
                  ((right - line.x1 > em * 2 && right - after.x1 <= em * 2) ||
                    endsSentence(line, after) ||
                    closesOpenParenthesis(before, line))))))) ||
        quoteOpenHang ||
        (ordinaryBody &&
          quotedIndented(before) &&
          shift <= em * 1.5 &&
          (sameLeft(after, line) ||
            (afterReturnsToLine &&
              !numbered(after) &&
              right - line.x1 > em * 2 &&
              right - after.x1 <= em * 2 &&
              after.x0 - line.x0 >= em * 0.65 &&
              after.x0 - line.x0 <= em * 1.5)))));
  const classOrBiblioHang =
    ordinaryBody &&
    !!before &&
    !endsSentence(before, line) &&
    !numbered(line) &&
    !subheadingBoundary &&
    !/^\s/u.test(text) &&
    before.x1 - before.x0 >= before.height * 8 &&
    ((/^第[0-9０-９一二三四五六七八九十〇]+類[ \u3000]+\S/u.test(lineText(before)) &&
      right - before.x1 <= before.height * 2 &&
      shift >= em * 3 &&
      shift <= em * 5.5 &&
      !!after &&
      sameLeft(after, line)) ||
      (/^(?:引用文献|参考文献)[0-9０-９A-Za-zＡ-Ｚａ-ｚ]+[：:]\S/u.test(lineText(before)) &&
        right - before.x1 <= before.height * 3.5 &&
        shift >= em * 3 &&
        shift <= em * 8 &&
        !!after &&
        sameLeft(after, line)));
  const latinWordWrap =
    ordinaryBody &&
    !!before &&
    !numberBoundary &&
    !subheadingBoundary &&
    sameLeft(before, line) &&
    !endsSentence(before, line) &&
    !/^\s/u.test(text) &&
    before.x1 - before.x0 >= before.height * 8 &&
    right - before.x1 > before.height * 2 &&
    right - before.x1 <= before.height * 9 &&
    /[，,A-Za-z0-9]$/u.test(lineText(before).trimEnd()) &&
    /^[A-Za-z0-9._:/?&=%#-]{12,}/u.test(text) &&
    !/^https?:\/\//u.test(text);
  const labelValueHang =
    classOrBiblioHang ||
    latinWordWrap ||
    (ordinaryBody &&
      !!before &&
      fullBefore &&
      !endsSentence(before, line) &&
      !numbered(line) &&
      !/^\s/u.test(text) &&
      line.x0 > before.x0 + em * 3 &&
      before.parts.some(
        (p) =>
          (p.origin === 'geometry' || p.origin === 'glyph') &&
          !p.text.trim() &&
          p.x0 > before.x0 &&
          p.x1 - p.x0 >= em * 1.5 &&
          Math.abs(p.x1 - line.x0) <= em * 0.2,
      ));
  const inQuoteLatinWrap = (() => {
    if (
      !ordinaryBody ||
      !before ||
      !fullBefore ||
      endsSentence(before, line) ||
      numbered(line) ||
      !/[A-Za-zＡ-Ｚａ-ｚ]$/u.test(lineText(before).trimEnd()) ||
      !/^[A-Za-zＡ-Ｚａ-ｚ]/u.test(text) ||
      !/[」』]/u.test(text) ||
      shift < indentEm * 0.65 ||
      shift > em * 1.5 ||
      !after ||
      !sameLeft(after, before)
    )
      return false;
    let depth = 0;
    for (const c of lineText(before)) {
      if (c === '「' || c === '『') depth++;
      else if (c === '」' || c === '』') depth = Math.max(0, depth - 1);
    }
    return depth > 0;
  })();
  const citationTail =
    ordinaryBody &&
    !!before &&
    fullBefore &&
    bracketSameLeft(before, line) &&
    /[」』]$/u.test(lineText(before).trimEnd()) &&
    /^[（(](?:【[^】]+】(?:[、，・～〜\-]【[^】]+】)*|[0-9０-９～〜\-－、，・]+頁(?:[。．・、，][^（）()\n]{0,20})?)[）)]$/u.test(
      text.trim(),
    );
  const quotedHeadingPrior =
    ordinaryBody && !!before && /^[「『](?:《[^》]+》|【[^】]+】|＜[^＞]+＞)$/u.test(lineText(before).trim());
  const overflowParenTail =
    ordinaryBody &&
    !!before &&
    numbered(before) &&
    (!numbered(line) || /^[（(][0-9０-９]+[）)][）)]$/u.test(text.trim())) &&
    !subheadingBoundary &&
    !/^\s/u.test(text) &&
    !endsSentence(before, line) &&
    closesOpenParenthesis(before, line) &&
    right - line.x1 > em * 2 &&
    line.x0 <= before.x0 + em * 0.2 &&
    before.x1 + (line.x1 - line.x0) > right - em * 0.5;
  const continued =
    overflowParenTail ||
    inQuoteLatinWrap ||
    citationTail ||
    labelValueHang ||
    (!!before &&
      !quotedHeadingPrior &&
      !numberBoundary &&
      !subheadingBoundary &&
      local === undefined &&
      !/^\s/u.test(text) &&
      fullBefore &&
      !endsSentence(before, line) &&
      (bracketSameLeft(before, line) ||
        (!numbered(before) &&
          shift > 0 &&
          shift <= em * 0.3 &&
          ((!!after && sameLeft(after, line)) || /[」』](?:[（(][^（）()\n]{1,40}[）)])*$/u.test(text.trimEnd()))) ||
        returnsLeft ||
        hanging ||
        terminalHanging));
  // Numbered disposition uses the boundary evidence, not the deeper ordinary-body indent rule.
  const hierarchyIndent = ordinaryBody && numberBoundary;
  const indentOrigin = hierarchyIndent ? margin : (local ?? margin);
  const width = line.x0 - indentOrigin;
  const paragraphStart =
    !continued && (numberBoundary || subheadingBoundary || local !== undefined || offset >= indentEm * 0.65);
  // A deep numbered row is independent evidence of a hierarchy level. An unquantifiable
  // placement stays an independent row; never manufacture its whitespace.
  const nestedParagraph =
    ordinaryBody &&
    before &&
    after &&
    !numbered(line) &&
    numbered(after) &&
    shift >= em * 0.65 &&
    shift <= em * 3.15 &&
    after.x0 < before.x0 &&
    (endsSentence(before, line) || /[）)]$/u.test(lineText(before).trimEnd())) &&
    Math.abs(before.x0 - after.x0 - shift) <= em * 0.2;
  const eligible =
    paragraphStart && width >= indentEm * 0.65 && (width <= em * 3.15 || hierarchyIndent || nestedParagraph);
  const indentText = eligible && spaceUnit !== null ? spaceText(width, spaceUnit) : null;
  return {
    paragraphStart,
    subheadingBoundary,
    inQuoteLatinWrap,
    indentOrigin,
    indentText,
    unresolvedIndent: eligible && (width <= em * 3.15 || spaceUnit === null) && indentText === null,
  };
}
/** Physical image clearance is shared by label and prose recognition. */
export function imageTextGroups(
  pages: Page[],
  namingRows: ReadonlySet<Line>,
  imageBands: ImageBands,
): Map<Page, Line[][]> {
  const result = new Map<Page, Line[][]>();
  for (const page of pages) {
    const bands = imageBands.get(page.number);
    if (
      !page.image ||
      !bands?.length ||
      page.issues.includes(columnWarning) ||
      page.physicalTables?.length ||
      page.issues.some((s) => /非横書き|罫線付きの表・格子構造/u.test(s))
    )
      continue;
    const groups: Line[][] = [];
    let rows: Line[] = [];
    const finish = () => {
      if (rows.length) groups.push(rows);
      rows = [];
    };
    const first = page.number === 1 ? page.lines.findIndex((l) => l.kind === 'heading') : -1;
    for (const [i, line] of page.lines.entries()) {
      if (line.kind === 'footer') continue;
      if (
        line.kind !== 'body' ||
        i < first ||
        namingRows.has(line) ||
        !lineText(line).trim() ||
        hasSeparatedColumns(page, line) ||
        bands.some((b) => line.y + line.height >= b.y0 && line.y - line.height <= b.y1)
      ) {
        finish();
        continue;
      }
      const prior = rows.at(-1);
      if (
        prior &&
        (!adjacentBody(prior, line) || line.y <= prior.y || bands.some((b) => b.y0 < line.y && b.y1 > prior.y))
      )
        finish();
      rows.push(line);
    }
    finish();
    result.set(page, groups);
  }
  return result;
}
/** Layout scopes follow headings, not PDF page boundaries. On a column-warning
 * page, independent numbered sections with no separated row remain usable;
 * unresolved rows and their containing section are never ordinary prose. */
/** A standalone opinion announcement and its actual numbered prose distinguish
 * the following body from the disposition. The printed row remains unchanged. */
function beginsOpinionBody(page: Page, index: number, numbered: NumberedLine): boolean {
  const [prior, line, first, next, third] = page.lines.slice(index - 1, index + 4);
  if (
    !prior ||
    !line ||
    !first ||
    !next ||
    !/^裁判官.+の(?:補足|追加反対|反対)?意見は[、，]?次のとおりである。$/u.test(lineText(line).trim())
  )
    return false;
  const right = Math.max(...page.lines.filter((l) => l.kind === 'body').map((l) => l.x1));
  const laterPair =
    !!third &&
    adjacentBody(next, third) &&
    next.y < third.y &&
    sameLeft(next, third) &&
    !numbered(third) &&
    !endsSentence(next, third) &&
    Math.abs(next.height - third.height) <= next.height * 0.05 &&
    next.x1 - next.x0 >= next.height * 8 &&
    right - next.x1 <= next.height * 2;
  return (
    adjacentBody(prior, line) &&
    adjacentBody(line, first) &&
    adjacentBody(first, next) &&
    prior.y < line.y &&
    line.y < first.y &&
    first.y < next.y &&
    endsSentence(prior, line) &&
    right - prior.x1 > prior.height * 2 &&
    right - line.x1 > line.height * 2 &&
    numbered(first) &&
    !numbered(next) &&
    (!endsSentence(first, next) || laterPair) &&
    first.x1 - first.x0 >= first.height * 8 &&
    right - first.x1 <= first.height * 2 &&
    sameLeft(first, line) &&
    first.x0 - next.x0 >= first.height * 0.65 &&
    first.x0 - next.x0 <= first.height * 3
  );
}
/** Localize a warning to its actual path envelopes, never suppress the warning. */
function clearGridBody(
  page: Page,
  rows: Line[],
  continuations: Line[],
  disposition: boolean,
  separated: ReadonlySet<Line>,
): boolean {
  if (
    disposition ||
    continuations.length < 2 ||
    !page.paths.length ||
    page.image ||
    page.blank ||
    page.physicalTables?.length ||
    page.issues.some((s) => /画像描画|非横書き/u.test(s)) ||
    !page.issues.some((s) => /罫線付きの表・格子構造/u.test(s)) ||
    rows.some((l) => separated.has(l))
  )
    return false;
  const top = Math.min(...rows.map((l) => l.y - l.height)),
    bottom = Math.max(...rows.map((l) => l.y + l.height));
  if (
    page.issues.includes(columnWarning) &&
    (separated.size < 2 || ![...separated].every((l) => l.y < top || l.y - l.height > bottom))
  )
    return false;
  return page.paths.every(
    (p) => [p.x0, p.x1, p.y0, p.y1].every(Number.isFinite) && p.y0 <= p.y1 && (p.y1 < top || p.y0 > bottom),
  );
}
/** A terminal row before a different numbered section can have its own local
 * body scope when the predecessor's actual continuation column is repeated. */
function leadingBodyTail(
  page: Page,
  line: Line,
  priorPage: Page | undefined,
  section: number,
  regions: ReadonlyMap<Line, BodyRegion>,
  numbered: NumberedLine,
  namingRows: ReadonlySet<Line>,
  separated: ReadonlySet<Line>,
  sourceLeading: SourceLeadingSpaces,
): BodyRegion | undefined {
  if (
    !priorPage ||
    !ordinaryPage(priorPage) ||
    unsupportedPage(page) ||
    page.image ||
    page.blank ||
    numbered(line) ||
    separated.has(line) ||
    page.lines.find((l) => l.kind !== 'footer') !== line ||
    sourceLeading.get(page.number)?.has(page.lines.indexOf(line) + 1) ||
    /^\s/u.test(lineText(line))
  )
    return undefined;
  const heading = page.lines[page.lines.indexOf(line) + 1],
    before = priorPage.lines.filter((l) => l.kind !== 'footer').at(-1),
    region = before && regions.get(before);
  if (
    !heading ||
    !before ||
    !region?.ordinary ||
    region.disposition ||
    region.section !== section ||
    !compatiblePageEdge(priorPage, before, { page, line }, namingRows) ||
    !adjacentBody(line, heading) ||
    heading.y <= line.y ||
    !endsSentence(line, heading) ||
    region.right - line.x1 <= line.height * 2 ||
    !(
      (numbered(heading) &&
        !separated.has(heading) &&
        heading.x0 <= line.x0 + line.height * 0.2 &&
        region.right - heading.x1 > heading.height * 2) ||
      (!!page.blockImages?.length &&
        sameLeft(line, heading) &&
        /^【(?:図|表|写真|別図)[0-9０-９一二三四五六七八九十〇A-Za-zＡ-Ｚａ-ｚ]+】/u.test(lineText(heading).trim()))
    ) ||
    endsSentence(before, line) ||
    before.x1 - before.x0 < before.height * 8 ||
    region.right - before.x1 > before.height * 2
  )
    return undefined;
  const witnesses = region.peers.filter((row, i) => {
    const next = region.peers[i + 1];
    return (
      !!next &&
      row !== before &&
      priorPage.lines[priorPage.lines.indexOf(row) + 1] === next &&
      adjacentBody(row, next) &&
      next.y > row.y &&
      Math.abs(next.height - line.height) <= line.height * 0.05 &&
      sameLeft(next, line) &&
      !numbered(next) &&
      !endsSentence(row, next) &&
      row.x1 - row.x0 >= row.height * 8 &&
      region.right - row.x1 <= row.height * 2 &&
      !/^\s/u.test(lineText(next)) &&
      !sourceLeading.get(priorPage.number)?.has(priorPage.lines.indexOf(next) + 1)
    );
  });
  return witnesses.length >= 2
    ? { right: region.right, ordinary: true, section, disposition: false, peers: [line], leadingTail: true }
    : undefined;
}
export function bodyRegions(
  pages: Page[],
  namingRows: ReadonlySet<Line>,
  numbered: NumberedLine,
  imageGroups: ReadonlyMap<Page, Line[][]>,
  sourceLeading: SourceLeadingSpaces,
): Map<Line, BodyRegion> {
  const result = new Map<Line, BodyRegion>();
  let disposition = false,
    section = 0;
  const main = new Map<number, { rows: Line[]; regions: BodyRegion[] }>();
  for (const [pageIndex, page] of pages.entries()) {
    const first = page.number === 1 ? page.lines.findIndex((l) => l.kind === 'heading') : -1;
    const separated = new Set(page.lines.filter((l) => l.kind === 'body' && hasSeparatedColumns(page, l)));
    const uncertain = page.issues.includes(columnWarning),
      localized = uncertain && separated.size >= 2,
      frontOnlyColumnWarning =
        page.number === 1 && first >= 0 && localized && ![...separated].some((l) => page.lines.indexOf(l) > first);
    const provedTables = [...(page.physicalTables ?? []), ...(page.referenceTables ?? [])].filter(
      (t) => Array.isArray(t.xs) && t.xs.length >= 2 && Array.isArray(t.ys) && t.ys.length >= 2,
    );
    const inProvedTable = (l: Line) =>
      provedTables.some(
        (t) =>
          l.y >= t.ys[0] - 0.5 &&
          l.y - l.height <= t.ys.at(-1)! + 0.5 &&
          l.x1 >= t.xs[0] - 0.5 &&
          l.x0 <= t.xs.at(-1)! + 0.5,
      );
    const groups = imageGroups.get(page),
      scope = new Map(groups?.flatMap((group) => group.map((line) => [line, group] as const)) ?? []);
    let rows: Line[] = [];
    const finish = () => {
      if (!rows.length) return;
      const right = Math.max(...rows.map((l) => l.x1));
      const continuations = rows.filter((line, i) => {
        const next = rows[i + 1];
        if (
          !next ||
          !adjacentBody(line, next) ||
          line.x1 - line.x0 < line.height * 8 ||
          right - line.x1 > line.height * 2 ||
          endsSentence(line, next) ||
          numbered(next)
        )
          return false;
        const dx = Math.abs(line.x0 - next.x0);
        if (dx <= line.height * 0.2 || (dx >= line.height * 0.65 && dx <= line.height * 3)) return true;
        return (
          next.x0 > line.x0 + line.height * 3 &&
          line.parts.some(
            (p) =>
              (p.origin === 'geometry' || p.origin === 'glyph') &&
              !p.text.trim() &&
              p.x0 > line.x0 &&
              p.x1 - p.x0 >= line.height * 1.5 &&
              Math.abs(p.x1 - next.x0) <= line.height * 0.2,
          )
        );
      });
      const prose = continuations.length > 0;
      const mixedProse = scope.has(rows[0]) && !disposition && numbered(rows[0]) && continuations.length >= 2;
      const ordinary =
        mixedProse ||
        clearGridBody(page, rows, continuations, disposition, separated) ||
        (!unsupportedPage(page) &&
          (!uncertain ||
            (localized && !rows.some((l) => separated.has(l)) && (disposition || prose || frontOnlyColumnWarning))));
      const tail =
        !ordinary && !disposition && localized && rows.length === 1
          ? leadingBodyTail(
              page,
              rows[0],
              pages[pageIndex - 1],
              section,
              result,
              numbered,
              namingRows,
              separated,
              sourceLeading,
            )
          : undefined;
      const region: BodyRegion = tail ?? { right, ordinary, section, disposition, peers: rows };
      for (const line of rows) result.set(line, region);
      if (disposition && ordinary) {
        const m = main.get(section) ?? { rows: [], regions: [] };
        m.rows.push(...rows);
        m.regions.push(region);
        main.set(section, m);
      }
      rows = [];
    };
    for (const [i, line] of page.lines.entries()) {
      if (line.kind === 'footer') continue;
      if (line.kind === 'heading') {
        finish();
        section++;
        disposition = lineText(line).replace(/\s/gu, '') === '主文';
        continue;
      }
      if (i < first || namingRows.has(line) || !lineText(line).trim()) {
        finish();
        continue;
      }
      if (disposition && !unsupportedPage(page) && !uncertain && beginsOpinionBody(page, i, numbered)) {
        finish();
        section++;
        disposition = false;
      }
      if (groups && rows.length && (!scope.has(line) || scope.get(line) !== scope.get(rows[rows.length - 1]))) finish();
      if (
        rows.length &&
        page.blockImages?.some((img) => {
          const prevNum = page.lines.indexOf(rows[rows.length - 1]) + 1;
          return prevNum <= img.afterLine && img.afterLine < i + 1;
        })
      )
        finish();
      if (rows.length && provedTables.length && inProvedTable(rows[rows.length - 1]) !== inProvedTable(line)) finish();
      if (
        localized &&
        !frontOnlyColumnWarning &&
        !disposition &&
        (numbered(line) || (rows.length > 0 && separated.has(rows[rows.length - 1]) !== separated.has(line)))
      )
        finish();
      rows.push(line);
    }
    finish();
  }
  for (const { rows, regions } of main.values()) {
    const right = Math.max(...rows.map((l) => l.x1));
    for (const region of regions) {
      region.right = right;
      region.peers = rows;
    }
  }
  return result;
}
