import {
  type Line,
  type Page,
  type SourceLeadingSpaces,
  median,
  type BodyRegion,
  type NumberedLine,
  lineText,
  unsupportedPage,
  columnWarning,
  hasSeparatedColumns,
  adjacentBody,
  endsSentence,
  compoundLabel,
  sameLeft,
  type ImageBands,
  numberedRow,
  sameSourcePosition,
} from '../pdf/core-types.js';
import {
  type PhysicalRow,
  clearWrapRow,
  sourceIndent,
  hangingShift,
  ordinaryPage,
  compatiblePageEdge,
  quotedNumbered,
  standaloneAppendixLabel,
} from './layout-regions.js';

/** A physical first-line return is separate evidence of a paragraph's placement. */
export function firstLineReturn(
  page: Page,
  line: Line,
  regions: ReadonlyMap<Line, BodyRegion>,
  numbered: NumberedLine,
): boolean {
  const next = page.lines[page.lines.indexOf(line) + 1],
    region = regions.get(line);
  return (
    !!next &&
    !!region?.ordinary &&
    regions.get(next) === region &&
    adjacentBody(line, next) &&
    next.y > line.y &&
    !numbered(next) &&
    line.x0 - next.x0 >= line.height * 0.65 &&
    line.x0 - next.x0 <= line.height * 3
  );
}
/** A completed full row can wrap only with same-page evidence of the actual
 * ordinary continuation column and regular pitch, including a distinct first-line return. */
