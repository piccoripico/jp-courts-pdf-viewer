import type { PhysicalTable } from './paths.js';
import type { PositionedGlyph } from './source-glyphs.js';

export interface RawItem {
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
  dir: string;
  hasEOL: boolean;
  transform: number[];
  fontName?: string;
}
export interface Raster {
  data: Uint8ClampedArray;
  width: number;
  height: number;
  scale: number;
}
export interface Band {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}
export type Part = { text: string; underline: boolean; script?: 'sup' | 'sub'; page: number; line: number } & (
  | { origin: 'extracted'; item: number; start: number; end: number }
  | { origin: 'geometry'; x0: number; x1: number; item?: number; start?: number; end?: number }
  | { origin: 'glyph'; item: number; operator: number; glyphStart: number; glyphEnd: number; x0: number; x1: number }
  | { origin: 'source-glyph'; operator: number; glyphStart: number; glyphEnd: number; x0: number; x1: number }
  | { origin: 'line-break' }
  | { origin: 'inline-image'; x0: number; x1: number; image: PageImage }
);
export interface GlyphSpace {
  text: string;
  operator: number;
  glyphStart: number;
  glyphEnd: number;
  width: number;
}
export type SpaceProof = GlyphSpace | { gap: number };
/** An isolated ASCII space with physically adjacent nonwhite anchors. */
export function isolatedSpaceGap(
  previous: RawItem | undefined,
  item: RawItem,
  next: RawItem | undefined,
): number | null {
  if (!previous || !next || !/^ +$/u.test(item.text) || !/\S$/u.test(previous.text) || !/^\S/u.test(next.text))
    return null;
  if (
    ![previous, item, next].every(
      (i) => i.dir === 'ltr' && i.height > 0 && i.width >= 0 && Number.isFinite(i.x + i.y + i.width + i.height),
    )
  )
    return null;
  if (
    Math.abs(previous.y - item.y) > 0.05 ||
    Math.abs(next.y - item.y) > 0.05 ||
    Math.abs(previous.x + previous.width - item.x) > 0.05
  )
    return null;
  const gap = next.x - item.x;
  return gap > 0 ? gap : null;
}
/** A contradictory isolated space, with physically adjacent nonwhite anchors. */
export function spaceWidthConflict(
  previous: RawItem | undefined,
  item: RawItem,
  next: RawItem | undefined,
): number | null {
  const gap = isolatedSpaceGap(previous, item, next);
  return gap !== null && Math.abs(gap - item.width) > item.height * 0.2 ? gap : null;
}
export function spaceText(width: number, unit: number): string | null {
  if (!Number.isFinite(width) || !Number.isFinite(unit) || width <= 0 || unit <= 0) return null;
  const units = Math.round((width / unit) * 2);
  if (units < 1) return null;
  return '　'.repeat(Math.floor(units / 2)) + ' '.repeat(units % 2);
}
export function addIssue(page: Page, message: string) {
  if (!page.issues.includes(message)) page.issues.push(message);
}
export const canExportText = (pages: Page[]): boolean =>
  pages.some((p) => p.lines.some((l) => l.kind !== 'footer' && l.parts.some((part) => part.text.trim())));
