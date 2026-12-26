import type { Page, DocumentItem, TableItem } from '../layout/core.js';
export type FailureCode =
  | 'url'
  | 'pdf-network'
  | 'pdf-not-found'
  | 'pdf-denied'
  | 'pdf-server'
  | 'pdf-http'
  | 'not-pdf'
  | 'vendor-missing'
  | 'vendor-version'
  | 'vendor-init'
  | 'pdf-password'
  | 'pdf-format'
  | 'pdf-page'
  | 'unexpected';
export function httpFailure(status: number): FailureCode {
  if (status === 404 || status === 410) return 'pdf-not-found';
  if (status === 403) return 'pdf-denied';
  if (status === 429 || (status >= 500 && status < 600)) return 'pdf-server';
  return 'pdf-http';
}
const failures: Record<Exclude<FailureCode, 'pdf-page'>, string> = {
  url: 'PDFのURLを確認できませんでした。裁判所Webで対象のPDFを開き直してください。',
  'pdf-network': '裁判所WebからPDFを取得できませんでした。通信状況を確認し、ページを再読み込みしてください。',
  'pdf-not-found': 'PDFが見つかりませんでした。裁判所Webで公開状況を確認してください。',
  'pdf-denied': '裁判所WebからPDFの取得を拒否されました。裁判所WebでPDFを直接開けるか確認してください。',
  'pdf-server': '裁判所WebからPDFを取得できませんでした。時間をおいて再読み込みしてください。',
  'pdf-http': '裁判所WebからPDFを取得できませんでした。裁判所Webで原本を確認してください。',
  'not-pdf': '取得したファイルはPDFではありませんでした。裁判所Webで原本を確認してください。',
  'vendor-missing':
    '閲覧に必要なファイルが不足しています。配布ZIPを新しいフォルダに解凍し、拡張機能を読み込み直してください。',
  'vendor-version':
    '閲覧に必要なファイルの版が一致していません。新しいフォルダに配布ZIPを解凍し、拡張機能を読み込み直してください。',
  'vendor-init':
    'PDFの閲覧機能を読み込めませんでした。ページを再読み込みしてください。解決しない場合は拡張機能を読み込み直してください。',
  'pdf-password': 'このPDFを開くにはパスワードが必要です。裁判所Webで原本を確認してください。',
  'pdf-format': 'PDFを開けませんでした。裁判所Webで原本を確認してください。',
  unexpected:
    'PDFを表示できませんでした。ページを再読み込みしてください。解決しない場合は詳細情報を添えてお問い合わせください。',
};
export function failureMessage(code: FailureCode, page?: number): string {
  return code === 'pdf-page'
    ? `原本の${page}ページを処理できませんでした。裁判所Webの元のPDFを確認してください。`
    : failures[code];
}
export class ViewerError extends Error {
  constructor(
    readonly code: FailureCode,
    cause?: unknown,
    readonly page?: number,
  ) {
    super(failureMessage(code, page), { cause });
  }
}
export function pdfFailure(error: unknown, page?: number): ViewerError {
  if (error instanceof ViewerError) return error;
  const name = error instanceof Error ? error.name : '',
    message = error instanceof Error ? error.message : String(error);
  if (name === 'PasswordException') return new ViewerError('pdf-password', error);
  if (name === 'InvalidPDFException') return new ViewerError('pdf-format', error);
  if (/API version .* does not match the Worker version/u.test(message))
    return new ViewerError('vendor-version', error);
  return new ViewerError(page !== undefined ? 'pdf-page' : 'unexpected', error, page);
}
export const messages = {
  copy: 'コピーしました。',
  copyFailed: 'コピーできませんでした。ブラウザのコピー許可を確認し、もう一度お試しください。',
  save: '保存を開始しました。',
  saveFailed: 'ファイルの保存を開始できませんでした。ブラウザのダウンロード設定を確認し、もう一度お試しください。',
  settingsRead: '保存済みの設定を読み込めませんでした。設定画面で現在の設定を確認してください。',
  settingsWrite: '設定を保存できませんでした。現在の画面には反映されていますが、次回も保持されるとは限りません。',
  settingsReset: '設定を初期設定に戻しました。',
  supportRead: '知識グラフの情報を読み込めませんでした。PDFの閲覧・保存には影響ありません。',
  nicknameRead: 'Wikipedia・DBpediaリンクを読み込めませんでした。PDFの閲覧・保存には影響ありません。',
  commentaryRead: '判例解説目次を読み込めませんでした。PDFの閲覧・保存には影響ありません。',
  supportAbsent: 'この裁判例は、収録している知識グラフにありません。',
  fetching: 'PDFをダウンロードしています…',
  reading: 'PDFを読み込んでいます…',
};
const warningKinds = [
  [
    '画像',
    '文字・記号・図などが画像として記録されています。画像内の文字はテキストに変換されません。該当ページのページ画像も表示します。',
  ],
  ['文字抽出なし', 'このページから文字を抽出できませんでした。'],
  [
    '文字',
    '抽出結果に置換文字（\uFFFD）が含まれているか、フォントの読み込みエラーが発生しています。元の文字と異なるか、文字が欠落している可能性があります。',
  ],
  ['空白・字下げ', '空白や字下げの量を確定できない箇所があります。'],
  ['改行', '単語の途中の折返しか、語の区切りかを判定できないため、原本の改行を残した箇所があります。'],
  ['読み順', '文字の重なりや段組みの可能性などにより、読み順を確定できない箇所があります。'],
  ['線引き', '原本の下線の範囲を確定できない箇所があります。'],
  ['表・罫線', '表や罫線の構造を確定できない箇所があります。元のPDFでご確認ください。'],
  ['その他の描画・配置', '未対応の描画形式などにより、原本の配置を確認できない箇所があります。'],
] as const;
const gridIssue = '罫線付きの表・格子構造: 行列関係未解決';
function warningIndex(issue: string): number {
  if (issue.includes('画像描画') || issue.includes('行内画像') || issue.includes('切り抜き画像')) return 0;
  if (issue.includes('抽出テキストなし')) return 1;
  if (issue.includes('Unicode置換文字') || issue.includes('フォント読込エラー')) return 2;
  if (/空白|字下げ/u.test(issue)) return 3;
  if (issue.includes('英数文字の行境界未解決')) return 4;
  if (/読み順|非横書き/u.test(issue)) return 5;
  if (issue.includes('下線')) return 6;
  if (issue.includes('格子構造')) return 7;
  return 8;
}
function completeTableProjection(page: Page, tables: readonly TableItem[], coveredGrids: ReadonlySet<number>): boolean {
  const count = page.physicalTables?.length ?? 0;
  return (
    count > 0 &&
    coveredGrids.has(page.number) &&
    !page.tablePreview &&
    !page.referenceTables?.length &&
    tables.length === count &&
    new Set(tables.map((t) => t.index)).size === count &&
    tables.every(
      (t) => t.source === 'physical' && !t.reference && Number.isInteger(t.index) && t.index >= 0 && t.index < count,
    )
  );
}
export function warningGroups(
  pages: readonly Page[],
  items: readonly DocumentItem[],
  coveredGrids: ReadonlySet<number>,
) {
  const sets = warningKinds.map(() => new Set<number>()),
    byPage = new Map<number, TableItem[]>();
  for (const item of items)
    if (item.kind === 'table') {
      let list = byPage.get(item.page);
      if (!list) {
        list = [];
        byPage.set(item.page, list);
      }
      list.push(item);
    }
  for (const page of pages) {
    const tables = byPage.get(page.number) ?? [],
      complete = completeTableProjection(page, tables, coveredGrids);
    for (const issue of page.issues) if (!(complete && issue === gridIssue)) sets[warningIndex(issue)].add(page.number);
    if (
      !complete &&
      (page.tablePreview || page.physicalTables?.length || page.referenceTables?.length || tables.length)
    )
      sets[7].add(page.number);
  }
  return warningKinds.flatMap(([kind, message], index) =>
    sets[index].size ? [{ kind, message, pages: [...sets[index]].sort((a, b) => a - b) }] : [],
  );
}
export function pageRanges(pages: readonly number[]): string {
  const ranges: string[] = [];
  for (let i = 0; i < pages.length; i++) {
    const start = pages[i];
    let end = start;
    while (pages[i + 1] === end + 1) end = pages[++i];
    ranges.push(start === end ? String(start) : `${start}–${end}`);
  }
  return ranges.join('、');
}