export function completedWraps(
  pages: Page[],
  regions: ReadonlyMap<Line, BodyRegion>,
  numbered: NumberedLine,
  namingRows: ReadonlySet<Line>,
  appendices: ReadonlySet<Line>,
  sourceLeading: SourceLeadingSpaces,
): Set<Line> {
  const proved = new Set<Line>();
  // Document-wide proved first-line-indent return columns across ordinary pages (e.g. 97668 p4/p5).
  const docIndentWitnesses: { width: number; height: number; x0: number; em: number }[] = [];
  for (const page of pages) {
    if (page.image || page.blank || !ordinaryPage(page) || unsupportedPage(page)) continue;
    for (let j = 1; j < page.lines.length; j++) {
      const x = page.lines[j - 1],
        y = page.lines[j],
        reg = regions.get(y);
      if (
        !reg?.ordinary ||
        reg.disposition ||
        regions.get(x) !== reg ||
        namingRows.has(x) ||
        namingRows.has(y) ||
        appendices.has(x) ||
        appendices.has(y) ||
        !adjacentBody(x, y) ||
        y.y <= x.y ||
        x.x1 - x.x0 < x.height * 8 ||
        reg.right - x.x1 > x.height * 2 ||
        endsSentence(x, y) ||
        numbered(y) ||
        /^\s/u.test(lineText(y)) ||
        sourceLeading.get(page.number)?.has(j + 1)
      )
        continue;
      const dx = x.x0 - y.x0;
      if (dx >= y.height * 0.65 && dx <= y.height * 3 && firstLineReturn(page, x, regions, numbered))
        docIndentWitnesses.push({ width: page.width, height: page.height, x0: y.x0, em: y.height });
    }
  }
  for (const page of pages) {
    const provedTableOnlyWarnings =
      !!page.referenceTables?.length &&
      !page.physicalTables?.length &&
      !page.tablePreview &&
      page.lines.every(
        (l) =>
          !hasSeparatedColumns(page, l) ||
          page.referenceTables!.some((t) => l.y >= t.ys[0] - 0.5 && l.y - l.height <= t.ys.at(-1)! + 0.5),
      );
    if (
      page.image ||
      page.blank ||
      page.tablePreview ||
      (page.referenceTables?.length && !provedTableOnlyWarnings) ||
      (!ordinaryPage(page) && !provedTableOnlyWarnings) ||
      (provedTableOnlyWarnings ? page.issues.some((s) => /画像描画|非横書き/u.test(s)) : unsupportedPage(page))
    )
      continue;
    const orderWarnings = page.issues.filter(
      (x) => x.includes('読み順未解決') && !(provedTableOnlyWarnings && x === columnWarning),
    );
    const warningRows = orderWarnings.map((x) => Number(/^行([1-9][0-9]*):/u.exec(x)?.[1]));
    if (warningRows.some((n) => !Number.isSafeInteger(n) || n > page.lines.length)) continue;
    const uncertain = new Set(warningRows.map((n) => n - 1));
    const safe = (l: Line, i: number) =>
      !!l &&
      l.kind === 'body' &&
      !!lineText(l).trim() &&
      regions.get(l)?.ordinary === true &&
      !regions.get(l)?.disposition &&
      !namingRows.has(l) &&
      !appendices.has(l) &&
      !uncertain.has(i) &&
      !hasSeparatedColumns(page, l) &&
      !compoundLabel(l);
    const full = (l: Line) => l.x1 - l.x0 >= l.height * 8 && regions.get(l)!.right - l.x1 <= l.height * 2;
    const leading = (l: Line, i: number) =>
      numbered(l) || /^\s/u.test(lineText(l)) || sourceLeading.get(page.number)?.has(i + 1);
    const adjacent = (a: Line, b: Line) => adjacentBody(a, b) && b.y > a.y && regions.get(a) === regions.get(b);
    for (let i = 1; i < page.lines.length; i++) {
      const a = page.lines[i - 1],
        b = page.lines[i];
      const firstLineCompleted =
        !sameLeft(a, b) &&
        !numbered(a) &&
        !/^\s/u.test(lineText(a)) &&
        a.x0 - b.x0 >= b.height * 0.65 &&
        a.x0 - b.x0 <= b.height * 3;
      if (
        !safe(a, i - 1) ||
        !safe(b, i) ||
        !adjacent(a, b) ||
        !full(a) ||
        (!sameLeft(a, b) && !firstLineCompleted) ||
        !endsSentence(a, b) ||
        (!firstLineCompleted && leading(a, i - 1)) ||
        leading(b, i)
      )
        continue;
      const pitch = b.y - a.y,
        region = regions.get(b),
        regular = (x: Line, y: Line) => adjacent(x, y) && Math.abs(y.y - x.y - pitch) <= b.height * 0.05;
      const column = (x: Line) =>
        regions.get(x) === region && sameLeft(x, b) && Math.abs(x.height - b.height) <= b.height * 0.05;
      let wraps = 0,
        indent = false,
        regionIndent = false;
      for (let j = 1; j < page.lines.length; j++) {
        const x = page.lines[j - 1],
          y = page.lines[j];
        if (!safe(x, j - 1) || !safe(y, j) || !regular(x, y) || !full(x) || endsSentence(x, y) || leading(y, j))
          continue;
        if (
          regions.get(y) === region &&
          x.x0 - y.x0 >= b.height * 0.65 &&
          x.x0 - y.x0 <= b.height * 3 &&
          !numbered(x) &&
          firstLineReturn(page, x, regions, numbered)
        )
          regionIndent = true;
        if (!column(y)) continue;
        if (column(x) && !leading(x, j - 1)) wraps++;
        const xRun = sourceLeading.get(page.number)?.get(j);
        const deepPrintedIndent =
          !!xRun && sameSourcePosition(xRun.x0, y.x0) && x.x0 - y.x0 > b.height * 3 && x.x0 - y.x0 <= b.height * 7;
        if (
          x.x0 - y.x0 >= b.height * 0.65 &&
          !numbered(x) &&
          ((x.x0 - y.x0 <= b.height * 3 && firstLineReturn(page, x, regions, numbered)) || deepPrintedIndent)
        )
          indent = true;
      }
      let hangingHead = false;
      if (wraps >= 2 && !indent && regionIndent) {
        for (let k = i - 2; k >= 0; k--) {
          const cur = page.lines[k],
            nxt = page.lines[k + 1];
          if (!safe(cur, k) || !regular(cur, nxt) || !full(cur)) break;
          if (column(cur) && !leading(cur, k)) continue;
          const dx = b.x0 - cur.x0;
          if (dx >= b.height * 0.65 && dx <= b.height * 3.15 && (numbered(cur) || quotedNumbered(cur)))
            hangingHead = true;
          break;
        }
      }
      const docIndent =
        !indent &&
        docIndentWitnesses.filter(
          (w) =>
            Math.abs(w.width - page.width) <= 1 &&
            Math.abs(w.height - page.height) <= 1 &&
            Math.abs(w.x0 - b.x0) <= b.height * 0.2 &&
            Math.abs(w.em - b.height) <= b.height * 0.05,
        ).length >= 2;
      if (wraps >= 2 && (indent || hangingHead || docIndent)) proved.add(b);
    }
  }
  return proved;
}
/** Join only a proved unfinished line in an aligned, bounded disposition. */
export function dispositionWraps(page: Page, imageBands: ImageBands, sourceLeading: SourceLeadingSpaces): Set<Line> {
  const wraps = new Set<Line>();
  if (
    page.blank ||
    page.physicalTables?.length ||
    page.referenceTables?.length ||
    page.tablePreview ||
    page.issues.some((s) =>
      /\u975e\u6a2a\u66f8\u304d|\u7f6b\u7dda\u4ed8\u304d\u306e\u8868|\u8907\u6570\u6bb5\u30fb\u8868\u306e\u53ef\u80fd\u6027|\u8aad\u307f\u9806\u672a\u89e3\u6c7a/u.test(
        s,
      ),
    )
  )
    return wraps;
  const start = page.lines.findIndex((l) => l.kind === 'heading' && lineText(l).replace(/\s/gu, '') === '\u4e3b\u6587');
  if (start < 0) return wraps;
  const end = page.lines.findIndex(
    (l, i) =>
      i > start &&
      l.kind === 'heading' &&
      /^(?:\u7406\u7531|\u4e8b\u5b9f|\u4e8b\u5b9f\u53ca\u3073\u7406\u7531|\u4e8b\u5b9f\u304a\u3088\u3073\u7406\u7531)$/u.test(
        lineText(l).replace(/\s/gu, ''),
      ),
  );
  if (end < start + 3) return wraps;
  const rows = page.lines.slice(start + 1, end),
    first = rows[0],
    em = first.height,
    pitch = rows[1].y - first.y;
  const uniformRows =
    pitch > 0 &&
    rows.every(
      (l, i) =>
        l.kind === 'body' &&
        !!lineText(l).trim() &&
        Math.abs(l.height - em) <= em * 0.05 &&
        !hasSeparatedColumns(page, l) &&
        (!i || (adjacentBody(rows[i - 1], l) && Math.abs(l.y - rows[i - 1].y - pitch) <= em * 0.05)),
    );
  if (!uniformRows) return wraps;
  const allUnnumberedAligned = rows.every((l) => !numberedRow.test(lineText(l)) && sameLeft(first, l));
  const hasNumbered = rows.some((l) => numberedRow.test(lineText(l)));
  if (!allUnnumberedAligned && !hasNumbered) return wraps;
  const top = first.y - em,
    bottom = rows.at(-1)!.y + em;
  if (page.paths.some((b) => b.y1 >= top && b.y0 <= bottom)) return wraps;
  const bands = imageBands.get(page.number);
  if ((page.image || page.blockImages?.length) && (!bands?.length || bands.some((b) => b.y1 >= top && b.y0 <= bottom)))
    return wraps;
  const right = Math.max(...rows.map((l) => l.x1));
  let run: Line[] = [];
  for (let i = 1; i < rows.length; i++) {
    const prior = rows[i - 1],
      line = rows[i];
    if (
      !numberedRow.test(lineText(prior)) &&
      !numberedRow.test(lineText(line)) &&
      sameLeft(prior, line) &&
      !endsSentence(prior, line) &&
      prior.x1 - prior.x0 >= em * 8 &&
      right - prior.x1 <= em * 1.5 &&
      !/^\s/u.test(lineText(line)) &&
      !sourceLeading.get(page.number)?.has(start + i + 2)
    )
      run.push(line);
    else run = [];
    if (endsSentence(line)) {
      for (const l of run) wraps.add(l);
      run = [];
    }
  }
  return wraps;
}
/** A page-wide column warning may be scoped to an independently ordinary body region.
 * Row-specific warnings and physical barriers remain unchanged. */
