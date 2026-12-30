import { pdfUrl, defaultRestoration, type Part, type Restoration, type DocumentItem } from '../layout/core.js';
import { imageCaption, tableCaption } from '../export/serialize.js';
import { isAnchor, type Anchor } from './navigation.js';
import { statuteLabel, statuteSuffix, historicalQualifier, versionQualifier } from './statute.js';
export interface Entry {
  id?: string;
  core?: boolean;
  label: string;
  url?: string;
  note?: string;
  match?: string;
  anchor?: Anchor;
  references?: { label: string; url: string }[];
}
export interface Group {
  title: string;
  items: Entry[];
}
export interface CaseRecord {
  source: string;
  detail?: number;
  groups: Group[];
}
export const lawGroup = '参照法令';
export function lawSections(items: Entry[]) {
  const indexed = items.map((entry, index) => ({ entry, index }));
  return [true, false]
    .map((core) => ({ core, items: indexed.filter((x) => x.entry.core === core) }))
    .filter((x) => x.items.length);
}
export type Theme = 'auto' | 'light' | 'dark';
const sansFallback = [
  '"BIZ UDGothic"',
  '"Meiryo"',
  '"Noto Sans JP"',
  '"Noto Sans CJK JP"',
  '"Yu Gothic UI"',
  'system-ui',
  'sans-serif',
];
const serifFallback = [
  '"BIZ UDMincho"',
  '"BIZ UDMincho Medium"',
  '"Yu Mincho"',
  '"Noto Serif JP"',
  '"Noto Serif CJK JP"',
  '"IPAMincho"',
  'serif',
];
const fontStack = (families: string[], fallback: string[]) =>
  [...new Set([...families.map((f) => `"${f}"`), ...fallback])].join(',');
