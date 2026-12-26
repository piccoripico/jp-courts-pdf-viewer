import {
  type Page,
  type Line,
  numberedRow,
  lineText,
  unsupportedPage,
  adjacentBody,
  sameLeft,
  endsSentence,
  spaceText,
  type RawItem,
  type LeadingSpaceRun,
  type Part,
  sameSourcePosition,
  hasSeparatedColumns,
  median,
  ARABIC_KANJI_NUM_CHARS,
  SECTION_HEADING_RE,
} from '../pdf/core-types.js';

const PARTY_TITLE_CORE = '被上告人|被控訴人|上告人|控訴人|抗告人|相手方|申立人|原告|被告|参加人';
const FRONT_MATTER_ROLE_RE = new RegExp(
  `^(?:(?:第[${ARABIC_KANJI_NUM_CHARS}]+事件)?(?:${PARTY_TITLE_CORE})|代表者|指定代理人|同(?:訴訟代理人|指定代理人|補佐人|代表者)|(?:上記(?:両名|各名|各人))?訴訟代理人)`,
  'u',
);
const ALIGNED_PARTY_ROLE_RE = new RegExp(
  `^(?:第[${ARABIC_KANJI_NUM_CHARS}]+事件(?:原告|被告)(?:[・･]第[${ARABIC_KANJI_NUM_CHARS}]+事件(?:原告|被告))?|(?:上記(?:両名|各名|各人))?訴訟代理人(?:弁護士|弁理士)?|同(?:訴訟代理人(?:弁護士|弁理士)?|指定代理人|補佐人(?:弁護士|弁理士)?|代表者)|指定代理人|被告補助参加人|原告補助参加人|${PARTY_TITLE_CORE}|同)`,
  'u',
);
const PARTY_WRAP_PREFIX_RE = new RegExp(`^(?:${PARTY_TITLE_CORE}|訴訟代理人|指定代理人|同)`, 'u');

/** The measured advance belongs to the original leading text item, never the UI font. */
export function leadingItem(page: Page, line: Line): RawItem | undefined {
  const anchor = line.parts.find((p) => 'item' in p && p.item !== undefined && p.text.trim());
  return anchor && 'item' in anchor && anchor.item !== undefined ? page.raw[anchor.item] : undefined;
}
export function indentUnit(page: Page, line: Line, widths: ReadonlyMap<string, number | null>): number | null {
  const item = leadingItem(page, line);
  if (!item?.fontName || !widths.has(item.fontName)) return line.height; // nominal geometric representation, not a measured advance
  const width = widths.get(item.fontName);
  const m = item.transform;
  if (
    width == null ||
    item.dir !== 'ltr' ||
    m.length !== 6 ||
    !m.every(Number.isFinite) ||
    m[0] <= 0 ||
    m[3] <= 0 ||
    m[1] !== 0 ||
    m[2] !== 0 ||
    Math.abs(item.x - line.x0) > 0.05
  )
    return null;
  const unit = (width * m[0]) / 1000;
  return Number.isFinite(unit) && unit > 0 ? unit : null;
}
export function centeredTitle(line: Line, heading: Line): boolean {
  return (
    /^(判決|決定)$/u.test(lineText(line).replace(/\s/gu, '')) &&
    Math.abs(line.x0 + line.x1 - heading.x0 - heading.x1) <= line.height * 0.4 &&
    Math.abs(line.height - heading.height) <= line.height * 0.05
  );
}
export function ordinaryPage(page: Page): boolean {
  return !page.physicalTables?.length && !page.issues.some((s) => /複数段・表の可能性|画像描画|非横書き/u.test(s));
}
/** A row-specific unresolved warning is a barrier to its own layout inference. */
export function clearWrapRow(page: Page, line: Line, index: number): boolean {
  return (
    line.kind === 'body' &&
    !!lineText(line).trim() &&
    !page.blank &&
    !page.image &&
    !page.tablePreview &&
    !page.referenceTables?.length &&
    !page.paths.length &&
    ordinaryPage(page) &&
    !unsupportedPage(page) &&
    !hasSeparatedColumns(page, line) &&
    !page.issues.some(
      (issue) =>
        issue.includes('読み順未解決') && (!/^行[1-9][0-9]*:/u.test(issue) || issue.startsWith(`行${index + 1}:`)),
    )
  );
}
/** The document origin is demonstrated by repeated aligned pre-title rows,
 * not inferred from the leftmost numbered item of a deeply inset section. */