function clearLocalWrapRow(page: Page, line: Line, index: number, region: BodyRegion): boolean {
  return (
    line.kind === 'body' &&
    !!lineText(line).trim() &&
    !page.blank &&
    !page.image &&
    page.issues.includes(columnWarning) &&
    !page.physicalTables?.length &&
    !page.referenceTables?.length &&
    !page.tablePreview &&
    !page.paths.length &&
    region?.ordinary === true &&
    !region.disposition &&
    !unsupportedPage(page) &&
    !hasSeparatedColumns(page, line) &&
    !page.issues.some(
      (issue) =>
        issue.includes('読み順未解決') &&
        issue !== columnWarning &&
        (!/^行[1-9][0-9]*:/u.test(issue) || issue.startsWith(`行${index + 1}:`)),
    )
  );
}
/** Prove a local first-line placement without substituting it for a known document origin. */
export function localParagraphIndent(
  page: Page,
  index: number,
  regions: ReadonlyMap<Line, BodyRegion>,
  numbered: NumberedLine,
  sourceLeading: SourceLeadingSpaces,
  unit: number,
): { text: string; x0: number } | null {
  const line = page.lines[index],
    region = regions.get(line),
    em = line.height,
    runs = sourceLeading.get(page.number);
  if (!region?.ordinary || region.disposition || numbered(line) || !clearWrapRow(page, line, index)) return null;
  const safe = (i: number) => {
    const row = page.lines[i];
    return !!row && regions.get(row) === region && clearWrapRow(page, row, i);
  };
  const prior = page.lines[index - 1];
  const run = runs?.get(index + 1);
  if (run) {
    if (!safe(index - 1) || !adjacentBody(prior, line) || prior.y >= line.y) return null;
    const text = sourceIndent(run, run.x0, line, unit),
      width = run.x1 - run.x0;
    return text &&
      width >= em * 0.65 &&
      width <= em * 3 &&
      endsSentence(prior, line) &&
      prior.x0 >= run.x0 - 0.05 &&
      prior.x0 <= run.x1 + 0.05
      ? { text, x0: run.x0 }
      : null;
  }
  const numberedContinuation = (i: number) => {
    const prev = page.lines[i - 1],
      cur = page.lines[i];
    return (
      !!prev &&
      !!cur &&
      safe(i - 1) &&
      safe(i) &&
      numbered(prev) &&
      !numbered(cur) &&
      adjacentBody(prev, cur) &&
      cur.y > prev.y &&
      hangingShift(prev, cur, numbered) &&
      region.right - cur.x1 > cur.height * 2
    );
  };
  const pageLead = (i: number) => i === 0 || (i === 1 && standaloneAppendixLabel(page.lines[0]));
  const returned = (i: number, allowLead = false): Line | undefined => {
    const first = page.lines[i],
      before = page.lines[i - 1],
      next = page.lines[i + 1];
    const lead = allowLead && pageLead(i);
    const boundary =
      lead ||
      (safe(i - 1) &&
        adjacentBody(before, first) &&
        before.y < first.y &&
        (endsSentence(before, first) ||
          (numbered(before) && region.right - before.x1 > em * 2) ||
          numberedContinuation(i - 1)));
    if (
      !boundary ||
      !safe(i) ||
      !safe(i + 1) ||
      numbered(first) ||
      numbered(next) ||
      !adjacentBody(first, next) ||
      first.y >= next.y ||
      endsSentence(first, next) ||
      first.x1 - first.x0 < em * 8 ||
      region.right - first.x1 > em * 2 ||
      runs?.has(i + 2) ||
      /^\s/u.test(lineText(next)) ||
      Math.abs((first.x0 - next.x0) / unit - 1) > 0.05
    )
      return undefined;
    return next;
  };
  const next = returned(index, true);
  if (!next) return null;
  const peer = page.lines.some((row, i) => {
    if (Math.abs(i - index) < 2 || Math.abs(row.height - em) > em * 0.05 || Math.abs(row.x0 - line.x0) > 0.05)
      return false;
    const tail = returned(i, false);
    return !!tail && Math.abs(tail.x0 - next.x0) <= 0.05 && Math.abs(tail.y - row.y - (next.y - line.y)) <= em * 0.05;
  });
  return peer ? { text: '　', x0: next.x0 } : null;
}
/** A sentence-bearing parenthesis is not the end of its containing clause. */
export function parentheticWraps(
  pages: Page[],
  regions: ReadonlyMap<Line, BodyRegion>,
  numbered: NumberedLine,
  sourceLeading: SourceLeadingSpaces,
): Set<Line> {
  const result = new Set<Line>();
  const particleLead =
    /^(?:[はがをにでとのもへや、，]|から|まで|より|及び|又は|並びに|若しくは|において|について|による|として|との|という|である|であり|であって)/u;
  for (const page of pages)
    for (let i = 1; i < page.lines.length; i++) {
      const a = page.lines[i - 1],
        b = page.lines[i],
        c = page.lines[i + 1],
        region = regions.get(a),
        em = a.height;
      if (
        !region?.ordinary ||
        region.disposition ||
        regions.get(b) !== region ||
        !clearWrapRow(page, a, i - 1) ||
        !clearWrapRow(page, b, i) ||
        numbered(b) ||
        /^\s/u.test(lineText(b)) ||
        !adjacentBody(a, b) ||
        b.y <= a.y ||
        a.x1 - a.x0 < em * 8 ||
        region.right - a.x1 > em * 2
      )
        continue;
      const aTrim = lineText(a).trimEnd();
      if (
        !/\S[^（）()]*[（(][^（）()]+[。．！？][）)]$/u.test(aTrim) ||
        /[。．！？.!?][（(][^（）()]+[）)]$/u.test(aTrim)
      )
        continue;
      const bText = lineText(b);
      if (
        !sourceLeading.get(page.number)?.has(i + 1) &&
        particleLead.test(bText) &&
        (sameLeft(a, b) ||
          (!numbered(a) &&
            a.x0 - b.x0 >= em * 0.65 &&
            a.x0 - b.x0 <= em * 3 &&
            !!c &&
            regions.get(c) === region &&
            clearWrapRow(page, c, i + 1) &&
            adjacentBody(b, c) &&
            c.y > b.y &&
            !numbered(c) &&
            sameLeft(b, c)) ||
          (numbered(a) &&
            b.x0 - a.x0 >= em * 0.65 &&
            b.x0 - a.x0 <= em * 3 &&
            (endsSentence(b, c) ||
              (!!c &&
                regions.get(c) === region &&
                clearWrapRow(page, c, i + 1) &&
                adjacentBody(b, c) &&
                c.y > b.y &&
                !numbered(c) &&
                sameLeft(b, c)))))
      ) {
        result.add(b);
        continue;
      }
      if (!c || regions.get(c) !== region || !clearWrapRow(page, c, i + 1) || numbered(a) || numbered(c)) continue;
      if (!/^(?:について(?:は|も)|に対(?:し|して)|に関して(?:は|も)|において(?:は|も))/u.test(bText)) continue;
      const run = sourceLeading.get(page.number)?.get(i),
        unit = run && median(run.advances),
        shift = a.x0 - b.x0;
      if (
        !run ||
        !unit ||
        !sourceIndent(run, run.x0, a, unit) ||
        shift < em * 0.65 ||
        shift > em * 3 ||
        !sameLeft(b, c) ||
        sourceLeading.get(page.number)?.has(i + 1) ||
        sourceLeading.get(page.number)?.has(i + 2) ||
        /^\s/u.test(lineText(c))
      )
        continue;
      if (!adjacentBody(b, c) || c.y <= b.y || Math.abs(b.y - a.y - (c.y - b.y)) > em * 0.05 || endsSentence(b, c))
        continue;
      if (b.x1 - b.x0 < em * 8 || region.right - b.x1 > em * 2) continue;
      result.add(b);
    }
  return result;
}
/** Consecutive printed disposition items establish the hanging column by the
 * fullwidth ordinal width, including across a proved physical page return. */