const sansFont = (family: string) => fontStack([family], sansFallback);
const serifFont = (...families: string[]) => fontStack(families, serifFallback);
export const fonts: Record<string, string> = {
  sans: 'sans-serif',
  'biz-udp': sansFont('BIZ UDPGothic'),
  'biz-ud': sansFont('BIZ UDGothic'),
  'biz-mincho': serifFont('BIZ UDPMincho'),
  'biz-ud-mincho': serifFont('BIZ UDMincho', 'BIZ UDMincho Medium'),
  meiryo: sansFont('Meiryo'),
  'meiryo-ui': sansFont('Meiryo UI'),
  gothic: sansFont('Yu Gothic'),
  'yu-mincho': serifFont('Yu Mincho'),
  serif: 'serif',
};
export type FontFamily = string;
interface BundledFont {
  id: string;
  family: string;
  label: string;
  kind: 'sans' | 'serif';
}
const plainFontName = (value: unknown): value is string =>
  typeof value === 'string' &&
  value.trim() === value &&
  value.length > 0 &&
  value.length <= 100 &&
  !/["\\<>]/u.test(value) &&
  !Array.from(value, (c) => c.charCodeAt(0)).some((n) => n < 0x20 || n === 0x7f);
export function registerBundledFonts(value: unknown): { id: string; label: string }[] {
  if (!Array.isArray(value)) throw new Error('Invalid bundled font catalog');
  const seen = new Set<string>(),
    families = new Set<string>(),
    additions: BundledFont[] = [];
  for (const raw of value) {
    const f = raw as Partial<BundledFont> | null;
    if (
      !f ||
      typeof f.id !== 'string' ||
      !/^[a-z0-9][a-z0-9-]{0,63}$/.test(f.id) ||
      !plainFontName(f.family) ||
      !plainFontName(f.label) ||
      (f.kind !== 'sans' && f.kind !== 'serif') ||
      seen.has(f.id) ||
      families.has(f.family.toLowerCase())
    )
      throw new Error('Invalid bundled font entry');
    const family = f.family.toLowerCase();
    seen.add(f.id);
    families.add(family);
    if (Object.hasOwn(fonts, f.id)) {
      if (
        !fonts[f.id].startsWith(`"${f.family}",`) ||
        !fonts[f.id].endsWith(f.kind === 'serif' ? ',serif' : ',sans-serif')
      )
        throw new Error('Bundled font conflicts with existing selection');
    } else {
      if (
        !f.id.startsWith('bundled-') ||
        Object.values(fonts).some((stack) => stack.toLowerCase().startsWith(`"${family}",`))
      )
        throw new Error('Invalid new bundled font selection');
      additions.push(f as BundledFont);
    }
  }
  for (const f of additions) fonts[f.id] = f.kind === 'serif' ? serifFont(f.family) : sansFont(f.family);
  return additions.map(({ id, label }) => ({ id, label }));
}
export type ReferenceKind = 'law' | 'case' | 'term';
export type HighlightKind = ReferenceKind | 'underline';
export const highlightKinds = ['underline', 'law', 'case', 'term'] as const;
export const colorThemes = ['light', 'dark'] as const;
export type ReferenceStyle = 'color' | 'dotted' | 'background' | 'outline' | 'off';
export type ReadingWidth = 'full' | 'standard' | 'narrow';
export type ReadingMode = 'normal' | 'low-vision' | 'reading';
export type StyleMode = 'lines' | 'color';
export type HighlightColors = Record<HighlightKind, Record<(typeof colorThemes)[number], string>>;
export interface Settings {
  restoration: Restoration;
  theme: Theme;
  fontFamily: FontFamily;
  fontSize: number;
  inlineSupport: boolean;
  panelSide: 'left' | 'right';
  panelWidth: number;
  lineHeight: number;
  letterSpacing: number;
  paragraphSpacing: number;
  readingWidth: ReadingWidth;
  highContrast: boolean;
  readingMode: ReadingMode | 'custom';
  styleMode: StyleMode | 'custom';
  referenceStyles: Record<HighlightKind, ReferenceStyle>;
  referenceColors: HighlightColors;
}
export const defaults: Settings = {
  restoration: { ...defaultRestoration },
  theme: 'auto',
  fontFamily: 'biz-ud',
  fontSize: 18,
  inlineSupport: true,
  panelSide: 'right',
  panelWidth: 440,
  lineHeight: 1.9,
  letterSpacing: 0,
  paragraphSpacing: 0.9,
  readingWidth: 'full',
  highContrast: false,
  readingMode: 'normal',
  styleMode: 'lines',
  referenceStyles: { underline: 'off', law: 'dotted', case: 'dotted', term: 'dotted' },
  referenceColors: {
    law: { light: '#005f86', dark: '#80dcff' },
    case: { light: '#8b4c09', dark: '#ffc480' },
    term: { light: '#5540a0', dark: '#c8b5ff' },
    underline: { light: '#ad2027', dark: '#ff9195' },
  },
};
const numberIn = (value: unknown, min: number, max: number, fallback: number) =>
  typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max ? value : fallback;
const style = (value: unknown, fallback: ReferenceStyle): ReferenceStyle =>
  value === 'color' || value === 'off' || value === 'dotted' || value === 'background' || value === 'outline'
    ? value
    : fallback;
const hexColor = (value: unknown, fallback: string) =>
  typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : fallback;
const readingKeys = [
  'fontSize',
  'lineHeight',
  'letterSpacing',
  'paragraphSpacing',
  'readingWidth',
  'highContrast',
] as const;
export function settingsFrom(value: unknown): Settings {
  const v = (value && typeof value === 'object' ? value : {}) as Partial<Settings>;
  const result: Settings = {
    restoration: {
      leading: typeof v.restoration?.leading === 'boolean' ? v.restoration.leading : true,
      internal: typeof v.restoration?.internal === 'boolean' ? v.restoration.internal : true,
      paragraph: typeof v.restoration?.paragraph === 'boolean' ? v.restoration.paragraph : true,
    },
    theme: v.theme === 'light' || v.theme === 'dark' ? v.theme : 'auto',
    fontFamily:
      typeof v.fontFamily === 'string' && Object.hasOwn(fonts, v.fontFamily) ? v.fontFamily : defaults.fontFamily,
    fontSize: typeof v.fontSize === 'number' && Number.isInteger(v.fontSize) ? numberIn(v.fontSize, 6, 64, 18) : 18,
    inlineSupport: typeof v.inlineSupport === 'boolean' ? v.inlineSupport : true,
    panelSide: v.panelSide === 'left' ? 'left' : 'right',
    panelWidth: numberIn(v.panelWidth, 320, 760, defaults.panelWidth),
    lineHeight: numberIn(v.lineHeight, 1.4, 2.8, defaults.lineHeight),
    letterSpacing: numberIn(v.letterSpacing, 0, 0.15, 0),
    paragraphSpacing: numberIn(v.paragraphSpacing, 0.5, 2, defaults.paragraphSpacing),
    readingWidth: v.readingWidth === 'standard' || v.readingWidth === 'narrow' ? v.readingWidth : 'full',
    highContrast: v.highContrast === true,
    readingMode:
      v.readingMode === 'custom' || v.readingMode === 'low-vision' || v.readingMode === 'reading'
        ? v.readingMode
        : 'normal',
    styleMode: v.styleMode === 'custom' || v.styleMode === 'color' ? v.styleMode : 'lines',
    referenceStyles: Object.fromEntries(
      highlightKinds.map((k) => [
        k,
        style(
          k === 'underline' && v.referenceStyles?.[k] === 'dotted' ? undefined : v.referenceStyles?.[k],
          defaults.referenceStyles[k],
        ),
      ]),
    ) as Settings['referenceStyles'],
    referenceColors: Object.fromEntries(
      highlightKinds.map((k) => [
        k,
        Object.fromEntries(
          colorThemes.map((t) => [t, hexColor(v.referenceColors?.[k]?.[t], defaults.referenceColors[k][t])]),
        ),
      ]),
    ) as HighlightColors,
  };
  result.readingMode = currentReadingMode(result);
  result.styleMode = currentStyleMode(result);
  return result;
}
export function readingPreset(mode: ReadingMode, current: Settings): Settings {
  const base = {
    ...current,
    readingMode: mode,
    fontSize: 18,
    lineHeight: 1.9,
    letterSpacing: 0,
    paragraphSpacing: 0.9,
    readingWidth: 'full' as const,
    highContrast: false,
  };
  if (mode === 'low-vision')
    return {
      ...base,
      fontSize: 32,
      lineHeight: 2.1,
      letterSpacing: 0.05,
      paragraphSpacing: 1.2,
      readingWidth: 'standard',
      highContrast: true,
    };
  if (mode === 'reading')
    return {
      ...base,
      fontSize: 22,
      lineHeight: 2.2,
      letterSpacing: 0.09,
      paragraphSpacing: 1.4,
      readingWidth: 'narrow',
    };
  return base;
}
export function panelBounds(width: number) {
  return { min: 320, max: Math.max(320, Math.min(760, width - 368)) };
}
export function effectivePanelWidth(preferred: number, width: number) {
  const { min, max } = panelBounds(width);
  return Math.round(Math.max(min, Math.min(max, preferred)));
}
export function currentReadingMode(settings: Settings): ReadingMode | 'custom' {
  const mode = settings.readingMode;
  if (mode === 'custom') return mode;
  const preset = readingPreset(mode, settings);
  return readingKeys.every((key) => settings[key] === preset[key]) ? mode : 'custom';
}
export function stylePreset(mode: StyleMode, current: Settings): Settings {
  return {
    ...current,
    styleMode: mode,
    referenceStyles:
      mode === 'color'
        ? { law: 'color', case: 'color', term: 'color', underline: 'color' }
        : { ...defaults.referenceStyles },
    referenceColors: structuredClone(defaults.referenceColors),
  };
}
const sameHighlights = (a: Settings, b: Settings) =>
  highlightKinds.every(
    (k) =>
      a.referenceStyles[k] === b.referenceStyles[k] &&
      colorThemes.every((t) => a.referenceColors[k][t] === b.referenceColors[k][t]),
  );
export function currentStyleMode(settings: Settings): StyleMode | 'custom' {
  const mode = settings.styleMode;
  if (mode === 'custom') return mode;
  return sameHighlights(settings, stylePreset(mode, settings)) ? mode : 'custom';
}
export function manualSettings(previous: Settings, next: Settings): Settings {
  return {
    ...next,
    readingMode: readingKeys.some((k) => previous[k] !== next[k]) ? 'custom' : previous.readingMode,
    styleMode: !sameHighlights(previous, next) ? 'custom' : previous.styleMode,
  };
}
// Presentation only: retain the source labels and all item-level notes in the index.
// Display labels grounded in the original ontology and source display configuration.
const sourceHeadings: Record<string, string> = {
  '同じ判例（重複掲載）': '同じ判例（裁判例検索に重複掲載）',
  '参照事件（抽出）': 'この判例が参照している事件',
  '引用判例（照合済み）': 'この判例が参照している判例',
  '争点・判断（機械抽出）': '争点',
  '参照判例集（抽出）': 'この判例が参照している判例集の巻号頁',
  '原審判例（直接）': '原審の判例',
  '上訴審判例（直接）': '上訴審の判例',
  不服申立ての対象判例: 'この判例が不服申立ての対象にした判例',
  不服申立ての判例: 'この判例を不服申立ての対象にした判例',
  '罰条（罪名から推定）': '罰条（罪名から補ったもの）',
  特許情報: '参照特許',
  '参照法条（裁判所メタデータ）': '参照法条',
  '判例変更（後の変更判例・機械抽出）': 'この判例を変更した判例',
  '判例変更（該当文・機械抽出）': 'この判例に記載された判例変更の文',
  '判例変更（変更した先例・機械抽出）': 'この判例が変更した判例',
  '判例変更（対象事件・機械抽出）': 'この判例が変更した判例（事件番号等）',
  通称: '通称',
  参照法令: '参照している法令',
  '被引用判例（照合済み）': 'この判例を参照している判例',
  争点別参照法条: '論点の条',
};
const sourceFields: Record<string, Record<string, string>> = {
  事件情報: {
    裁判結果: '裁判の結果',
    高裁判例集掲載: '高裁判例集登載巻・号・頁',
    原審年月日: '原審裁判年月日',
    判例集掲載: '判例集等巻・号・頁',
    上告提起等: '上告提起等の有無',
    上告審結果: '上告審の結果',
  },
  '事件の分類（機械推定を含む）': {
    '分野（規則）': '分野（規則的に付与）',
    '分野（トピック）': '分野（トピックから付与）',
    '分野（人手）': '分野',
  },
  '法的論点・トピック（機械分類）': {
    '法的論点（強）': '法的論点',
    法的論点候補: '法的論点（候補）',
    'トピック（強・中）': 'トピック（確かさ 強・中）',
  },
  '刑事・量刑（機械抽出）': {
    '刑期（月・複数被告人の場合は最長）': '刑期（月）',
    '量刑の確定状況（収録時）': '量刑の確定の状況',
    '求刑（月）': '求刑の刑期（月）',
    求刑の記載: '求刑',
    '罰金・科料（円）': '罰金・科料の額（円）',
  },
  'PDF品質（知識グラフ）': {
    画像のみのページ数: 'PDFのうち画像だけのページの数',
    OCRページ数: 'OCRでテキストにしたページの数',
    PDFの特徴: '文書の特徴',
  },
  特許情報: {
    発明等の名称: '発明等の名称等',
  },
};
const sourceNotes: Record<string, Record<string, string>> = {
  参照法令: {
    '最終改正施行日（法令全体）': '最終改正の施行日',
    現行状態: '条の状態',
    現行見出し: '条見出し',
    廃止法令番号: '廃止した法令',
    後継法令: '後継の法令',
    現行共通見出し: '共通見出し',
    新法への切替日: '新しい法令への切替日',
  },
  '同じ判例（重複掲載）': {
    裁判例ID: 'hanrei_id',
    裁判例: 'hanrei_id',
  },
  '引用判例（照合済み）': {
    裁判例ID: 'hanrei_id',
    裁判例: 'hanrei_id',
  },
  不服申立ての対象判例: {
    裁判例ID: 'hanrei_id',
    裁判例: 'hanrei_id',
  },
  不服申立ての判例: {
    裁判例ID: 'hanrei_id',
    裁判例: 'hanrei_id',
  },
  '類似判例（機械推定）': {
    裁判例ID: 'hanrei_id',
    '類似度（同一判例内の候補間のみ比較）': '類似度',
    共通参照法令: '共通の参照法令',
    共通キーワード: '共通のキーワード',
    共通引用判例: '共通の参照判例',
    裁判例: 'hanrei_id',
  },
  '争点・判断（機械抽出）': {
    判断開始文: 'その争点を判断した最初の段落の頭',
    判断箇所: 'その争点を判断したか',
    結論: '争点の結論',
    根拠文: '争点の結論の文',
    特徴語: '争点に特有の語',
    争点の名前: '争点の名前',
    争点の型: '争点の型',
    争点の規範: '争点の規範',
    争点の結論の理由: '争点の結論の理由',
    理由の出どころ: '理由の出どころ',
    結論が有利な側: '結論が有利な側',
    争点の文: '争点の節の文',
    対応判示事項: '争点の判示事項',
    '対応判示事項（機械対応）': '争点の判示事項',
    '結論（機械推定・正確性未確認）': '争点の結論',
    '結論の文（機械抽出）': '争点の結論の文',
    関連法条: '論点の条',
    根拠区分: '争点の結論の出どころ',
  },
  '原審判例（直接）': {
    裁判例ID: 'hanrei_id',
    裁判例: 'hanrei_id',
  },
  '上訴審判例（直接）': {
    裁判例ID: 'hanrei_id',
    裁判例: 'hanrei_id',
  },
  '刑事・量刑（機械抽出）': {
    '未決勾留算入（日）': '算入された未決勾留日数（日）',
    '執行猶予（月）': '執行猶予の期間（月）',
    判断: '有罪以外の判決',
    裁判例ID: 'hanrei_id',
    裁判例: 'hanrei_id',
  },
  '関連用語（法律トピック）': {
    上位トピック: '上位のトピック',
    上位語: '上位のトピック',
  },
  'PDF品質（知識グラフ）': {
    箇所数: '箇所の数',
    実例: '最初の箇所の前後',
  },
  '被引用判例（照合済み）': {
    裁判例ID: 'hanrei_id',
    裁判例: 'hanrei_id',
  },
  '個別意見（機械抽出）': {
    作成者: '意見を述べた裁判官',
    同調者: '同調した裁判官',
  },
  '判例変更（後の変更判例・機械抽出）': {
    裁判例ID: 'hanrei_id',
    裁判例: 'hanrei_id',
  },
  '判例変更（変更した先例・機械抽出）': {
    裁判例ID: 'hanrei_id',
    裁判例: 'hanrei_id',
  },
  '判例変更（対象事件・機械抽出）': {
    裁判例ID: 'hanrei_id',
    裁判例: 'hanrei_id',
  },
  '関連用語（論点キーワード）': {
    上位トピック: '上位のトピック',
    上位語: '上位のトピック',
  },
};
const detailName = (group: string, name: string) => sourceNotes[group]?.[name] ?? name;
const displayQualifiers = new Set([
  '抽出',
  '機械抽出',
  '機械推定',
  '機械推定を含む',
  '機械分類',
  '裁判所メタデータ',
  '照合済み',
]);
export function groupHeading(title: string): { label: string } {
  if (Object.hasOwn(sourceHeadings, title)) return { label: sourceHeadings[title] };
  if (title === 'PDF品質（知識グラフ）') return { label: title };
  const match = title.match(/^(.*?)（([^（）]+)）$/u);
  if (!match) return { label: title };
  const parts = match[2].split('・');
  if (!displayQualifiers.has(parts.at(-1)!)) return { label: title };
  const qualifier = parts.slice(0, -1).join('・');
  return { label: match[1] + (qualifier ? `（${qualifier}）` : '') };
}
const fieldGroups: Record<string, string[]> = {
  事件情報: [
    '事件番号',
    '事件名',
    '裁判所',
    '裁判年月日',
    '口頭弁論終結日',
    '裁判種別',
    '裁判結果',
    '判決結果',
    '原審裁判所',
    '原審事件番号',
    '原審年月日',
    '部名',
    '判例集掲載',
    '高裁判例集掲載',
    '原審結果',
    '上告提起等',
    '上告審結果',
    '分野',
    '事件種類',
    '事件種別',
    '訴訟類型',
    '掲載誌',
  ],
  '事件の分類（機械推定を含む）': [
    '審級',
    '手続',
    '事件の種類',
    '裁判の種類',
    '裁判の結果',
    '分野（人手）',
    '分野（規則）',
    '分野（トピック）',
  ],
  '法的論点・トピック（機械分類）': ['法的論点（強）', '法的論点候補', 'トピック（強・中）', 'トピック'],
  '刑事・量刑（機械抽出）': [
    '罪名',
    '量刑の種類',
    '刑期（月・複数被告人の場合は最長）',
    '量刑の確定状況（収録時）',
    '罰金・科料（円）',
    '求刑（月）',
    '求刑の記載',
  ],
  特許情報: ['権利種別', '発明等の名称'],
  'PDF品質（知識グラフ）': ['画像のみのページ数', 'OCRページ数', '原典の抽出方式', 'PDF化の誤り', 'PDFの特徴'],
};
export function fieldValue(title: string, label: string): { name: string; value: string } | null {
  const i = label.indexOf(': ');
  if (i < 0 || !fieldGroups[title]?.includes(label.slice(0, i))) return null;
  const name = label.slice(0, i);
  return { name: sourceFields[title]?.[name] ?? name, value: label.slice(i + 2) };
}
// UI projection only. Source index and its provenance remain immutable.
export function presentationNotes(note: string): string {
  return note
    .split(/(\n| \/ )/u)
    .map((part) => (part === '刑のある原審（機械抽出）' ? '刑のある原審' : part))
    .join('');
}
export function issueFields(note: string): { name: string; value: string }[] {
  const group = '争点・判断（機械抽出）';
  return presentationNotes(note)
    .split('\n')
    .filter(Boolean)
    .flatMap((line) => {
      if (line === '判断箇所あり（機械推定）') return [{ name: 'その争点を判断したか', value: 'あり' }];
      const at = line.indexOf(': ');
      if (at < 0) return [{ name: '補足', value: line }];
      const name = line.slice(0, at),
        value = line.slice(at + 2);
      const boundary = name === '結論（機械推定・正確性未確認）' ? value.indexOf(' / 根拠区分: ') : -1;
      return boundary < 0
        ? [{ name: detailName(group, name), value }]
        : [
            { name: detailName(group, name), value: value.slice(0, boundary) },
            { name: detailName(group, '根拠区分'), value: value.slice(boundary + ' / 根拠区分: '.length) },
          ];
    });
}
/** Change only recognised generated captions, never a free source value. */
export function entryCaption(group: string, label: string): string {
  if (group === '刑事・量刑（機械抽出）' && /^判断・刑罰 \d+（原典の関係ノード、被告人名非収録）$/u.test(label))
    return '被告人ごとの判決';
  return label;
}
export function noteForDisplay(group: string, note: string): string {
  const names = sourceNotes[group];
  if (!names) return note;
  // A generated ID is a separate token; recognised structured prefixes are
  // replaced only at segment boundaries. Source text in other groups is untouched.
  return note
    .split(/(\n| \/ )/u)
    .map((part) => {
      if (names.裁判例ID && /^裁判例 \d+$/u.test(part)) return 'hanrei_id: ' + part.slice(4);
      const at = part.indexOf(': ');
      if (at < 0) return part;
      const name = part.slice(0, at);
      return Object.hasOwn(names, name) ? names[name] + part.slice(at) : part;
    })
    .join('');
}
/** Display the exact similarity note values as fields; preserve an unrecognised prefix. */
export function similarCaseFields(note: string): { name: string; value: string }[] {
  const fields =
    / \/ (?=(?:順位|類似度（同一判例内の候補間のみ比較）|算出方法|共通参照法令|共通引用判例|共通キーワード): )/u;
  return note
    .split(fields)
    .filter(Boolean)
    .flatMap((part) => {
      const caseId = /^裁判例 (\d+)$/u.exec(part);
      if (caseId) return [{ name: 'hanrei_id', value: caseId[1] }];
      const at = part.indexOf(': ');
      if (at < 0) return [{ name: '補足', value: part }];
      const key = part.slice(0, at);
      if (key === '算出方法') return [];
      return [{ name: detailName('類似判例（機械推定）', key), value: part.slice(at + 2) }];
    });
}
export function lawFields(note: string): { name: string; value: string }[] {
  const parts = presentationNotes(note).split(' / ').filter(Boolean);
  const fields: { name: string; value: string }[] = [];
  for (const part of parts) {
    const split = part.indexOf(': ');
    const value = split < 0 ? part : part.slice(split + 2);
    if (split < 0 && ['現行状態', '現行見出し', '現行共通見出し'].some((key) => parts.includes(key + ': ' + value)))
      continue;
    const name =
      split < 0
        ? ['現行', '削除', '現行に無い条', '廃止法令'].includes(value)
          ? '状態'
          : '補足'
        : part.slice(0, split);
    const display = detailName(lawGroup, name);
    if (!fields.some((f) => f.name === display && f.value === value)) fields.push({ name: display, value });
  }
  return fields;
}
export function referencePresentation(label: string): { prefix?: string; text: string } {
  if (label === '条文解説（Wikibooks・外部資料、存在未確認）') return { prefix: 'Wikibooks：', text: '条の解説' };
  if (label === '特許公報（外部資料）') return { prefix: 'Google Patents：', text: '特許公報' };
  return { text: label };
}
export function referenceLabel(label: string): string {
  const { prefix, text } = referencePresentation(label);
  return (prefix ?? '') + text;
}
export function shardName(id: string): string {
  pdfUrl(id);
  return id.padStart(2, '0').slice(-2) + '.json.gz';
}
const object = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
export async function decodeGzipJson(response: Response, label: string): Promise<unknown> {
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  if (!response.body) throw new Error(`${label}のデータがありません`);
  return new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).json();
}
export async function decodeShard(response: Response): Promise<Record<string, unknown>> {
  const records: unknown = await decodeGzipJson(response, '判例索引');
  if (!object(records) || Object.entries(records).some(([id, record]) => !/^\d+$/u.test(id) || !object(record)))
    throw new Error('判例索引の形式が不正です');
  return records;
}
export interface PageSpan {
  page: number;
  start: number;
  end: number;
}
/** Source pages from retained parts; offsets approximate a spanning block's visual height. */
export function itemPageSpans(item: DocumentItem): PageSpan[] {
  if (item.kind === 'image' || item.kind === 'table') return [{ page: item.page, start: 0, end: 1 }];
  const total = item.parts.reduce((sum, p) => sum + p.text.length, 0);
  if (!total) return [];
  const spans: PageSpan[] = [];
  let offset = 0;
  for (const p of item.parts) {
    if (!p.text.length) continue;
    const start = offset / total;
    offset += p.text.length;
    const end = offset / total,
      last = spans.at(-1);
    if (last?.page === p.page) last.end = end;
    else spans.push({ page: p.page, start, end });
  }
  return spans;
}
export function pageAtPosition(spans: PageSpan[], position: number): number | null {
  return (spans.find((p) => position < p.end) ?? spans.at(-1))?.page ?? null;
}
export function positionForPage(spans: PageSpan[], page: number): number | null {
  return (spans.find((p) => p.page === page) ?? spans.find((p) => p.page > page) ?? spans.at(-1))?.start ?? null;
}

