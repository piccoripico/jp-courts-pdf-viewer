import {
  type Line,
  type Page,
  type SourceLeadingSpaces,
  median,
  type BodyRegion,
  type NumberedLine,
  type LabelColumns,
  lineText,
  unsupportedPage,
  columnWarning,
  hasSeparatedColumns,
  adjacentBody,
  endsSentence,
  compoundLabel,
  sameLeft,
  spaceText,
} from '../pdf/core-types.js';
import {
  type PhysicalRow,
  printedLabelEnd,
  nestedKana,
  clearWrapRow,
  sourceIndent,
  hangingShift,
  indentUnit,
  type documentOrigin,
  parenthesizedSubheading,
} from './layout-regions.js';
import { firstLineReturn } from './wrap-proofs.js';

export {
  judicialRoleLabel,
  nameOnly,
  appendixRows,
  type NamingEvidence,
  analyzeNamingLine,
  distributedPartyParts,
  printedNamingWrap,
  navigationPage,
  navigationSectionEntry,
} from './naming-evidence.js';
export {
  completedWraps,
  dispositionWraps,
  localParagraphIndent,
  parentheticWraps,
  numberedDispositionWraps,
  numberedBodyWraps,
} from './wrap-proofs.js';

function labelTextColumn(line: Line, end: number): number | null {
  let offset = 0;
  for (const part of line.parts) {
    offset += part.text.length;
    if (offset === end && part.origin === 'geometry' && !part.text.trim()) return part.x1;
  }
  return null;
}
/** Repeated original glyph advances prove print pitch, independent of indent classification. */
export function sourcePitch(page: Page, em: number, sourceLeading: SourceLeadingSpaces): number | null {
  const values = Array.from(sourceLeading.get(page.number)?.entries() ?? []).flatMap(([index, run]) =>
    Math.abs((page.lines[index - 1]?.height ?? 0) - em) <= em * 0.05
      ? run.advances.filter((a) => a >= em * 0.9 && a <= em * 1.1)
      : [],
  );
  const pitch = median(values);
  return values.length >= 3 && values.filter((v) => Math.abs(v - pitch) <= em * 0.02).length >= values.length * 0.75
    ? pitch
    : null;
}
/** Separate logical labels and their proved hanging rows from general indent inference. */
export function compoundLayout(
  pages: Page[],
  regions: ReadonlyMap<Line, BodyRegion>,
  numbered: NumberedLine,
  namingRows: ReadonlySet<Line>,
  appendices: ReadonlySet<Line>,
  sourceLeading: SourceLeadingSpaces,
  labelColumns: LabelColumns,
  paragraph: boolean,
) {
  type Row = PhysicalRow & { region: BodyRegion; index: number };
  const rows: PhysicalRow[] = [],
    safe = new Map<Line, Row>(),
    pageEnds = new Map<Page, Line>();
  let appendix = false;
  for (const page of pages)
    for (const [index, line] of page.lines.entries()) {
      if (line.kind === 'footer') continue;
      rows.push({ page, line });
      pageEnds.set(page, line);
      if (appendices.has(line)) appendix = true;
      const region = regions.get(line);
      if (
        !appendix &&
        region?.ordinary &&
        !region.disposition &&
        !namingRows.has(line) &&
        line.kind === 'body' &&
        lineText(line).trim() &&
        !page.image &&
        !page.blank &&
        !unsupportedPage(page) &&
        !page.issues.includes(columnWarning) &&
        !hasSeparatedColumns(page, line)
      )
        safe.set(line, { page, line, region, index });
    }
  const rowIndex = new Map(rows.map((r, i) => [r.line, i]));
  const peerRow = (r: Row, step: number) => safe.get(rows[rowIndex.get(r.line)! + step]?.line);
  const near = (a: Row, b: Row) =>
    Math.abs(a.line.height - b.line.height) <= b.line.height * 0.05 && a.region.section === b.region.section;
  const pageBreak = (a: Row, b: Row) =>
    b.page.number === a.page.number + 1 &&
    near(a, b) &&
    Math.abs(a.page.width - b.page.width) <= 1 &&
    Math.abs(a.page.height - b.page.height) <= 1 &&
    a.line.y >= a.page.height * 0.8 &&
    b.line.y <= b.page.height * 0.2;
  const adjacent = (a: Row, b: Row) =>
    near(a, b) &&
    (a.page === b.page
      ? a.region === b.region && adjacentBody(a.line, b.line) && b.line.y > a.line.y
      : pageBreak(a, b));
  const full = (r: Row) =>
    r.line.x1 - r.line.x0 >= r.line.height * 8 && r.region.right - r.line.x1 <= r.line.height * 2;
  const continuation = (a: Row, b: Row) =>
    adjacent(a, b) &&
    full(a) &&
    !endsSentence(a.line, b.line) &&
    !numbered(b.line) &&
    !compoundLabel(b.line) &&
    !/^\s/u.test(lineText(b.line)) &&
    !sourceLeading.get(b.page.number)?.has(b.index + 1);
  const labels = Array.from(safe.values()).flatMap((row) => {
    const label = compoundLabel(row.line);
    return label ? [{ row, label }] : [];
  });
  const anchors = labels.flatMap(({ row, label }) => {
    const prior = peerRow(row, -1),
      next = peerRow(row, 1);
    if (
      prior &&
      adjacent(prior, row) &&
      sameLeft(prior.line, row.line) &&
      full(prior) &&
      !endsSentence(prior.line, row.line)
    )
      return [];
    if (!next || !continuation(row, next)) return [];
    const shift = next.line.x0 - row.line.x0,
      em = row.line.height,
      column = label.glyphColumn
        ? labelColumns.get(row.page.number)?.get(row.index + 1)
        : labelTextColumn(row.line, label.end);
    const columnProved = column !== undefined && column !== null && Math.abs(column - next.line.x0) <= em * 0.2;
    if (shift < em * 0.65 || (label.glyphColumn && !columnProved) || (shift > em * 3 && (!label.deep || !columnProved)))
      return [];
    return [{ row, label, column: next.line.x0 }];
  });
  const sameScope = (a: Row, b: Row) => {
    if (!near(a, b)) return false;
    if (a.page === b.page) return a.region === b.region;
    const [first, second] = a.page.number < b.page.number ? [a, b] : [b, a];
    const last = pageEnds.get(first.page);
    if (!last) return false;
    const next = rows[rowIndex.get(last)! + 1],
      end = safe.get(last),
      start = safe.get(next?.line);
    return (
      !!end &&
      !!start &&
      start.page === second.page &&
      end.region === first.region &&
      start.region === second.region &&
      pageBreak(end, start)
    );
  };
  const proved = anchors.filter((a) =>
    anchors.some(
      (b) =>
        b !== a &&
        a.label.family === b.label.family &&
        a.label.token !== b.label.token &&
        Math.abs(a.column - b.column) <= a.row.line.height * 0.2 &&
        sameScope(a.row, b.row),
    ),
  );
  const starts = new Set<Line>(),
    wraps = new Set<Line>();
  for (const { row, column } of proved) {
    starts.add(row.line);
    let prior = row;
    for (
      let next = peerRow(prior, 1);
      next && continuation(prior, next) && Math.abs(next.line.x0 - column) <= next.line.height * 0.2;
      next = peerRow(prior, 1)
    ) {
      wraps.add(next.line);
      prior = next;
    }
  }
  // The printed end of a compound kana label can prove its immediate hanging row.
  if (paragraph)
    for (const row of safe.values()) {
      const edge = printedLabelEnd(row.page, row.line, nestedKana),
        prior = peerRow(row, -1),
        next = peerRow(row, 1),
        em = row.line.height;
      if (
        edge === null ||
        !next ||
        next.page !== row.page ||
        !clearWrapRow(row.page, row.line, row.index) ||
        !clearWrapRow(next.page, next.line, next.index) ||
        !continuation(row, next) ||
        Math.abs(edge - next.line.x0) > em * 0.2 ||
        next.line.x0 - row.line.x0 < em * 0.65 ||
        next.line.x0 - row.line.x0 > em * 3 ||
        (prior &&
          adjacent(prior, row) &&
          sameLeft(prior.line, row.line) &&
          full(prior) &&
          !endsSentence(prior.line, row.line))
      )
        continue;
      wraps.add(next.line);
    }
  // A source-proved bounded quotation supplies a literal hanging column for
  // its last label field. Only the existing safe same-page prose scope can
  // consume it; do not infer the label's semantic role.
  for (const row of safe.values()) {
    const column = labelColumns.get(row.page.number)?.get(row.index + 1);
    if (column === undefined || compoundLabel(row.line)) continue;
    const chain: Line[] = [];
    let prior = row;
    for (
      let next = peerRow(prior, 1);
      next && next.page === row.page && continuation(prior, next) && Math.abs(next.line.x0 - column) <= 0.05 + 1e-7;
      next = peerRow(prior, 1)
    ) {
      chain.push(next.line);
      prior = next;
      if (/[」』]$/u.test(lineText(next.line).trimEnd())) {
        for (const line of chain) wraps.add(line);
        break;
      }
    }
  }
  // An ordinary numeric label and an explicit quotation use the same printed
  // hanging column as a proved sibling. Only independently matched leading
  // glyph runs authorize this additional physical proof.
  const printed = Array.from(safe.values()).flatMap((row) => {
    const text = lineText(row.line),
      next = peerRow(row, 1),
      run = sourceLeading.get(row.page.number)?.get(row.index + 1),
      pitch = sourcePitch(row.page, row.line.height, sourceLeading);
    if (!run || pitch === null || !next || !continuation(row, next) || !sourceIndent(run, run.x0, row.line, pitch))
      return [];
    const quote = /^「/u.test(text),
      numeric = numbered(row.line) && /^[ \u3000]*(?:[0-9０-９]+)?[（(][0-9０-９]+[）)]/u.test(text);
    const dx = next.line.x0 - row.line.x0;
    if ((!quote && !numeric) || dx < row.line.height * 0.65 || dx > pitch * 3) return [];
    const prior = peerRow(row, -1);
    if (quote && (!prior || !adjacent(prior, row) || !endsSentence(prior.line, row.line))) return [];
    return [{ row, quote, numeric, column: next.line.x0 }];
  });
  for (const a of printed) {
    const sibling = printed.some(
      (b) =>
        b !== a &&
        a.quote === b.quote &&
        Math.abs(a.column - b.column) <= a.row.line.height * 0.2 &&
        sameScope(a.row, b.row),
    );
    const chain: Line[] = [];
    let prior = a.row;
    for (
      let next = peerRow(prior, 1);
      next && continuation(prior, next) && Math.abs(next.line.x0 - a.column) <= next.line.height * 0.2;
      next = peerRow(prior, 1)
    ) {
      chain.push(next.line);
      prior = next;
    }
    if (a.quote) {
      let depth = 0,
        valid = true;
      for (const c of [a.row.line, ...chain].map(lineText).join('')) {
        if (c === '「') depth++;
        if (c === '」' && --depth < 0) valid = false;
      }
      const closed = valid && depth === 0 && lineText(prior.line).trimEnd().endsWith('」');
      // A direct leading run and repeated column may establish a single
      // quotation without a second quotation at exactly the same depth.
      const pitch = sourcePitch(a.row.page, a.row.line.height, sourceLeading),
        text = lineText(a.row.line),
        shift = a.column - a.row.line.x0;
      const marks = /^「[ア-ンｱ-ﾝ][ \u3000]+(?=\S)/u.test(text) ? 2 : 1;
      const matched = chain.length >= 2 && pitch !== null && Math.abs(shift - pitch * marks) <= a.row.line.height * 0.2;
      const after = peerRow(prior, 1),
        nextRun = after && sourceLeading.get(after.page.number)?.get(after.index + 1);
      const distinct =
        valid &&
        depth > 0 &&
        !!after &&
        adjacent(prior, after) &&
        endsSentence(prior.line, after.line) &&
        !!nextRun &&
        pitch !== null &&
        !!sourceIndent(nextRun, nextRun.x0, after.line, pitch) &&
        after.line.x0 - prior.line.x0 >= a.row.line.height * 0.65;
      if (!((sibling && closed) || (matched && (closed || distinct)))) continue;
    } else if (!sibling) continue;
    starts.add(a.row.line);
    for (const line of chain) wraps.add(line);
  }
  // A terminal numbered continuation can be proved by the same printed
  // hanging column of two distinct, directly evidenced siblings. This does
  // not supply a missing leading-space run for the current numbered row.
  const numericItem = (line: Line) =>
    lineText(line)
      .match(/^[ \u3000]*[（(]([0-9０-９]+)[）)][ \u3000]+(?=\S)/u)?.[1]
      .normalize('NFKC');
  for (const row of safe.values()) {
    const token = numericItem(row.line),
      prior = peerRow(row, -1),
      next = peerRow(row, 1);
    if (
      !token ||
      sourceLeading.get(row.page.number)?.has(row.index + 1) ||
      !prior ||
      prior.page !== row.page ||
      !adjacent(prior, row) ||
      !endsSentence(prior.line, row.line) ||
      !next ||
      next.page !== row.page ||
      pageEnds.get(row.page) !== next.line ||
      !continuation(row, next) ||
      full(next) ||
      !endsSentence(next.line) ||
      !hangingShift(row.line, next.line, numbered)
    )
      continue;
    const siblings = new Set(
      printed
        .filter(
          (p) =>
            p.numeric &&
            p.row !== row &&
            p.row.page === row.page &&
            p.row.region === row.region &&
            sameLeft(p.row.line, row.line) &&
            near(p.row, row) &&
            Math.abs(p.column - next.line.x0) <= row.line.height * 0.2,
        )
        .map((p) => numericItem(p.row.line))
        .filter((t) => t !== undefined && t !== token),
    );
    if (siblings.size >= 2) wraps.add(next.line);
  }
  // A closed quotation with a parenthesized note can precede a separately
  // numbered heading. Require the physical heading/subitem hierarchy and a
  // balanced quotation in the same safe region; never broaden endsSentence.
  const closesNotedQuotation = (text: string) => /[。．！？.!?](?:（[^（）]+）|\([^()]+\))」$/u.test(text.trimEnd());
  const plainNumber = (line: Line) =>
    /^[ \u3000]*[0-9０-９一二三四五六七八九十百〇]+[ \u3000]+(?=\S)/u.test(lineText(line));
  for (const row of safe.values()) {
    const prior = peerRow(row, -1),
      next = peerRow(row, 1),
      sub = next && peerRow(next, 1),
      em = row.line.height;
    if (
      !plainNumber(row.line) ||
      !full(row) ||
      !prior ||
      !next ||
      !sub ||
      [prior, next, sub].some((r) => r.page !== row.page) ||
      !adjacent(prior, row) ||
      !adjacent(row, next) ||
      !adjacent(next, sub) ||
      !closesNotedQuotation(lineText(prior.line)) ||
      prior.line.x0 - row.line.x0 < em * 0.65 ||
      !continuation(row, next) ||
      full(next) ||
      !numericItem(sub.line) ||
      !hangingShift(row.line, next.line, numbered) ||
      !sameLeft(next.line, sub.line)
    )
      continue;
    const quote: Line[] = [];
    for (let q: Row | undefined = prior; q && q.page === row.page && q.line.x0 - row.line.x0 >= em * 0.65; ) {
      quote.unshift(q.line);
      if (/^「/u.test(lineText(q.line))) {
        const before = peerRow(q, -1),
          run = sourceLeading.get(q.page.number)?.get(q.index + 1),
          pitch = sourcePitch(q.page, q.line.height, sourceLeading);
        if (
          !before ||
          !adjacent(before, q) ||
          !endsSentence(before.line, q.line) ||
          !run ||
          pitch === null ||
          !sourceIndent(run, run.x0, q.line, pitch)
        )
          break;
        let outer = 0;
        for (const earlier of q.region.peers) {
          if (earlier === q.line) break;
          for (const c of lineText(earlier)) {
            if (c === '「') outer++;
            else if (c === '」') outer = Math.max(0, outer - 1);
          }
        }
        if (outer) break;
        let depth = 0,
          valid = true;
        const chars = Array.from(quote.map(lineText).join('').trimEnd());
        for (const [i, c] of chars.entries()) {
          if (c === '「') depth++;
          if (c === '」' && (--depth < 0 || (depth === 0 && i !== chars.length - 1))) {
            valid = false;
            break;
          }
        }
        if (valid && depth === 0 && quote.length >= 2) starts.add(row.line);
        break;
      }
      const before = peerRow(q, -1);
      q = before && adjacent(before, q) ? before : undefined;
    }
  }
  // A short item does not need to wrap; its physical position and an adjacent
  // proved sibling must nevertheless establish the same enumeration.
  for (const { row, label } of labels) {
    if (starts.has(row.line) || full(row)) continue;
    if (
      !proved.some(
        (p) =>
          p.label.family === label.family &&
          p.label.token !== label.token &&
          sameLeft(p.row.line, row.line) &&
          sameScope(p.row, row) &&
          (!label.glyphColumn ||
            Math.abs((labelColumns.get(row.page.number)?.get(row.index + 1) ?? Number.POSITIVE_INFINITY) - p.column) <=
              row.line.height * 0.2),
      )
    )
      continue;
    const prior = peerRow(row, -1),
      next = peerRow(row, 1);
    if (
      (prior && adjacent(prior, row) && (wraps.has(prior.line) || starts.has(prior.line))) ||
      (next && adjacent(row, next) && starts.has(next.line))
    )
      starts.add(row.line);
  }
  for (const row of safe.values()) {
    if (!starts.has(row.line)) continue;
    const prior = peerRow(row, -1),
      heading = prior && peerRow(prior, -1);
    if (
      prior &&
      heading &&
      prior.page === row.page &&
      heading.page === row.page &&
      adjacent(heading, prior) &&
      adjacent(prior, row) &&
      numbered(heading.line) &&
      !numbered(prior.line) &&
      !compoundLabel(prior.line) &&
      !full(heading) &&
      !full(prior) &&
      endsSentence(prior.line, row.line) &&
      sameLeft(prior.line, row.line) &&
      prior.line.x0 - heading.line.x0 >= prior.line.height * 0.65
    )
      starts.add(prior.line);
  }
  return { starts, wraps };
}
/** Independently aligned starts. A numbered sibling must be in the same
 * heading section, and a short paragraph needs a proved peer first-line return. */