export function numberedDispositionWraps(
  pages: Page[],
  regions: ReadonlyMap<Line, BodyRegion>,
  numbered: NumberedLine,
  namingRows: ReadonlySet<Line>,
  sourceLeading: SourceLeadingSpaces,
): Set<Line> {
  type Row = PhysicalRow & { index: number; region?: BodyRegion };
  const rows: Row[] = pages.flatMap((page) =>
    page.lines.flatMap((line, index) =>
      line.kind === 'footer' ? [] : [{ page, line, index, region: regions.get(line) }],
    ),
  );
  const safe = (r: Row | undefined): r is Row =>
    !!r &&
    r.region?.ordinary === true &&
    r.region.disposition &&
    !namingRows.has(r.line) &&
    clearWrapRow(r.page, r.line, r.index);
  const label = (r: Row) => {
    const text = lineText(r.line);
    const num = /^[０-９]+(?=[ \u3000])/u.exec(text)?.[0];
    if (num) return { family: 'fullwidth', token: num, width: num.length };
    const paren = /^[⑴-⒇](?=[ \u3000])/u.exec(text)?.[0];
    return paren ? { family: 'paren', token: paren, width: 1 } : null;
  };
  const full = (r: Row) =>
    r.line.x1 - r.line.x0 >= r.line.height * 8 && r.region!.right - r.line.x1 <= r.line.height * 2;
  const adjacent = (a: Row, b: Row) =>
    a.region!.section === b.region!.section &&
    (a.page === b.page
      ? adjacentBody(a.line, b.line) && b.line.y > a.line.y
      : compatiblePageEdge(a.page, a.line, b, namingRows));
  const items: { start: Row; family: string; token: string; chain: Row[]; pitch: number }[] = [];
  for (let i = 0; i < rows.length; i++) {
    const start = rows[i],
      first = rows[i + 1];
    if (!safe(start) || !safe(first)) continue;
    const lbl = label(start),
      em = start.line.height;
    if (!lbl || start.page !== first.page || !adjacent(start, first)) continue;
    const column = first.line.x0,
      pitch = first.line.y - start.line.y;
    if (Math.abs(column - start.line.x0 - lbl.width * em) > em * 0.2) continue;
    const chain: Row[] = [];
    let prior = start;
    for (let j = i + 1; j < rows.length; j++) {
      const r = rows[j];
      if (
        !safe(r) ||
        !adjacent(prior, r) ||
        !full(prior) ||
        endsSentence(prior.line, r.line) ||
        numbered(r.line) ||
        /^\s/u.test(lineText(r.line)) ||
        sourceLeading.get(r.page.number)?.has(r.index + 1) ||
        Math.abs(r.line.x0 - column) > em * 0.2 ||
        (prior.page === r.page && Math.abs(r.line.y - prior.line.y - pitch) > em * 0.05)
      )
        break;
      chain.push(r);
      prior = r;
      if (endsSentence(r.line)) {
        const next = rows[j + 1];
        if (!next || next.line.kind === 'heading' || next.region?.section !== r.region!.section || label(next))
          items.push({ start, family: lbl.family, token: lbl.token, chain, pitch });
        break;
      }
    }
  }
  const result = new Set<Line>();
  for (const a of items) {
    const siblings = new Set(
      items
        .filter(
          (b) =>
            b !== a &&
            b.family === a.family &&
            b.token !== a.token &&
            a.start.region!.section === b.start.region!.section &&
            sameLeft(a.start.line, b.start.line) &&
            Math.abs(a.pitch - b.pitch) <= a.start.line.height * 0.05,
        )
        .map((b) => b.token),
    );
    if (siblings.size >= 2) for (const row of a.chain) result.add(row.line);
  }
  return result;
}
/** Ordinary numbered body items may use a locally proved continuation column.
 * Each candidate item needs a complete terminal row; a distinct sibling only
 * corroborates the same column and pitch, never supplies the target boundary. */