const safeReference = (url: string): boolean =>
  /^https:\/\/www\.courts\.go\.jp\/assets\/hanrei\/hanrei-pdf-[0-9]+\.pdf$/.test(url) ||
  /^https:\/\/laws\.e-gov\.go\.jp\/law\/[0-9]{3}(?:[A-Z]{2}[0-9]{10}|CONSTITUTION)$/.test(url);
const safeExternalReference = (url: string): boolean =>
  /^https:\/\/ja\.wikibooks\.org\/wiki\/[^?#\s]+$/.test(url) ||
  /^https:\/\/patents\.google\.com\/patent\/[A-Za-z0-9]+$/.test(url);
export function caseRecord(value: unknown, id: string): CaseRecord | null {
  const source = pdfUrl(id);
  if (!object(value)) throw new Error('判例索引の形式が不正です');
  if (!Object.hasOwn(value, id)) return null;
  const record = value[id];
  if (!object(record) || record.source !== source || !Array.isArray(record.groups))
    throw new Error('判例索引とPDFのIDが一致しません');
  if (
    record.detail !== undefined &&
    (typeof record.detail !== 'number' || !Number.isInteger(record.detail) || record.detail < 2 || record.detail > 8)
  )
    throw new Error('判例索引の形式が不正です');
  let lawSeen = false;
  for (const group of record.groups) {
    if (!object(group) || typeof group.title !== 'string' || !Array.isArray(group.items))
      throw new Error('判例索引のグループが不正です');
    const unified = group.title === lawGroup,
      ids = new Set<string>();
    if (
      group.title === '参照法令（抽出）' ||
      group.title === '判断中の参照法令（機械推定）' ||
      (unified && (lawSeen || !group.items.length))
    )
      throw new Error('Invalid reference law group');
    if (unified) lawSeen = true;
    for (const item of group.items) {
      if (
        !object(item) ||
        typeof item.label !== 'string' ||
        !item.label.trim() ||
        (item.url !== undefined && (typeof item.url !== 'string' || !safeReference(item.url))) ||
        (item.note !== undefined && typeof item.note !== 'string') ||
        (item.match !== undefined && (typeof item.match !== 'string' || !item.match.trim())) ||
        (item.anchor !== undefined && !isAnchor(item.anchor))
      )
        throw new Error('判例索引の項目が不正です');
      if (unified) {
        if (
          typeof item.id !== 'string' ||
          !/^L\/[^\s]+$/u.test(item.id) ||
          typeof item.core !== 'boolean' ||
          ids.has(item.id)
        )
          throw new Error('Invalid law resource identity');
        ids.add(item.id);
      } else if (item.id !== undefined || item.core !== undefined)
        throw new Error('Unexpected law identity outside law group');
      if (
        item.references !== undefined &&
        (!Array.isArray(item.references) ||
          item.references.some(
            (ref) =>
              !object(ref) ||
              typeof ref.label !== 'string' ||
              !ref.label.trim() ||
              typeof ref.url !== 'string' ||
              !safeExternalReference(ref.url),
          ))
      )
        throw new Error('判例索引の外部参照が不正です');
    }
  }
  return record as unknown as CaseRecord;
}
const WIKI_URL = /^https:\/\/ja\.wikipedia\.org\/wiki\/[^?#\s]+$/;
const DBP_URL = /^http:\/\/ja\.dbpedia\.org\/resource\/[^?#\s]+$/;
const NDL_URL = /^https:\/\/ndlsearch\.ndl\.go\.jp\/books\/[A-Za-z0-9-]+$/;
export interface ArticleLink {
  label: string;
  url?: string;
  dbpedia?: string;
}
export interface NicknameRecord {
  source: string;
  number: string;
  names?: ArticleLink[];
  related?: ArticleLink[];
}
function validArticleLinks(list: unknown): list is ArticleLink[] {
  if (!Array.isArray(list) || !list.length) return false;
  return list.every(
    (entry) =>
      object(entry) &&
      typeof entry.label === 'string' &&
      !!entry.label.trim() &&
      (entry.url === undefined || (typeof entry.url === 'string' && WIKI_URL.test(entry.url))) &&
      (entry.dbpedia === undefined || (typeof entry.dbpedia === 'string' && DBP_URL.test(entry.dbpedia))),
  );
}
export function nicknameRecord(value: unknown, id: string): NicknameRecord | null {
  const source = pdfUrl(id);
  if (!object(value)) throw new Error('Wikipedia・DBpediaリンク索引の形式が不正です');
  if (!Object.hasOwn(value, id)) return null;
  const record = value[id];
  if (
    !object(record) ||
    record.source !== source ||
    typeof record.number !== 'string' ||
    !record.number.startsWith('C')
  )
    throw new Error('Wikipedia・DBpediaリンク索引のID・形式が不正です');
  const hasNames = record.names !== undefined,
    hasRelated = record.related !== undefined;
  if (!hasNames && !hasRelated) throw new Error('Wikipedia・DBpediaリンク索引に項目がありません');
  if (hasNames && !validArticleLinks(record.names)) throw new Error('Wikipedia・DBpediaリンク索引の通称項目が不正です');
  if (hasRelated && !validArticleLinks(record.related))
    throw new Error('Wikipedia・DBpediaリンク索引の関連記事項目が不正です');
  return record as unknown as NicknameRecord;
}
export interface LawArticleLink {
  label: string;
  url: string;
  dbpedia: string;
}
export function lawIdFromUri(id?: string, url?: string): string | null {
  if (typeof id === 'string' && /^L\/[^\s]+$/u.test(id)) {
    const base = id.slice(2).split('_', 1)[0];
    return /^[A-Za-z0-9]+$/.test(base) ? base : null;
  }
  if (typeof url === 'string') {
    const match = /^https:\/\/laws\.e-gov\.go\.jp\/law\/([0-9]{3}(?:[A-Z]{2}[0-9]{10}|CONSTITUTION))$/.exec(url);
    return match ? match[1] : null;
  }
  return null;
}
export function lawLinksRecord(value: unknown): Record<string, LawArticleLink> {
  if (!object(value)) throw new Error('法令リンク索引の形式が不正です');
  for (const [lawId, entry] of Object.entries(value)) {
    if (
      !/^[A-Za-z0-9]+$/.test(lawId) ||
      !object(entry) ||
      typeof entry.label !== 'string' ||
      !entry.label.trim() ||
      typeof entry.url !== 'string' ||
      !WIKI_URL.test(entry.url) ||
      typeof entry.dbpedia !== 'string' ||
      !DBP_URL.test(entry.dbpedia)
    )
      throw new Error('法令リンク索引の項目が不正です');
  }
  return value as Record<string, LawArticleLink>;
}
export const reviewCommentarySeries = ['判例百選', '新・判例解説Watch', '私法判例リマークス'] as const;
export const officialCommentarySeries = ['最高裁判所判例解説（法曹時報）', '最高裁時の判例（ジュリスト）'] as const;
export type CommentarySeries = (typeof reviewCommentarySeries)[number] | (typeof officialCommentarySeries)[number];
export interface CommentaryEntry {
  series: CommentarySeries;
  pub: string;
  period: string;
  url: string;
  heading?: string;
  no?: string;
}
export interface CommentaryRecord {
  source: string;
  items: CommentaryEntry[];
}
export function commentarySeriesLabel(series: string): string {
  return series.replace(/（(?:法曹時報|ジュリスト)）$/u, '');
}
export function commentaryRecord(value: unknown, id: string): CommentaryRecord | null {
  const source = pdfUrl(id);
  if (!object(value)) throw new Error('判例解説目次索引の形式が不正です');
  if (!Object.hasOwn(value, id)) return null;
  const record = value[id];
  if (!object(record) || record.source !== source || !Array.isArray(record.items) || !record.items.length)
    throw new Error('判例解説目次索引のID・形式が不正です');
  const reviews = new Set<string>(reviewCommentarySeries),
    officials = new Set<string>(officialCommentarySeries);
  for (const entry of record.items) {
    if (
      !object(entry) ||
      typeof entry.series !== 'string' ||
      typeof entry.pub !== 'string' ||
      !entry.pub.trim() ||
      typeof entry.period !== 'string' ||
      !entry.period.trim() ||
      typeof entry.url !== 'string' ||
      !NDL_URL.test(entry.url)
    )
      throw new Error('判例解説目次索引の項目が不正です');
    if (reviews.has(entry.series)) {
      if (
        typeof entry.heading !== 'string' ||
        !entry.heading.trim() ||
        (entry.no !== undefined && (typeof entry.no !== 'string' || !entry.no.trim()))
      )
        throw new Error('判例評釈の項目が不正です');
    } else if (officials.has(entry.series)) {
      if (entry.heading !== undefined || entry.no !== undefined) throw new Error('調査官解説に不要な項目があります');
    } else {
      throw new Error('未知の判例解説シリーズです');
    }
  }
  return record as unknown as CommentaryRecord;
}
export interface Candidate {
  label: string;
  key: string;
  kind?: ReferenceKind;
}
export interface Match {
  start: number;
  end: number;
  key: string;
  kind?: ReferenceKind;
}
// Only fullwidth ASCII folds one-to-one; numeric identity is parsed separately for statute references.
const fold = (s: string) => s.replace(/[\uFF01-\uFF5E]/gu, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0));
export function referenceMatcher(candidates: Candidate[]): (text: string) => Match[] {
  const byLabel = new Map<string, Map<string, Candidate>>(),
    laws = new Map<string, Map<string, Map<string, Candidate>>>();
  for (const c of candidates) {
    const term = fold(c.label);
    if (term.length < 2) continue;
    if (c.kind === 'law') {
      const law = statuteLabel(term);
      if (!law) continue;
      const provisions = laws.get(law.name) ?? new Map<string, Map<string, Candidate>>();
      const keys = provisions.get(law.identity) ?? new Map<string, Candidate>();
      keys.set(c.key, c);
      provisions.set(law.identity, keys);
      laws.set(law.name, provisions);
    } else {
      const keys = byLabel.get(term) ?? new Map<string, Candidate>();
      keys.set(c.key, c);
      byLabel.set(term, keys);
    }
  }
  const longestFirst = (a: string, b: string) => b.length - a.length || a.localeCompare(b);
  const bucket = (keys: string[]) => {
    const map = new Map<string, string[]>();
    for (const k of keys) {
      const first = k[0];
      let list = map.get(first);
      if (!list) {
        list = [];
        map.set(first, list);
      }
      list.push(k);
    }
    return map;
  };
  const titleBuckets = bucket([...laws.keys()].sort(longestFirst)),
    termBuckets = bucket([...byLabel.keys()].sort(longestFirst));
  return (text: string): Match[] => {
    const source = fold(text),
      matches: Match[] = [];
    for (let i = 0; i < source.length; ) {
      const title = titleBuckets.get(source[i])?.find((t) => source.startsWith(t, i));
      if (title) {
        const suffix = statuteSuffix(source.slice(i + title.length)),
          end = i + title.length + suffix.length;
        const historical =
          historicalQualifier(source.slice(Math.max(0, i - 8), i)) || versionQualifier(source.slice(end)) > 0;
        const provisions = laws.get(title)!;
        const append = (start: number, end: number, identity: string) => {
          const keys = provisions.get(identity);
          if (keys?.size === 1) matches.push({ start, end, key: [...keys.keys()][0], kind: 'law' });
        };
        if (suffix.identity !== null && !historical) append(i, end, suffix.identity);
        i = end;
        if (suffix.identity && !historical) {
          const relative = '同' + (title.match(/(?:規則|条例|法|令)$/u)?.[0] ?? '');
          while (i < source.length) {
            const separator = /^\s*(?:[、,]|及び|並びに|又は|若しくは)\s*/u.exec(source.slice(i));
            if (!separator) break;
            const start = i + separator[0].length;
            const provisionStart = source.startsWith(relative, start) ? start + relative.length : start;
            const next = statuteSuffix(source.slice(provisionStart));
            if (!next.identity) break;
            i = provisionStart + next.length;
            if (versionQualifier(source.slice(i))) break;
            append(start, i, next.identity);
          }
        }
        continue;
      }
      const term = termBuckets.get(source[i])?.find((t) => source.startsWith(t, i));
      if (!term) {
        i++;
        continue;
      }
      const keys = byLabel.get(term)!,
        c = [...keys.values()][0];
      if (keys.size === 1)
        matches.push({ start: i, end: i + term.length, key: c.key, ...(c.kind ? { kind: c.kind } : {}) });
      i += term.length;
    }
    return matches;
  };
}
export const groupKey = (group: number, item: number) => `g${group}-${item}`;
export function citationVariants(number: string): string[] {
  const match = fold(number).match(/^(明治|大正|昭和|平成|令和)([0-9]+|元)\(([^()]+)\)([0-9]+)$/u);
  return match ? [number, `${match[1]}${match[2]}年(${match[3]})第${match[4]}号`] : [number];
}
const statuteAliases: Record<string, string> = {
  刑事訴訟法: '刑訴法',
  民事訴訟法: '民訴法',
  刑事訴訟規則: '刑訴規則',
  民事訴訟規則: '民訴規則',
  行政事件訴訟法: '行訴法',
  日本国憲法: '憲法',
  労働基準法: '労基法',
  独占禁止法: '独禁法',
};
// A small explicit vocabulary; presence in a case's issue-keyword data is also required.
const legalTerms = new Set([
  '伝聞証拠',
  '伝聞法則',
  '因果関係',
  '証明力',
  '証拠能力',
  '既判力',
  '弁論主義',
  '処分権主義',
  '過失相殺',
  '善意取得',
  '不当利得',
  '権利濫用',
  '信義則',
  '表見代理',
  '正当防衛',
  '緊急避難',
  '未必の故意',
  '事実誤認',
  '法令違反',
  '審理不尽',
  '理由不備',
  '裁量逸脱',
  '取消事由',
  '進歩性',
  '新規性',
  '損害賠償',
  '時効',
  '対抗要件',
  '立証責任',
  '証明責任',
  '請求原因',
  '法律上の争訟',
]);
function lawVariants(label: string): { label: string; identity: string }[] {
  const law = statuteLabel(fold(label).trim());
  if (!law) return [];
  const full = Object.entries(statuteAliases).find(([, alias]) => alias === law.name)?.[0] ?? law.name;
  const names = [full, ...(statuteAliases[full] ? [statuteAliases[full]] : [])];
  return names.map((name) => ({ label: name + law.suffix, identity: name + '\0' + law.identity }));
}
export function candidatesFor(record: CaseRecord): Candidate[] {
  const result: Candidate[] = [];
  // Prefer the court-supplied explicit citation over a duplicate extracted citation, not over a different legal identity.
  const courtLabels = new Set<string>(),
    historicalScopes = new Set<string>();
  const official = record.groups.flatMap((g, i) =>
    g.title === '参照法条（裁判所メタデータ）'
      ? g.items.flatMap((e, j) =>
          e.label.split(/[\u3001\uff0c,\n]/u).map((label) => ({ label: fold(label).trim(), key: groupKey(i, j) })),
        )
      : [],
  );
  // Explicit version metadata makes the current provision identity ambiguous even in other paragraphs.
  for (const { label } of official) {
    const at = label.indexOf('(');
    if (at < 0) continue;
    const length = versionQualifier(label.slice(at));
    if (!length) continue;
    for (const law of lawVariants(label.slice(0, at) + label.slice(at + length))) historicalScopes.add(law.identity);
  }
  const versionConflict = (identity: string) =>
    [...historicalScopes].some((scope) => identity === scope || identity.startsWith(scope + '第'));
  for (const { label, key } of official)
    for (const law of lawVariants(label))
      if (!versionConflict(law.identity)) {
        courtLabels.add(law.identity);
        result.push({ label: law.label, key, kind: 'law' });
      }
  for (const [i, g] of record.groups.entries())
    for (const [j, e] of g.items.entries()) {
      if (!e.match) continue;
      const key = groupKey(i, j);
      if (g.title === lawGroup)
        for (const law of lawVariants(e.match)) {
          if (!courtLabels.has(law.identity) && !versionConflict(law.identity))
            result.push({ label: law.label, key, kind: 'law' });
        }
      else if (g.title === '引用判例（照合済み）')
        for (const label of citationVariants(e.match)) result.push({ label, key, kind: 'case' });
      else if (g.title === '論点キーワード' && legalTerms.has(e.match))
        result.push({ label: e.match, key, kind: 'term' });
    }
  return result;
}
function renderImageBlock(block: Extract<DocumentItem, { kind: 'image' }>): HTMLElement {
  const figure = document.createElement('figure');
  figure.className = block.cropped ? 'cropped-image' : 'page-image';
  figure.setAttribute('data-page', String(block.page));
  const img = document.createElement('img');
  img.src = block.image.dataUrl;
  img.width = block.image.width;
  img.height = block.image.height;
  img.alt = block.cropped ? '［画像］' : imageCaption(block);
  figure.append(img);
  return figure;
}
function renderTableBlock(
  block: Extract<DocumentItem, { kind: 'table' }>,
  renderParts: (element: HTMLElement, parts: Part[]) => void,
): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'physical-table-scroll body-table';
  wrap.setAttribute('data-page', String(block.page));
  const table = document.createElement('table');
  table.setAttribute('aria-label', tableCaption(block));
  const tbody = document.createElement('tbody');
  for (const [r, row] of block.rows.entries()) {
    const tr = document.createElement('tr');
    for (const [c, cell] of row.entries()) {
      if (!cell) continue;
      const td = document.createElement('td');
      td.setAttribute('data-cell', `${r}:${c}`);
      td.setAttribute('rowspan', String(cell.rowspan));
      td.setAttribute('colspan', String(cell.colspan));
      renderParts(td, cell.parts);
      tr.append(td);
    }
    tbody.append(tr);
  }
  table.append(tbody);
  wrap.append(table);
  return wrap;
}
/** Presentation only: preserve original UTF-16 text and underline ranges, even across part boundaries. */
export function renderSupported(
  items: DocumentItem[],
  candidates: Candidate[],
  open: (key: string) => void,
  styles: Record<ReferenceKind, ReferenceStyle> = defaults.referenceStyles,
): DocumentFragment {
  const fragment = document.createDocumentFragment(),
    matchReferences = candidates.length ? referenceMatcher(candidates) : null;
  const renderParts = (element: HTMLElement, parts: Part[]) => {
    const renderTextParts = (textParts: Part[]) => {
      const text = textParts.map((p) => p.text).join(''),
        matches = matchReferences ? matchReferences(text).filter((m) => !m.kind || styles[m.kind] !== 'off') : [];
      // Build one segment per reference (or ordinary text); within each segment preserve underlining exactly.
      const segments: { start: number; end: number; key?: string; kind?: ReferenceKind }[] = [];
      let pos = 0;
      for (const match of matches) {
        if (pos < match.start) segments.push({ start: pos, end: match.start });
        segments.push(match);
        pos = match.end;
      }
      if (pos < text.length) segments.push({ start: pos, end: text.length });
      let partIndex = 0,
        partStart = 0;
      for (const segment of segments) {
        const target = segment.key ? document.createElement('a') : element;
        if (target !== element) {
          const link = target as HTMLAnchorElement;
          link.className = 'reference';
          if (segment.kind) {
            link.dataset.kind = segment.kind;
            link.dataset.style = styles[segment.kind];
            const labels = { law: '法令参照', case: '判例参照', term: '法律用語' };
            link.setAttribute('aria-label', text.slice(segment.start, segment.end) + ' (' + labels[segment.kind] + ')');
          }
          link.href = '#support-panel';
          link.title = '読解支援を開く';
          const key = segment.key!;
          link.addEventListener('click', (event) => {
            event.preventDefault();
            open(key);
          });
          element.append(link);
        }
        let at = segment.start;
        while (at < segment.end && partIndex < textParts.length) {
          const part = textParts[partIndex],
            partEnd = partStart + part.text.length;
          if (partEnd <= at) {
            partIndex++;
            partStart = partEnd;
            continue;
          }
          const end = Math.min(segment.end, partEnd),
            content = part.text.slice(at - partStart, end - partStart);
          const appendScript = (parent: HTMLElement, textNode: string, sc: 'sup' | 'sub' | undefined) => {
            if (!sc) {
              parent.append(document.createTextNode(textNode));
              return;
            }
            const tag = sc.toUpperCase();
            const lastChild = parent.lastChild;
            if (lastChild instanceof HTMLElement && lastChild.tagName === tag)
              lastChild.append(document.createTextNode(textNode));
            else {
              const el = document.createElement(sc);
              el.textContent = textNode;
              parent.append(el);
            }
          };
          if (part.underline) {
            const last = target.lastChild;
            if (last instanceof HTMLElement && last.tagName === 'U') appendScript(last, content, part.script);
            else {
              const u = document.createElement('u');
              appendScript(u, content, part.script);
              target.append(u);
            }
          } else appendScript(target, content, part.script);
          at = end;
        }
      }
    };
    let chunk: Part[] = [];
    const flush = () => {
      if (!chunk.length) return;
      renderTextParts(chunk);
      chunk = [];
    };
    for (const part of parts) {
      if (part.origin === 'inline-image') {
        flush();
        const img = document.createElement('img');
        img.className = part.image.mono ? 'inline-image mono' : 'inline-image';
        img.src = part.image.dataUrl;
        img.width = part.image.width;
        img.height = part.image.height;
        img.alt = part.text;
        if (part.underline) {
          const last = element.lastChild;
          if (last instanceof HTMLElement && last.tagName === 'U') last.append(img);
          else {
            const u = document.createElement('u');
            u.append(img);
            element.append(u);
          }
        } else element.append(img);
      } else chunk.push(part);
    }
    flush();
  };
  for (const block of items) {
    if (block.kind === 'image') {
      fragment.append(renderImageBlock(block));
      continue;
    }
    if (block.kind === 'table') {
      fragment.append(renderTableBlock(block, renderParts));
      continue;
    }
    const element = document.createElement(block.kind === 'heading' ? 'h2' : 'p');
    if (block.kind === 'paragraph' && block.centered) element.className = 'centered';
    renderParts(element, block.parts);
    fragment.append(element);
  }
  return fragment;
}