export interface Line {
  x0: number;
  x1: number;
  y: number;
  height: number;
  kind: 'heading' | 'body' | 'footer';
  parts: Part[];
  bands: Band[];
  sourceGlyphs?: PositionedGlyph[];
  trailingSourceSpace?: true;
}
export interface PageImage {
  width: number;
  height: number;
  dataUrl: string;
  mono?: boolean;
}
export interface BlockImage {
  width: number;
  height: number;
  dataUrl: string;
  afterLine: number;
  band?: Band;
}
export interface Page {
  number: number;
  width: number;
  height: number;
  raw: RawItem[];
  paths: Band[];
  frames?: Band[];
  lines: Line[];
  issues: string[];
  physicalTables?: PhysicalTable[];
  referenceTables?: PhysicalTable[];
  tablePreview?: true;
  marginLineNumbers?: number[];
  blank?: true;
  image?: PageImage;
  blockImages?: BlockImage[];
}
export interface Block {
  kind: 'heading' | 'paragraph';
  parts: Part[];
  centered?: boolean;
}
export interface ImageItem {
  kind: 'image';
  page: number;
  image: PageImage;
  cropped?: boolean;
}
export interface TableCell {
  rowspan: number;
  colspan: number;
  parts: Part[];
}
export interface TableItem {
  kind: 'table';
  page: number;
  source: 'physical' | 'reference';
  index: number;
  reference: boolean;
  rows: (TableCell | null)[][];
  series?: [number, number];
}
export type DocumentItem = Block | ImageItem | TableItem;
export interface LeadingSpaceRun {
  x0: number;
  x1: number;
  advances: number[];
}
export type SourceLeadingSpaces = ReadonlyMap<number, ReadonlyMap<number, LeadingSpaceRun>>;
export type ImageBands = ReadonlyMap<number, readonly Band[]>;
export type LabelColumns = ReadonlyMap<number, ReadonlyMap<number, number>>;
export interface Restoration {
  leading: boolean;
  internal: boolean;
  paragraph: boolean;
}
export const defaultRestoration: Readonly<Restoration> = { leading: true, internal: true, paragraph: true };
export interface Geometry {
  x0: number;
  x1: number;
  y: number;
  height: number;
}
export interface IndexedItem {
  item: RawItem;
  index: number;
}
export const lineText = (line: Line) => line.parts.map((p) => p.text).join('');
// Terminal court naming: strict court heading, role/name rows, optional attestation.
// Keep the column detector active outside the complete terminal structure.
export function namingStart(lines: Line[]): number {
  const visible = lines
    .map((line, index) => ({ line, index }))
    .filter(({ line }) => line.kind !== 'footer' && lineText(line).trim());
  const jpName = '[\\p{Script=Han}\\p{Script=Hiragana}\\p{Script=Katakana}々ー]{2,12}';
  const nameRow =
    /^(裁判長裁判官|裁判官)[\s　]+[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}々ー]+(?:[\s　]+[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}々ー]+)*$/u;
  const roleOnly = /^(裁判長裁判官|裁判官)$/u;
  const bareName = new RegExp(`^${jpName}$`, 'u');
  const court =
    /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]+裁判所(?:第[一二三四五六七八九十〇０-９0-9]+(?:小法廷|民事部|刑事部|部)|大法廷)?$/u;
  const rowText = (line: Line | undefined) =>
    line?.kind === 'body' && !line.bands.length ? lineText(line).trim() : '';
  const role = (line: Line | undefined) => {
    const text = rowText(line);
    const match = text.match(nameRow);
    if (!match) return null;
    const name = text.slice(match[1].length).replace(/\s/gu, '');
    const size = Array.from(name).length;
    return size >= 2 && size <= 12 ? match[1] : null;
  };
  const consumeRole = (idx: number): { role: string; step: number } | null => {
    const single = role(visible[idx]?.line);
    if (single) return { role: single, step: 1 };
    const nameText = rowText(visible[idx]?.line).replace(/\s/gu, '');
    const labelText = rowText(visible[idx - 1]?.line).replace(/\s/gu, '');
    if (bareName.test(nameText) && roleOnly.test(labelText)) return { role: labelText, step: 2 };
    return null;
  };
  const attestation = new RegExp(
    `^裁判官\\s*${jpName}(?:(?:[、，]|及び)同?(?:裁判官)?\\s*${jpName})*は[、，]?[\\p{Script=Han}\\p{Script=Hiragana}\\p{Script=Katakana}々ー、，]{1,32}につき[、，]?署名押印することができない。$`,
    'u',
  );
  let i = visible.length - 1,
    hadAttestation = false;
  const tail = consumeRole(i);
  if (tail?.role === '裁判長裁判官' && attestation.test(rowText(visible[i - tail.step]?.line))) {
    i -= tail.step + 1;
    hadAttestation = true;
  }
  let roles = 0;
  for (let current = consumeRole(i); i >= 0 && current; current = consumeRole(i)) {
    roles++;
    i -= current.step;
  }
  if (i < 0 || roles < (hadAttestation ? 1 : 2) || !court.test(rowText(visible[i].line))) return -1;
  return visible[i].index;
}
export function alignedSpace(width: number, unit: number): string | null {
  const units = Math.round(width / unit);
  return units > 0 && Number.isFinite(units) && Math.abs(width / unit - units) <= 0.05 + 1e-7
    ? '　'.repeat(units)
    : null;
}
export const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
};
// Only homogeneous full-width characters are eligible for partial item splitting.
export const uniformFullwidth = /^[\u3000-\u303f\u3040-\u30ff\u3400-\u9fff\uf900-\ufaff\uff01-\uff60\uffe0-\uffe6]+$/u;
export const sameSourcePosition = (a: number, b: number) => Math.abs(a - b) <= 0.05 + 1e-7;
// Printed line labels are a separate source region, never a text-row prefix.
export interface MarginNumberLayout {
  width: number;
  height: number;
  right: number;
  size: number;
  font: string;
  firstY: number;
  pitch: number;
}
export function hasColumnGap(visible: RawItem[], height: number): boolean {
  return visible.some((item, i) => i > 0 && item.x - (visible[i - 1].x + visible[i - 1].width) > height * 3);
}
// A numbered row provides independent boundary evidence, not a case-specific correction.
export const KANJI_NUM_CHARS = '一二三四五六七八九十百〇';
export const ARABIC_KANJI_NUM_CHARS = `0-9０-９${KANJI_NUM_CHARS}`;
export const SECTION_HEADING_RE = new RegExp(`^第[${ARABIC_KANJI_NUM_CHARS}]+[ \u3000]`, 'u');
export const STANDALONE_APPENDIX_RE = new RegExp(
  `^(?:別紙[${ARABIC_KANJI_NUM_CHARS}]*|（別紙[${ARABIC_KANJI_NUM_CHARS}]*）|\(別紙[${ARABIC_KANJI_NUM_CHARS}]*\))$`,
  'u',
);
export const compoundNumber =
  /^[ \u3000]*(?:[0-9０-９一二三四五六七八九十百〇]+(?:[（(][0-9０-９一二三四五六七八九十百〇]+[）)]|[⑴-⒇])|(?:[（(][0-9０-９一二三四五六七八九十百〇]+[）)]|[⑴-⒇])[ア-ンｱ-ﾝ]|[（(][ア-ンｱ-ﾝ][）)][A-Za-zＡ-Ｚａ-ｚ])[ \u3000]+(?=\S)/u;
