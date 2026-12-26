// Preserve the court's actual hrefs. Pass the originating detail section only at
// an ordinary user click, in the matching full-text or summary row of a case detail page.
(() => {
  const current = new URL(location.href);
  if (current.origin !== 'https://www.courts.go.jp') return;
  const match = /^\/hanrei\/([0-9]+)\/(detail[0-9]+)\/index\.html$/u.exec(current.pathname);
  if (!match) return;
  const [, id, detail] = match;
  const main = `https://www.courts.go.jp/assets/hanrei/hanrei-pdf-${id}.pdf`;
  const point = `https://www.courts.go.jp/assets/hanrei/hanrei-point_pdf-${id}.pdf`;
  const api = (globalThis as unknown as { chrome: { runtime: { getURL(path: string): string } } }).chrome;
  document.addEventListener('click', (event) => {
    if (
      !event.isTrusted ||
      event.defaultPrevented ||
      event.button !== 0 ||
      event.ctrlKey ||
      event.metaKey ||
      event.altKey ||
      event.shiftKey ||
      !(event.target instanceof Element)
    )
      return;
    const link = event.target.closest<HTMLAnchorElement>('a[href]');
    if (!link) return;
    const label = link.textContent?.trim() ?? '';
    const isMain = link.href === main && label === '全文';
    const isPoint = link.href === point && label === '要旨';
    const isAttachment =
      /^添付文書[\s0-9０-９]*$/u.test(label) &&
      /^https:\/\/www\.courts\.go\.jp\/([a-z0-9_-]+)\/vc-files\/\1\/attachmentfile\/attachmentfile-file-[0-9]+\.pdf$/u.test(
        link.href,
      );
    if (!isMain && !isPoint && !isAttachment) return;
    const target = link.target.toLowerCase();
    if (target !== '' && target !== '_self' && target !== '_blank') return;
    const row = link.closest('dd')?.parentElement;
    if (!row || row.localName !== 'dl') return;
    const dt = row.querySelector(':scope > dt')?.textContent?.trim();
    const links = Array.from(row.querySelectorAll<HTMLAnchorElement>(':scope > dd a[href]'));
    if (!links.includes(link)) return;
    if (isPoint) {
      if (dt !== '要旨') return;
    } else {
      if (dt !== '全文' || !links.some((a) => a.href === main && a.textContent?.trim() === '全文')) return;
    }
    const viewer = new URL(api.runtime.getURL('viewer.html'));
    viewer.searchParams.set('id', id);
    if (isPoint) viewer.searchParams.set('kind', 'point');
    if (isAttachment) viewer.searchParams.set('attachment', link.href);
    viewer.searchParams.set('detail', detail);
    event.preventDefault();
    if (target === '_blank') window.open(viewer.href, '_blank', 'noopener');
    else location.assign(viewer.href);
  });
})();