export function peerPlacement(
  page: Page,
  index: number,
  regions: ReadonlyMap<Line, BodyRegion>,
  numbered: NumberedLine,
  sourceLeading?: SourceLeadingSpaces,
): boolean {
  const line = page.lines[index],
    region = regions.get(line),
    prior = page.lines[index - 1];
  if (!region || region.disposition || hasSeparatedColumns(page, line)) return false;
  const peers = page.lines.filter(
    (p) =>
      p !== line &&
      p.kind === 'body' &&
      regions.get(p)?.section === region.section &&
      sameLeft(p, line) &&
      Math.abs(p.height - line.height) <= line.height * 0.05,
  );
  const ordinaryPeer = (p: Line) => regions.get(p)?.ordinary === true;
  if (numbered(line)) return !region.ordinary && peers.some((p) => numbered(p) && ordinaryPeer(p));
  if (
    prior?.kind === 'body' &&
    Math.abs(prior.height - line.height) <= line.height * 0.05 &&
    line.y - prior.y > Math.max(line.height, prior.height) * 2.8
  ) {
    if (!region.ordinary || prior.x0 < line.x0 - line.height * 0.2) return false;
    if (peers.some((p) => regions.get(p) === region && firstLineReturn(page, p, regions, numbered))) return true;
    const priorRun = sourceLeading?.get(page.number)?.get(index);
    return (
      !!priorRun &&
      Math.abs(priorRun.x0 - line.x0) <= line.height * 0.2 &&
      peers.some((p) => regions.get(p) === region && numbered(p))
    );
  }
  if (!adjacentBody(prior, line) || line.y <= prior.y) return false;
  const prior2 = page.lines[index - 2];
  const subheadingPrior =
    parenthesizedSubheading(prior, undefined, region.right) ||
    (!!prior2 && regions.get(prior2) === region && parenthesizedSubheading(prior2, prior, region.right));
  if (
    (numbered(prior) || subheadingPrior) &&
    line.x0 - prior.x0 >= line.height * 0.65 &&
    line.x0 - prior.x0 <= line.height * 3 &&
    region.right - prior.x1 > line.height * 2
  ) {
    return peers.some((p) => {
      const before = page.lines[page.lines.indexOf(p) - 1];
      return (
        firstLineReturn(page, p, regions, numbered) &&
        ((before === line && endsSentence(line, p)) ||
          (!!before &&
            (numbered(before) || parenthesizedSubheading(before, undefined, region.right)) &&
            sameLeft(before, prior) &&
            adjacentBody(before, p)))
      );
    });
  }
  return (
    region.ordinary &&
    (!sameLeft(prior, line) || region.right - prior.x1 > prior.height * 2) &&
    endsSentence(prior, line) &&
    peers.some((p) => regions.get(p) === region && firstLineReturn(page, p, regions, numbered))
  );
}
/** Consecutive independent aligned value rows: one original run corroborates
 * placement of a peer, never its reading order or logical row combination. */