export function documentOrigin(pages: Page[], excluded?: ReadonlySet<Line>): { page: Page; x: number } | undefined {
  const page = pages[0];
  if (!page || page.number !== 1 || unsupportedPage(page)) return undefined;
  const first = page.lines.findIndex((l) => l.kind === 'heading');
  const sameSize = (p: Page) =>
    Math.abs(p.width - page.width) <= 1 &&
    Math.abs(p.height - page.height) <= 1 &&
    !unsupportedPage(p) &&
    ordinaryPage(p);
  const standaloneSectionOrigin = (startIdx: number) => {
    const bodyAll: Line[] = [];
    for (let p = 0; p < pages.length; p++) {
      const current = pages[p];
      if (!sameSize(current)) continue;
      for (const l of current.lines.slice(p === 0 ? startIdx : 0)) {
        if (l.kind === 'body' && lineText(l).trim()) bodyAll.push(l);
      }
    }
    const sections = bodyAll.filter((l) => !excluded?.has(l) && SECTION_HEADING_RE.test(lineText(l)));
    if (
      sections.length >= 2 &&
      sections.every((l) => sameLeft(l, sections[0])) &&
      !bodyAll.some((l) => l.x0 < sections[0].x0 - l.height * 0.2)
    )
      return { page, x: sections[0].x0 };
    return undefined;
  };
  if (first < 0) return undefined;
  const title = page.lines.findIndex((l, i) => i < first && centeredTitle(l, page.lines[first]));
  if (title < 2) {
    let reason = page.lines.findIndex(
      (l, i) => i > first && l.kind === 'heading' && lineText(l).replace(/\s/gu, '') !== '主文',
    );
    let reasonPage = reason >= 0 ? 0 : -1;
    if (reasonPage < 0) {
      for (let p = 1; p < pages.length; p++) {
        if (!sameSize(pages[p])) continue;
        const found = pages[p].lines.findIndex(
          (l) => l.kind === 'heading' && lineText(l).replace(/\s/gu, '') !== '主文',
        );
        if (found >= 0) {
          reasonPage = p;
          reason = found;
          break;
        }
      }
    }
    if (reasonPage < 0 || reason < 0) return standaloneSectionOrigin(first + 1);
    const bodyAfterReason: Line[] = [];
    for (let p = reasonPage; p < pages.length; p++) {
      const current = pages[p];
      if (!sameSize(current)) continue;
      for (const l of current.lines.slice(p === reasonPage ? reason + 1 : 0)) {
        if (l.kind === 'body' && lineText(l).trim()) bodyAfterReason.push(l);
      }
    }
    const sections = bodyAfterReason.filter((l) => !excluded?.has(l) && SECTION_HEADING_RE.test(lineText(l)));
    if (
      sections.length >= 2 &&
      sections.every((l) => sameLeft(l, sections[0])) &&
      !bodyAfterReason.some((l) => l.x0 < sections[0].x0 - l.height * 0.2)
    )
      return { page, x: sections[0].x0 };
    if (reasonPage === 0) {
      const pre = page.lines.slice(0, first).filter((l) => l.kind === 'body' && lineText(l).trim());
      if (
        pre.length >= 2 &&
        pre.every((l) => sameLeft(l, pre[0])) &&
        page.lines
          .slice(reason + 1)
          .filter((l) => l.kind === 'body' && sameLeft(l, pre[0]) && l.x1 - l.x0 > l.height * 8).length >= 2
      )
        return { page, x: pre[0].x0 };
    }
    return undefined;
  }
  const pre = page.lines.slice(0, title).filter((l) => l.kind === 'body' && lineText(l).trim());
  const x = Math.min(...pre.map((l) => l.x0));
  return pre.filter((l) => Math.abs(l.x0 - x) <= l.height * 0.2).length >= 2 ? { page, x } : undefined;
}
/** Complete label/value layout between the title and the first structural heading. */
export function frontMatterRows(page: Page, firstHeading: number, margin: number): Line[] {
  if (firstHeading < 0 || page.physicalTables?.length || page.issues.some((s) => /画像描画|非横書き/u.test(s)))
    return [];
  const heading = page.lines[firstHeading],
    title = page.lines.findIndex((l, i) => i < firstHeading && centeredTitle(l, heading));
  if (
    title < 0 ||
    page.lines
      .slice(0, title)
      .filter((l) => l.kind === 'body' && lineText(l).trim() && Math.abs(l.x0 - margin) <= l.height * 0.2).length < 2
  )
    return [];
  const rows = page.lines.slice(title + 1, firstHeading).filter((l) => lineText(l).trim());
  if (
    rows.length < 3 ||
    !rows.every((l) => l.kind === 'body' && Math.abs(l.height - heading.height) <= l.height * 0.05)
  )
    return [];
  const left = rows[0].x0;
  if (left <= margin) return [];
  const wideGaps = (l: Line) =>
    l.parts.filter(
      (p): p is Extract<Part, { origin: 'geometry' | 'glyph' }> =>
        (p.origin === 'geometry' || p.origin === 'glyph') && p.x1 - p.x0 > l.height * 3 && !p.text.trim(),
    );
  const gap = (l: Line) => wideGaps(l).at(0);
  const first = gap(rows[0]);
  let right = first ? first.x1 : undefined;
  const near = (a: number, b: number, l: Line) => Math.abs(a - b) <= l.height * 0.2;
  // Role labels have independent semantic and coordinate evidence. A role
  // column can carry aliases at the right edge and wrapped value-only rows.
  const role = (l: Line) => FRONT_MATTER_ROLE_RE.test(lineText(l).replace(/\s/gu, ''));
  const roleRows = rows.filter((l) => near(l.x0, left, l) && role(l));
  const legalRoles = roleRows.length >= 2 && roleRows[0] === rows[0];
  if (legalRoles) {
    const candidates = rows
      .filter((l) => l.x0 > left + l.height * 3)
      .filter(
        (l) =>
          roleRows.filter((r) =>
            r.parts.some(
              (p) =>
                (p.origin === 'geometry' || p.origin === 'glyph') &&
                !p.text.trim() &&
                p.x1 - p.x0 > r.height * 3 &&
                near(p.x1, l.x0, r),
            ),
          ).length >= 2,
      );
    if (candidates.length >= 1 && candidates.every((l) => near(l.x0, candidates[0].x0, l))) right = candidates[0].x0;
    else if (wideGaps(rows[0]).length > 1) right = wideGaps(rows[0]).at(-1)!.x1;
  }
  let paired = 0,
    values = 0;
  for (const l of rows) {
    const g = (legalRoles ? wideGaps(l).find((p) => right !== undefined && near(p.x1, right, l)) : undefined) ?? gap(l),
      text = lineText(l).trim();
    if (
      near(l.x0, left, l) &&
      ((legalRoles &&
        (role(l) || /^同[\s　]/u.test(text) || (/^[（(]以下[「『]/u.test(text) && /[）)]$/u.test(text)))) ||
        (right !== undefined && !!g && near(g.x1, right, l) && g.x0 > l.x0 && l.x1 > g.x1))
    )
      paired++;
    else if (
      (right !== undefined && near(l.x0, right, l)) ||
      (legalRoles &&
        l.x0 > left + l.height * 3 &&
        ((right !== undefined && near(l.x0, right, l)) ||
          (/^[（(]以下[「『]/u.test(text) && /[）)]$/u.test(text)) ||
          (text.length <= 12 && roleRows.some((r) => near(l.x1, r.x1, l)))))
    )
      values++;
    else return [];
  }
  if (paired < 2 || (!legalRoles && values < 1)) return [];
  const steps = rows.slice(1).map((l, i) => l.y - rows[i].y),
    pitch = Math.min(...steps);
  if (
    !(pitch > 0 && pitch <= heading.height * 2.8) ||
    steps.filter((d) => Math.abs(d / pitch - 1) <= 0.05 + 1e-7).length < (legalRoles ? 1 : 2)
  )
    return [];
  if (
    steps.some(
      (d, i) =>
        Math.abs(d / pitch - 1) > 0.05 + 1e-7 &&
        !(
          near(rows[i + 1].x0, left, rows[i + 1]) &&
          Math.abs(d / pitch - Math.round(d / pitch)) <= 0.05 + 1e-7 &&
          Math.round(d / pitch) <= 3
        ),
    )
  )
    return [];
  return rows;
}
export function frontMatterIndents(
  page: Page,
  firstHeading: number,
  margin: number,
  widths: ReadonlyMap<string, number | null>,
): Map<Line, string> {
  const result = new Map<Line, string>();
  let rows = frontMatterRows(page, firstHeading, margin);
  if (
    !rows.length &&
    firstHeading >= 0 &&
    !page.physicalTables?.length &&
    !page.issues.some((s) => /画像描画|非横書き/u.test(s))
  ) {
    const heading = page.lines[firstHeading],
      title = page.lines.findIndex((l, i) => i < firstHeading && centeredTitle(l, heading));
    if (
      title >= 0 &&
      page.lines
        .slice(0, title)
        .filter((l) => l.kind === 'body' && lineText(l).trim() && Math.abs(l.x0 - margin) <= l.height * 0.2).length >= 2
    ) {
      const between = page.lines.slice(title + 1, firstHeading).filter((l) => lineText(l).trim());
      if (
        between.length >= 1 &&
        between.length <= 2 &&
        between.every(
          (l) => l.kind === 'body' && l.x0 > margin && Math.abs(l.height - heading.height) <= l.height * 0.05,
        ) &&
        /^当事者の表示/u.test(lineText(between[0]).replace(/\s/gu, ''))
      )
        rows = between;
    }
  }
  for (const l of rows) {
    const unit = indentUnit(page, l, widths),
      space = unit === null ? null : spaceText(l.x0 - margin, unit);
    if (space && !/^\s/u.test(lineText(l))) result.set(l, space);
  }
  return result;
}
/** Complete, distributed alignment: both edges and legal role/value pairs. */
export function alignedPartyRows(page: Page): { line: Line; roleLength: number }[] {
  const origin = documentOrigin([page]);
  if (!origin) return [];
  const rows = frontMatterRows(
    page,
    page.lines.findIndex((l) => l.kind === 'heading'),
    origin.x,
  );
  const aliasRow = (l: Line) => {
    const t = lineText(l).trim();
    return /^[（(]以下[「『]/u.test(t) && /[）)]$/u.test(t);
  };
  const partyRows = rows.filter((l) => !aliasRow(l));
  if (partyRows.length < 3 || partyRows.some((l) => l.bands.length)) return [];
  const result = partyRows.map((line) => {
    const nwLen = lineText(line).replace(/\s/gu, '').length;
    const roleLength = sameLeft(line, partyRows[0])
      ? (lineText(line).replace(/\s/gu, '').match(ALIGNED_PARTY_ROLE_RE)?.[0].length ?? 0)
      : line.x0 > partyRows[0].x0 + line.height * 3
        ? 0
        : -1;
    return { line, roleLength, valueLen: roleLength >= 0 ? nwLen - roleLength : 0 };
  });
  const roleCount = result.filter((r) => r.roleLength > 0).length;
  if (
    roleCount < 2 ||
    result[0].roleLength <= 0 ||
    !result.every(({ roleLength, valueLen }) => roleLength >= 0 && valueLen > 0)
  )
    return [];
  const fullRows = result.filter((r) => r.valueLen >= 2);
  if (fullRows.length < 2) return [];
  const rightMed = median(fullRows.map((r) => r.line.x1));
  if (fullRows.some(({ line }) => Math.abs(line.x1 - rightMed) > line.height * 0.65)) return [];
  return result.map(({ line, roleLength }) => ({ line, roleLength }));
}
export function sourceIndent(
  run: LeadingSpaceRun | undefined,
  margin: number,
  line: Line,
  unit: number,
): string | null {
  if (
    !run ||
    Math.abs(run.x0 - margin) > 0.05 + 1e-7 ||
    Math.abs(run.x1 - line.x0) > 0.05 + 1e-7 ||
    !run.advances.length
  )
    return null;
  const units = run.advances.map((a) => a / unit);
  if (Math.abs(run.advances.reduce((a, b) => a + b, 0) - (run.x1 - run.x0)) > 0.05 + 1e-7) return null;
  if (units.some((u) => !Number.isFinite(u) || Math.min(Math.abs(u - 0.5), Math.abs(u - 1)) > 0.05 + 1e-7)) return null;
  return units.map((u) => (u > 0.75 ? '　' : ' ')).join('');
}
/** Only a literal leading run covered by the accepted full-row mark is underlined. */
export function markPrintedIndent(
  parts: Part[],
  line: Line,
  run: LeadingSpaceRun | undefined,
  unit: number | null,
): void {
  const part = parts[0],
    band = line.bands[0];
  if (
    !run ||
    unit === null ||
    !part ||
    part.origin !== 'geometry' ||
    part.item !== undefined ||
    line.parts.includes(part) ||
    !/^[ \u3000]+$/u.test(part.text) ||
    line.bands.length !== 1 ||
    line.x0 - band.x0 <= line.height * 0.35 ||
    !sameSourcePosition(part.x0, run.x0) ||
    !sameSourcePosition(part.x1, run.x1) ||
    !sameSourcePosition(band.x0, run.x0) ||
    band.x1 < line.x1 - 0.05 ||
    sourceIndent(run, part.x0, line, unit) !== part.text ||
    !line.parts.some((p) => /\S/u.test(p.text)) ||
    line.parts.some((p) => /\S/u.test(p.text) && !p.underline)
  )
    return;
  part.underline = true;
}
/** A framed bibliographic title is a field, not a sequence of independent rows. */
export function framedTitleWraps(page: Page, limit: number): Set<Line> {
  const wraps = new Set<Line>();
  if (
    page.number !== 1 ||
    limit < 3 ||
    page.image ||
    page.blank ||
    page.physicalTables?.length ||
    page.referenceTables?.length ||
    page.tablePreview ||
    page.issues.some((s) =>
      /\u975e\u6a2a\u66f8\u304d|\u8907\u6570\u6bb5\u30fb\u8868\u306e\u53ef\u80fd\u6027|\u8aad\u307f\u9806\u672a\u89e3\u6c7a/u.test(
        s,
      ),
    )
  )
    return wraps;
  const rows = page.lines.slice(0, limit),
    first = rows[0],
    date = rows.at(-1)!;
  const caseStart =
    /^(?:\u660e\u6cbb|\u5927\u6b63|\u662d\u548c|\u5e73\u6210|\u4ee4\u548c)[0-9\uff10-\uff19\u5143]+\u5e74[\uff08(][^\uff09)]+[\uff09)]\s*\u7b2c[0-9\uff10-\uff19]+\u53f7(?:[\u3001,\uff0c]\s*(?:(?:\u660e\u6cbb|\u5927\u6b63|\u662d\u548c|\u5e73\u6210|\u4ee4\u548c|\u540c)(?:[0-9\uff10-\uff19\u5143]+)?\u5e74)?(?:[\uff08(][^\uff09)]+[\uff09)]\s*)?\u7b2c[0-9\uff10-\uff19]+\u53f7)*\s+\S/u;
  const dated =
    /^(?:\u660e\u6cbb|\u5927\u6b63|\u662d\u548c|\u5e73\u6210|\u4ee4\u548c)[0-9\uff10-\uff19\u5143]+\u5e74[0-9\uff10-\uff19]+\u6708[0-9\uff10-\uff19]+\u65e5\s+.+(?:\u5224\u6c7a|\u6c7a\u5b9a|\u547d\u4ee4)$/u;
  if (
    !caseStart.test(lineText(first)) ||
    !dated.test(lineText(date).trimEnd()) ||
    !/\u4e8b\u4ef6$/u.test(lineText(rows.at(-2)!).trimEnd())
  )
    return wraps;
  const em = first.height,
    pitch = rows[1].y - first.y;
  if (
    pitch <= 0 ||
    !rows.every(
      (l, i) =>
        l.kind === 'body' &&
        sameLeft(first, l) &&
        Math.abs(l.height - em) <= em * 0.05 &&
        !hasSeparatedColumns(page, l) &&
        !l.bands.length &&
        (!i || (adjacentBody(rows[i - 1], l) && Math.abs(l.y - rows[i - 1].y - pitch) <= em * 0.05)),
    )
  )
    return wraps;
  const top = page.paths.filter(
    (b) =>
      b.y1 - b.y0 <= em * 0.15 &&
      b.y1 < first.y &&
      first.y - b.y1 <= em * 3 &&
      first.x0 - b.x0 >= 0 &&
      first.x0 - b.x0 <= em &&
      b.x1 >= first.x1,
  );
  const frame =
    top.find(
      (a) =>
        page.paths.some(
          (b) =>
            b.y1 - b.y0 <= em * 0.15 &&
            b.y0 > date.y &&
            b.y0 - date.y <= em * 2 &&
            Math.abs(a.x0 - b.x0) <= 0.5 &&
            Math.abs(a.x1 - b.x1) <= 0.5,
        ) && rows.every((l) => l.x0 >= a.x0 && l.x1 <= a.x1),
    ) ??
    page.frames?.find(
      (f) =>
        f.y0 < first.y &&
        first.y - f.y0 <= em * 3 &&
        f.y1 > date.y &&
        f.y1 - date.y <= em * 2 &&
        first.x0 - f.x0 >= 0 &&
        first.x0 - f.x0 <= em &&
        rows.every((l) => l.x0 >= f.x0 && l.x1 <= f.x1),
    );
  if (!frame) return wraps;
  for (let i = 0; i < rows.length - 2; i++) {
    const l = rows[i],
      next = rows[i + 1];
    if (
      l.x1 - l.x0 < em * 8 ||
      frame.x1 - l.x1 > em * 1.5 ||
      endsSentence(l, next) ||
      /^\s/u.test(lineText(next)) ||
      numberedRow.test(lineText(next)) ||
      caseStart.test(lineText(next)) ||
      dated.test(lineText(next))
    )
      return new Set();
    wraps.add(next);
  }
  return wraps;
}
/** A continuous pre-title parenthesis is structural evidence of a printed wrap. */
export function frontMatterWraps(
  page: Page,
  firstHeading: number,
  right: number,
): { wraps: Set<Line>; starts: Set<Line> } {
  const result = new Set<Line>(),
    starts = new Set<Line>();
  if (firstHeading < 0 || page.physicalTables?.length) return { wraps: result, starts };
  const heading = page.lines[firstHeading],
    title = page.lines.findIndex((line, index) => index < firstHeading && centeredTitle(line, heading));
  const limit = title < 0 ? firstHeading : title;
  const consume = (text: string, stack: string[]) => {
    for (const c of text) {
      if (c === '（' || c === '(') stack.push(c === '（' ? '）' : ')');
      else if (c === '）' || c === ')') {
        if (stack.pop() !== c) return false;
      }
    }
    return true;
  };
  for (let i = 0; i < limit; i++) {
    const stack: string[] = [],
      run: Line[] = [];
    const start = page.lines[i];
    if (start.kind !== 'body' || !consume(lineText(start), stack) || !stack.length) continue;
    for (let j = i + 1; j < limit; j++) {
      const previous = page.lines[j - 1],
        line = page.lines[j],
        text = lineText(line);
      if (
        !adjacentBody(previous, line) ||
        line.y <= previous.y ||
        !sameLeft(previous, line) ||
        previous.x1 - previous.x0 < previous.height * 8 ||
        right - previous.x1 > previous.height * 2 ||
        /^\s/u.test(text) ||
        numberedRow.test(text) ||
        !consume(text, stack)
      )
        break;
      run.push(line);
      if (!stack.length) {
        const dateField =
          title >= 0 &&
          /^[^\s（）()]{2,16}日[ \u3000]+[（(]/u.test(lineText(start)) &&
          /[）)][ \u3000]+(?:明治|大正|昭和|平成|令和)[0-9０-９元]+年[0-9０-９]+月[0-9０-９]+日$/u.test(
            text.trimEnd(),
          ) &&
          [start, ...run].every((row, k) => clearWrapRow(page, row, i + k));
        if (/[）)]$/u.test(text.trimEnd()) || dateField) {
          for (const continuation of run) result.add(continuation);
          i = j;
        }
        break;
      }
    }
  }
  if (title < 0 && /^(?:判決要旨|決定要旨)$/u.test(lineText(heading).replace(/\s/gu, ''))) {
    for (let i = 0; i < limit; i++) {
      const start = page.lines[i];
      if (start.kind !== 'body' || !/^[（(][^（）()]{2,14}[）)]\S/u.test(lineText(start))) continue;
      for (let j = i + 1; j < limit; j++) {
        const previous = page.lines[j - 1],
          line = page.lines[j],
          text = lineText(line);
        if (
          !adjacentBody(previous, line) ||
          line.y <= previous.y ||
          !sameLeft(start, line) ||
          previous.x1 - previous.x0 < previous.height * 8 ||
          right - previous.x1 > previous.height * 2 ||
          endsSentence(previous, line) ||
          /^\s/u.test(text) ||
          /^[（(○]/u.test(text) ||
          numberedRow.test(text)
        )
          break;
        result.add(line);
        i = j;
      }
    }
  }
  if (title >= 0 && title + 1 < firstHeading) {
    for (let i = title + 1; i < firstHeading; i++) {
      const stack: string[] = [],
        run: Line[] = [];
      const start = page.lines[i];
      if (start.kind !== 'body' || !consume(lineText(start), stack) || !stack.length) continue;
      const gap = start.parts.find(
        (p) => p.origin === 'geometry' && p.x0 > start.x0 && p.x1 - p.x0 >= start.height * 1.5,
      );
      const col = gap?.origin === 'geometry' ? gap.x1 : undefined;
      for (let j = i + 1; j < firstHeading; j++) {
        const previous = page.lines[j - 1],
          line = page.lines[j],
          text = lineText(line);
        const aligned =
          j === i + 1
            ? sameLeft(start, line) || (col !== undefined && Math.abs(line.x0 - col) <= line.height * 0.2)
            : sameLeft(run[0], line);
        if (
          !adjacentBody(previous, line) ||
          line.y <= previous.y ||
          !aligned ||
          previous.x1 - previous.x0 < previous.height * 8 ||
          right - previous.x1 > previous.height * 2 ||
          /^\s/u.test(text) ||
          numberedRow.test(text) ||
          !consume(text, stack)
        )
          break;
        run.push(line);
        if (!stack.length) {
          if (/[）)]$/u.test(text.trimEnd())) {
            starts.add(start);
            for (const continuation of run) result.add(continuation);
            i = j;
          }
          break;
        }
      }
    }
  }
  // A complete prose run is distinct from the independent bibliographic rows.
  if (!page.issues.some((s) => /複数段・表の可能性|画像描画|非横書き/u.test(s)))
    for (let i = 0; i < limit - 2; i++) {
      const start = page.lines[i],
        first = page.lines[i + 1];
      const shift = start.x0 - first.x0;
      if (
        start.kind !== 'body' ||
        numberedRow.test(lineText(start)) ||
        shift < start.height * 0.65 ||
        shift > start.height * 3 ||
        result.has(start) ||
        !adjacentBody(start, first)
      )
        continue;
      const run: Line[] = [];
      for (let j = i + 1; j < limit; j++) {
        const before = page.lines[j - 1],
          line = page.lines[j],
          text = lineText(line);
        if (
          !adjacentBody(before, line) ||
          line.y <= before.y ||
          !sameLeft(first, line) ||
          before.x1 - before.x0 < before.height * 8 ||
          right - before.x1 > before.height * 2 ||
          endsSentence(before, line) ||
          /^\s/u.test(text) ||
          numberedRow.test(text)
        )
          break;
        run.push(line);
        if (endsSentence(line)) {
          if (run.length >= 2) {
            starts.add(start);
            for (const continuation of run) result.add(continuation);
            i = j;
          }
          break;
        }
      }
    }
  if (title >= 0 && title + 1 < firstHeading) {
    const partyRolePrefix = PARTY_WRAP_PREFIX_RE;
    for (let i = title + 1; i + 1 < firstHeading; i++) {
      const a = page.lines[i],
        b = page.lines[i + 1];
      const aText = lineText(a).replace(/\s/gu, ''),
        bText = lineText(b);
      if (
        a.kind === 'body' &&
        b.kind === 'body' &&
        adjacentBody(a, b) &&
        b.y > a.y &&
        a.x1 - a.x0 >= a.height * 8 &&
        right - a.x1 <= a.height * 2 &&
        !endsSentence(a, b) &&
        a.x0 > b.x0 + a.height * 3 &&
        right - b.x1 > b.height * 2 &&
        !/^\s/u.test(bText) &&
        !numberedRow.test(bText) &&
        !hasSeparatedColumns(page, b) &&
        partyRolePrefix.test(aText) &&
        !partyRolePrefix.test(bText.replace(/\s/gu, ''))
      ) {
        result.add(b);
      }
    }
  }
  return { wraps: result, starts };
}