export const numberedRow = new RegExp(
  compoundNumber.source +
    '|' +
    /^[ \u3000]*(?:(?:第[0-9０-９一二三四五六七八九十百〇]+|[0-9０-９一二三四五六七八九十百〇]+|[ア-ンｱ-ﾝ][（(][ア-ンｱ-ﾝ][）)]|[ア-ンｱ-ﾝA-Za-zＡ-Ｚａ-ｚ]|[（(][0-9０-９一二三四五六七八九十百〇]+[）)]|[（(][ア-ンｱ-ﾝA-Za-zＡ-Ｚａ-ｚ][）)])[ \u3000]+(?=\S)|（[0-9０-９一二三四五六七八九十百〇]+）(?=\S)|[⑴-⒇①-⑳][ \u3000]+(?=\S))/u
      .source,
  'u',
);
export function endsSentence(lineOrText: Line | string, next?: Line): boolean {
  const text = (typeof lineOrText === 'string' ? lineOrText : lineText(lineOrText)).trimEnd();
  if (next && /[0-9０-９][．.]$/u.test(text) && /^[0-9０-９]/u.test(lineText(next))) return false;
  if (next && /[。．！？.!?]$/u.test(text) && !numberedRow.test(lineText(next))) {
    let depth = 0;
    for (const c of text) {
      if (c === '（' || c === '(') depth++;
      else if (c === '）' || c === ')') depth = Math.max(0, depth - 1);
    }
    if (depth > 0) return false;
  }
  return /[。．！？.!?][）)」』]*(?:[（(][^（）()\n]{1,40}[）)])*$/u.test(text);
}
export function adjacentBody(a: Line | undefined, b: Line): a is Line {
  return (
    !!a &&
    a.kind === 'body' &&
    b.kind === 'body' &&
    Math.abs(a.height - b.height) <= b.height * 0.05 &&
    Math.abs(a.y - b.y) <= Math.max(a.height, b.height) * 2.8
  );
}
export const sameLeft = (a: Line, b: Line) => Math.abs(a.x0 - b.x0) <= Math.min(a.height, b.height) * 0.2 + 1e-7;
/** Word opening-bracket kerning shifts lines starting with 「『（【〔《 slightly left (<= 0.45em). */
export const bracketSameLeft = (before: Line, line: Line) => {
  if (sameLeft(before, line)) return true;
  const dx = line.x0 - before.x0,
    em = Math.min(before.height, line.height);
  return dx > 0 && dx <= em * 0.45 + 1e-7 && /^[「『（【〔《]/u.test(lineText(before));
};
export type NumberedLine = (line: Line) => boolean;
export const patentLabel = (line: Line) =>
  /^[ \u3000]*【[0-9０-９]+】(?=\S)/u.test(lineText(line))
    ? 'bracket'
    : /^[ \u3000]*[0-9０-９]+[A-Za-zＡ-Ｚａ-ｚ][0-9０-９]*(?:[’′'][0-9０-９]*)?[ \u3000]+(?=\S)/u.test(lineText(line))
      ? 'alphanumeric'
      : null;
export function hasSeparatedColumns(page: Page, line: Line): boolean {
  const ids = new Set(line.parts.flatMap((p) => ('item' in p && p.item !== undefined ? [p.item] : [])));
  const visible = [...ids]
    .map((i) => page.raw[i])
    .filter((i) => i?.text.trim() && i.width > 0)
    .sort((a, b) => a.x - b.x);
  return hasColumnGap(visible, line.height);
}
export interface BodyRegion {
  right: number;
  ordinary: boolean;
  section: number;
  disposition: boolean;
  peers: Line[];
  leadingTail?: true;
}
export const columnWarning = '複数段・表の可能性: 読み順未解決';
export const unsupportedPage = (page: Page) =>
  !!page.physicalTables?.length || page.issues.some((s) => /画像描画|非横書き|罫線付きの表・格子構造/u.test(s));
/** Compound enumeration labels require a repeated physical hanging column. */
export function compoundLabel(
  line: Line,
): { family: string; token: string; end: number; deep: boolean; glyphColumn?: true } | null {
  const text = lineText(line);
  const separated = text.match(
    /^[ \u3000]*(([\p{Script=Han}][0-9０-９]+)[A-Za-zＡ-Ｚａ-ｚ][0-9０-９]*[’′']?)[ \u3000]+(?=\S)/u,
  );
  if (separated)
    return {
      family: 'reference:' + separated[2].normalize('NFKC'),
      token: separated[1].normalize('NFKC'),
      end: separated[0].length,
      deep: true,
    };
  const unseparated = text.match(
    /^[ \u3000]*(([\p{Script=Han}][0-9０-９]+)[A-Za-zＡ-Ｚａ-ｚ][0-9０-９]*[’′'])(?=[\p{L}\p{N}])/u,
  );
  if (unseparated)
    return {
      family: 'reference:' + unseparated[2].normalize('NFKC'),
      token: unseparated[1].normalize('NFKC'),
      end: unseparated[0].length,
      deep: true,
      glyphColumn: true,
    };
  const circled = text.match(
    /^[ \u3000]*(([0-9０-９]+)[ⓐ-ⓩⒶ-Ⓩ][0-9０-９]*[’′']?)(?:[ \u3000]+|(?<=[’′']))(?=[\p{L}\p{N}])/u,
  );
  if (circled)
    return {
      family: 'circled:' + circled[2].normalize('NFKC'),
      token: circled[1],
      end: circled[0].length,
      deep: false,
    };
  const prime = text.match(/^[ \u3000]*([A-Za-zＡ-Ｚａ-ｚ][’′'])(?:[ \u3000]*)(?=[\p{L}\p{N}])/u);
  return prime ? { family: 'prime', token: prime[1].normalize('NFKC'), end: prime[0].length, deep: false } : null;
}
/** Ephemeral positive source-layout evidence for the search consumer, not part of exported text. */
export interface NavigationEvidence {
  pageWraps: Map<Line, Line>;
  localWraps: Set<Line>;
  judgmentStarts: Set<Line>;
}
export function clonePagesForLayout(pages: readonly Page[]): Page[] {
  return pages.map((page) => ({ ...page, issues: [...page.issues], lines: page.lines.map((line) => ({ ...line })) }));
}