export function alignedIndependentPlacement(
  page: Page,
  index: number,
  margin: number,
  regions: ReadonlyMap<Line, BodyRegion>,
  numbered: NumberedLine,
  widths: ReadonlyMap<string, number | null>,
  sourceLeading: SourceLeadingSpaces,
  placementUnit: number | null,
): boolean {
  const line = page.lines[index],
    region = regions.get(line);
  const expected = placementUnit === null ? null : spaceText(line.x0 - margin, placementUnit);
  if (!expected) return false;
  if (!region || region.ordinary || numbered(line) || !page.issues.includes(columnWarning)) return false;
  const matches = (p: Line) =>
    p.kind === 'body' &&
    regions.get(p)?.section === region.section &&
    regions.get(p)?.ordinary === false &&
    !numbered(p) &&
    sameLeft(p, line) &&
    Math.abs(p.height - line.height) <= line.height * 0.05 &&
    Math.abs(p.x1 - line.x1) <= line.height * 0.2;
  const group = [line];
  for (const direction of [-1, 1])
    for (
      let i = index + direction;
      page.lines[i] && matches(page.lines[i]) && adjacentBody(page.lines[i - direction], page.lines[i]);
      i += direction
    )
      group.push(page.lines[i]);
  return (
    group.length >= 2 &&
    group.some((p) => hasSeparatedColumns(page, p)) &&
    group.some((p) => {
      const unit = indentUnit(page, p, widths);
      return (
        unit !== null &&
        sourceIndent(sourceLeading.get(page.number)?.get(page.lines.indexOf(p) + 1), margin, p, unit) === expected
      );
    })
  );
}
/** A terminal short hanging line has no following physical body row. Require
 * repeated same-size hanging shifts in its proved ordinary image-free region. */