export function numberedBodyWraps(
  pages: Page[],
  regions: ReadonlyMap<Line, BodyRegion>,
  numbered: NumberedLine,
  namingRows: ReadonlySet<Line>,
  sourceLeading: SourceLeadingSpaces,
): Set<Line> {
  type Row = PhysicalRow & { index: number; region?: BodyRegion };
  const rows: Row[] = pages.flatMap((page) =>
    page.lines.flatMap((line, index) =>
      line.kind === 'footer' ? [] : [{ page, line, index, region: regions.get(line) }],
    ),
  );
  const safe = (r: Row | undefined): r is Row =>
    !!r &&
    r.region?.ordinary === true &&
    !r.region.disposition &&
    !namingRows.has(r.line) &&
    (r.page.issues.includes(columnWarning)
      ? clearLocalWrapRow(r.page, r.line, r.index, r.region)
      : clearWrapRow(r.page, r.line, r.index));
  const label = (r: Row) => /^[０-９]+(?=[ \u3000])/u.exec(lineText(r.line))?.[0];
  const full = (r: Row) =>
    r.line.x1 - r.line.x0 >= r.line.height * 8 && r.region!.right - r.line.x1 <= r.line.height * 2;
  const adjacent = (a: Row, b: Row) =>
    a.page === b.page && a.region === b.region && adjacentBody(a.line, b.line) && b.line.y > a.line.y;
  const items: { start: Row; token: string; chain: Row[]; pitch: number; column: number; complete: boolean }[] = [];
  for (let i = 0; i < rows.length; i++) {
    const start = rows[i],
      first = rows[i + 1];
    if (!safe(start) || !safe(first) || !adjacent(start, first)) continue;
    const token = label(start),
      em = start.line.height;
    if (!token) continue;
    const column = first.line.x0,
      pitch = first.line.y - start.line.y;
    if (!(pitch > 0) || Math.abs(column - start.line.x0 - token.length * em) > em * 0.2) continue;
    const chain: Row[] = [];
    let prior = start,
      complete = false;
    for (let j = i + 1; j < rows.length; j++) {
      const row = rows[j];
      if (
        !safe(row) ||
        !adjacent(prior, row) ||
        !full(prior) ||
        endsSentence(prior.line, row.line) ||
        numbered(row.line) ||
        /^\s/u.test(lineText(row.line)) ||
        sourceLeading.get(row.page.number)?.has(row.index + 1) ||
        Math.abs(row.line.x0 - column) > em * 0.2 ||
        Math.abs(row.line.y - prior.line.y - pitch) > em * 0.05
      )
        break;
      chain.push(row);
      prior = row;
      if (endsSentence(row.line)) {
        const next = rows[j + 1];
        const nextSectionBoundary = !!next?.region && next.region.section !== row.region!.section;
        const boundary =
          !next ||
          next.line.kind === 'heading' ||
          namingRows.has(next.line) ||
          !!label(next) ||
          nextSectionBoundary ||
          (next.page === row.page &&
            safe(next) &&
            (!adjacentBody(row.line, next.line) || Math.abs(next.line.x0 - column) > em * 0.2));
        complete = boundary;
        break;
      }
    }
    if (complete || chain.length >= 2) items.push({ start, token, chain, pitch, column, complete });
  }
  const result = new Set<Line>();
  for (const item of items) {
    if (!item.complete || !item.start.page.issues.includes(columnWarning)) continue;
    const em = item.start.line.height;
    const corroborated = items.some(
      (peer) =>
        peer !== item &&
        peer.start.region!.section === item.start.region!.section &&
        peer.token !== item.token &&
        Math.abs(peer.start.line.x0 - item.start.line.x0) <= em * 0.2 &&
        Math.abs(peer.column - item.column) <= em * 0.2 &&
        Math.abs(peer.pitch - item.pitch) <= em * 0.05 &&
        Math.abs(peer.start.line.height - em) <= em * 0.05,
    );
    if (corroborated) for (const row of item.chain) result.add(row.line);
  }
  return result;
}
