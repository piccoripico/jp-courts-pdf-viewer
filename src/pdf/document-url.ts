export const PDF_URL_PATTERN = '^https://www\\.courts\\.go\\.jp/assets/hanrei/hanrei-pdf-([0-9]+)\\.pdf([?#].*)?$';
export const POINT_PDF_URL_PATTERN =
  '^https://www\\.courts\\.go\\.jp/assets/hanrei/hanrei-point_pdf-([0-9]+)\\.pdf([?#].*)?$';
export const pdfId = (url: string): string | null => new RegExp(PDF_URL_PATTERN).exec(url)?.[1] ?? null;
export const pointPdfId = (url: string): string | null => new RegExp(POINT_PDF_URL_PATTERN).exec(url)?.[1] ?? null;
export const pdfUrl = (id: string): string => {
  if (!/^[0-9]+$/.test(id)) throw new Error('裁判例IDが不正です');
  return `https://www.courts.go.jp/assets/hanrei/hanrei-pdf-${id}.pdf`;
};
export const pointPdfUrl = (id: string): string => {
  pdfUrl(id);
  return `https://www.courts.go.jp/assets/hanrei/hanrei-point_pdf-${id}.pdf`;
};
// Attachment URLs are document identities, not case IDs. Only detail-page links
// establish the association; the shared viewer validates the actual source again.
export function attachmentPdfId(url: string): string | null {
  return (
    /^https:\/\/www\.courts\.go\.jp\/([a-z0-9_-]+)\/vc-files\/\1\/attachmentfile\/attachmentfile-file-([0-9]+)\.pdf$/u.exec(
      url,
    )?.[2] ?? null
  );
}
export const DETAIL_SEGMENT_PATTERN = /^detail[0-9]+$/u;
export const detailPageUrl = (id: string, detail = 'detail2'): string => {
  pdfUrl(id);
  if (!DETAIL_SEGMENT_PATTERN.test(detail)) throw new Error('詳細ページ区分が不正です');
  return `https://www.courts.go.jp/hanrei/${id}/${detail}/index.html`;
};
export function courtDocument(params: URLSearchParams) {
  if (
    params.getAll('id').length !== 1 ||
    params.getAll('attachment').length > 1 ||
    params.getAll('detail').length > 1 ||
    params.getAll('kind').length > 1
  )
    throw new Error('文書指定が不正です');
  const id = params.get('id') ?? '',
    attachment = params.get('attachment'),
    kind = params.get('kind'),
    main = pdfUrl(id);
  const detail = params.get('detail') ?? undefined;
  if (detail !== undefined && !DETAIL_SEGMENT_PATTERN.test(detail)) throw new Error('詳細ページ区分が不正です');
  if (kind !== null && kind !== 'point') throw new Error('文書種別が不正です');
  if (kind === 'point') {
    if (attachment !== null) throw new Error('文書指定が不正です');
    return {
      id,
      source: pointPdfUrl(id),
      filename: `hanrei-point-${id}`,
      title: `裁判例 ${id} 要旨`,
      support: true,
      detail,
      defaultDetail: 'detail8' as const,
    };
  }
  if (attachment === null)
    return {
      id,
      source: main,
      filename: `hanrei-${id}`,
      title: `裁判例 ${id}`,
      support: true,
      detail,
      defaultDetail: 'detail2' as const,
    };
  const number = attachmentPdfId(attachment);
  if (number === null) throw new Error('添付文書URLが不正です');
  return {
    id,
    source: attachment,
    filename: `attachmentfile-file-${number}`,
    title: `裁判例 ${id} 添付文書 ${number}`,
    support: false,
    detail,
    defaultDetail: 'detail2' as const,
  };
}