export function terminalRegionHanging(
  page: Page,
  before: Line,
  line: Line,
  region: BodyRegion | undefined,
  numbered: NumberedLine,
): boolean {
  if (
    !(page.image || page.blockImages?.length) ||
    !region?.ordinary ||
    page.lines.slice(page.lines.indexOf(line) + 1).some((p) => p.kind !== 'footer' && lineText(p).trim())
  )
    return false;
  const shift = line.x0 - before.x0;
  return (
    region.peers.filter((p, i) => {
      const next = region.peers[i + 1];
      return (
        p !== before &&
        !!next &&
        adjacentBody(p, next) &&
        next.y > p.y &&
        hangingShift(p, next, numbered) &&
        Math.abs(next.x0 - p.x0 - shift) <= line.height * 0.2 &&
        p.x1 - p.x0 >= p.height * 8 &&
        region.right - p.x1 <= p.height * 2 &&
        !endsSentence(p, next)
      );
    }).length >= 2
  );
}
/** A final numbered item hanging row before right-aligned 以上 or document end,
 * corroborated by >=2 sibling numbered items in the same region. */
export function terminalPeerHanging(
  page: Page,
  before: Line,
  line: Line,
  samePageNext: Line | undefined,
  region: BodyRegion | undefined,
  _regions: ReadonlyMap<Line, BodyRegion>,
  numbered: NumberedLine,
  docEnd = false,
): boolean {
  if (
    !region?.ordinary ||
    region.disposition ||
    !hangingShift(before, line, numbered) ||
    before.x1 - before.x0 < before.height * 8 ||
    region.right - before.x1 > before.height * 2 ||
    endsSentence(before, line) ||
    region.right - line.x1 <= line.height * 2
  )
    return false;
  const afterIjou =
    !!samePageNext &&
    /^以上$/u.test(lineText(samePageNext).replace(/\s/gu, '')) &&
    samePageNext.x0 > region.right - line.height * 5 &&
    page.lines.slice(page.lines.indexOf(samePageNext) + 1).every((r) => r.kind === 'footer' || !lineText(r).trim());
  const atDocEnd =
    docEnd && page.lines.slice(page.lines.indexOf(line) + 1).every((r) => r.kind === 'footer' || !lineText(r).trim());
  if (!afterIjou && !atDocEnd) return false;
  const hangingPeers = region.peers.filter((p, i) => {
    const next = region.peers[i + 1];
    return (
      p !== before &&
      !!next &&
      adjacentBody(p, next) &&
      next.y > p.y &&
      hangingShift(p, next, numbered) &&
      sameLeft(p, before) &&
      sameLeft(next, line) &&
      p.x1 - p.x0 >= p.height * 8 &&
      region.right - p.x1 <= p.height * 2 &&
      !endsSentence(p, next)
    );
  }).length;
  if (afterIjou && hangingPeers >= 2) return true;
  if (
    atDocEnd &&
    !endsSentence(line) &&
    line.x0 - before.x0 <= line.height * 1.5 &&
    !/^[「『（(]/u.test(lineText(line).trimStart())
  ) {
    return (
      hangingPeers >= 2 || region.peers.filter((p) => p !== before && numbered(p) && sameLeft(p, before)).length >= 2
    );
  }
  return false;
}
/** A terminal enumerated item can finish at the measured end of its printed
 * label. A consecutive preceding sibling corroborates the local list and pitch;
 * it does not replace the target's own raw label-end evidence. */
export function terminalPrintedLabelHanging(
  page: Page,
  before: Line,
  line: Line,
  region: BodyRegion | undefined,
  regions: ReadonlyMap<Line, BodyRegion>,
  numbered: NumberedLine,
): boolean {
  const index = page.lines.indexOf(line),
    em = line.height,
    pitch = line.y - before.y;
  const tail = page.lines.slice(index + 1),
    pattern = /^[⑴-⒇]$/u;
  const label = before.parts[0]?.text;
  if (
    !region?.ordinary ||
    region.disposition ||
    index < 3 ||
    !tail.length ||
    tail.some((row) => row.kind !== 'footer') ||
    page.lines[index - 1] !== before ||
    !label ||
    !pattern.test(label) ||
    line.y < page.height * 0.8 ||
    pitch <= 0 ||
    !adjacentBody(before, line) ||
    !endsSentence(line) ||
    endsSentence(before, line) ||
    before.x1 - before.x0 < em * 8 ||
    region.right - before.x1 > em * 2 ||
    before.x1 - line.x1 <= em * 2 ||
    !clearWrapRow(page, before, index - 1) ||
    !clearWrapRow(page, line, index)
  )
    return false;
  const edge = printedLabelEnd(page, before, pattern);
  if (edge === null || Math.abs(edge - line.x0) > 0.05) return false;
  let sibling = index - 2;
  while (sibling >= 0 && !numbered(page.lines[sibling])) sibling--;
  if (sibling < 0 || sibling === index - 2) return false;
  const prior = page.lines[sibling],
    part = prior.parts[0],
    end = page.lines[index - 2];
  if (
    part?.origin !== 'extracted' ||
    !pattern.test(part.text) ||
    part.text.codePointAt(0)! + 1 !== label.codePointAt(0) ||
    page.raw[part.item!]?.text !== part.text ||
    Math.abs(prior.x0 - before.x0) > 0.05 ||
    !endsSentence(end) ||
    before.x1 - end.x1 <= em * 2
  )
    return false;
  return page.lines.slice(sibling, index - 1).every((row, k) => {
    const at = sibling + k,
      next = page.lines[at + 1];
    return (
      regions.get(row) === region &&
      clearWrapRow(page, row, at) &&
      adjacentBody(row, next) &&
      Math.abs(row.height - em) <= em * 0.05 &&
      Math.abs(next.y - row.y - pitch) <= em * 0.05
    );
  });
}
/** A new page starts a separately indented paragraph in the same section.
 * Its next row returns to the preceding short terminal wrap's column. */
export function terminalBeforePageParagraph(
  page: Page,
  before: Line,
  line: Line,
  next: PhysicalRow | undefined,
  region: BodyRegion | undefined,
  regions: ReadonlyMap<Line, BodyRegion>,
  numbered: NumberedLine,
  successors: ReadonlyMap<Line, PhysicalRow>,
): boolean {
  if (
    !next ||
    next.page.number !== page.number + 1 ||
    next.page === page ||
    next.line.y > next.page.height * 0.2 ||
    line.y < page.height * 0.8 ||
    regions.get(next.line)?.ordinary !== true ||
    regions.get(next.line)?.section !== region?.section ||
    Math.abs(next.page.width - page.width) > 1 ||
    Math.abs(next.page.height - page.height) > 1
  )
    return false;
  if (numbered(next.line)) {
    const shortHeading =
      !!region &&
      !endsSentence(before, line) &&
      before.x1 - before.x0 >= before.height * 8 &&
      region.right - before.x1 <= before.height * 2 &&
      region.right - line.x1 > line.height * 2;
    return (
      (endsSentence(line) || shortHeading) &&
      next.line.x0 <= before.x0 + line.height * 0.2 &&
      !hasSeparatedColumns(next.page, next.line)
    );
  }
  if (!endsSentence(line)) return false;
  if (next.line.x0 > line.x0 + line.height * 0.2 && /^[「『]/u.test(lineText(next.line).trimStart())) return true;
  const follow = successors.get(next.line);
  return (
    !!follow &&
    follow.page === next.page &&
    adjacentBody(next.line, follow.line) &&
    (sameLeft(line, follow.line) || sameLeft(before, follow.line)) &&
    next.line.x0 - follow.line.x0 >= line.height * 0.65 &&
    next.line.x0 - follow.line.x0 <= line.height * 1.1 &&
    next.line.x1 - next.line.x0 >= line.height * 8 &&
    !endsSentence(next.line, follow.line)
  );
}
/** Establish a geometric placement pitch from ordinary, full unfinished body
 * rows. This is not the source-space glyph advance or a paragraph decision. */
export function documentPitches(
  pages: Page[],
  origin: ReturnType<typeof documentOrigin>,
  regions: ReadonlyMap<Line, BodyRegion>,
  numbered: NumberedLine,
  appendices: ReadonlySet<Line>,
): Map<number, number> {
  const observations = new Map<number, number[]>(),
    result = new Map<number, number>();
  const basePage = origin?.page ?? pages[0];
  if (!basePage) return result;
  judgment: for (const page of pages) {
    const matches = Math.abs(page.width - basePage.width) <= 1 && Math.abs(page.height - basePage.height) <= 1;
    for (const [index, line] of page.lines.entries()) {
      if (appendices.has(line)) break judgment;
      if (!matches) continue;
      const next = page.lines[index + 1],
        region = regions.get(line),
        em = line.height;
      if (
        !next ||
        !region?.ordinary ||
        regions.get(next) !== region ||
        !adjacentBody(line, next) ||
        next.y <= line.y ||
        line.x1 - line.x0 < em * 8 ||
        region.right - line.x1 > em * 2 ||
        endsSentence(line, next) ||
        numbered(next)
      )
        continue;
      const step = Math.abs(next.x0 - line.x0);
      if (step < em * 0.9 || step > em * 1.1) continue;
      const list = observations.get(em) ?? [];
      list.push(step);
      observations.set(em, list);
    }
  }
  for (const [em, values] of observations) {
    const pitch = median(values);
    if (values.length >= 3 && values.filter((v) => Math.abs(v - pitch) <= em * 0.05).length >= values.length * 0.75)
      result.set(em, pitch);
  }
  return result;
}
