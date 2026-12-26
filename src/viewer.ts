import { ViewerError, httpFailure, failureMessage, messages, warningGroups, pageRanges } from './support/messages.js';
import {
  courtDocument,
  detailPageUrl,
  documentBlocks,
  documentItems,
  markdown,
  html,
  plainText,
  canExportText,
  clonePagesForLayout,
  type Page,
  type DocumentItem,
  type NavigationEvidence,
} from './layout/core.js';
import { extractPdf, openPdfPreview, sha256, PDFJS_VERSION, type PdfPreviewRenderer } from './pdf/pdf.js';
import {
  caseRecord,
  nicknameRecord,
  lawIdFromUri,
  lawLinksRecord,
  commentaryRecord,
  commentarySeriesLabel,
  reviewCommentarySeries,
  officialCommentarySeries,
  issueFields,
  shardName,
  decodeGzipJson,
  decodeShard,
  settingsFrom,
  defaults,
  registerBundledFonts,
  groupKey,
  lawGroup,
  lawSections,
  candidatesFor,
  renderSupported,
  readingPreset,
  panelBounds,
  effectivePanelWidth,
  currentReadingMode,
  currentStyleMode,
  stylePreset,
  manualSettings,
  highlightKinds,
  colorThemes,
  groupHeading,
  fieldValue,
  entryCaption,
  noteForDisplay,
  presentationNotes,
  lawFields,
  similarCaseFields,
  referencePresentation,
  itemPageSpans,
  pageAtPosition,
  positionForPage,
  type PageSpan,
  type ReadingMode,
  type HighlightKind,
  type StyleMode,
  type CaseRecord,
  type NicknameRecord,
  type LawArticleLink,
  type CommentaryRecord,
  type Settings,
} from './support/support.js';
import { exportsFor, type Output } from './export/output.js';
import { tableCellText } from './tables/table-layout.js';
import { bodyPresentation } from './export/presentation.js';
import {
  buildNavigation,
  searchNavigation,
  selectedHit,
  moveHit,
  type Anchor,
  type Hit,
  type NavigationIndex,
} from './support/navigation.js';
import { tablePagePlacements } from './tables/table-series.js';
const el = <T extends HTMLElement>(id: string) => {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Missing UI: ${id}`);
  return node as T;
};
const status = el('status'),
  textView = el('text'),
  pdfView = el('pdf'),
  operation = el('operation-status');
const views = { text: textView, pdf: pdfView };
let bodyNodes: HTMLElement[] = [];
let navigation: NavigationIndex | undefined;
let activeHit: { row: string; anchor: Anchor; key: string } | undefined;
const findLabels = new Map<string, { label: HTMLElement; hits: Hit[] }>();
type View = keyof typeof views;
let id = '',
  source = '',
  filename = '',
  explicitDetail: string | undefined,
  defaultDetail = 'detail2',
  original: Uint8Array | undefined,
  record: CaseRecord | null = null;
let nickname: NicknameRecord | null = null;
let lawLinks: Record<string, LawArticleLink> | null = null;
let commentary: CommentaryRecord | null = null;
let items: DocumentItem[] | undefined;
let extracted: Awaited<ReturnType<typeof extractPdf>> | undefined,
  digest = '';
let settings: Settings = { ...defaults };
let outputs: ReturnType<typeof exportsFor> | undefined;
const tabs = Array.from(document.querySelectorAll<HTMLButtonElement>('nav button[data-view]'));
const copyButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-copy]'));
const saveButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-save]'));
const menus = Array.from(document.querySelectorAll<HTMLDetailsElement>('details.menu'));
const supportPanel = el('support-panel'),
  supportButton = el<HTMLButtonElement>('support'),
  settingsPanel = el('settings-panel'),
  settingsButton = el<HTMLButtonElement>('settings'),
  sidePanel = el('side-panel'),
  supportStatus = el('support-status'),
  supportContent = el('support-content');
const workspace = document.querySelector<HTMLElement>('.workspace')!,
  mainRegion = document.querySelector<HTMLElement>('.main-region')!,
  documentPane = el('document-pane'),
  resizer = el('panel-resizer');
const theme = el<HTMLSelectElement>('theme'),
  fontFamily = el<HTMLSelectElement>('font-family'),
  fontSize = el<HTMLInputElement>('font-size'),
  inlineSupport = el<HTMLInputElement>('inline-support');
let noticeTimer: number | undefined, loadFailure: ViewerError | undefined;
const panelControls = {
  support: { button: supportButton, section: supportPanel },
  settings: { button: settingsButton, section: settingsPanel },
  notice: { button: el<HTMLButtonElement>('notice'), section: el('notice-panel') },
};
type Panel = keyof typeof panelControls;
let activePanel: Panel | undefined;
const panelTabList = document.querySelector<HTMLElement>('.panel-tabs-list');
const panelTabButtons = Object.values(panelControls).map((c) => c.button);
function visiblePanelButtons(): HTMLButtonElement[] {
  return panelTabButtons.filter((button) => !button.hidden);
}
function setTabStop(target: HTMLButtonElement): void {
  const visible = visiblePanelButtons();
  const chosen = visible.includes(target) ? target : visible[0];
  if (!chosen) return;
  for (const button of panelTabButtons) button.tabIndex = button === chosen ? 0 : -1;
}
const showLoadFailure = () => {
  el('load-error').hidden = !loadFailure || (!pdfView.hidden && !!pdfView.querySelector(':scope > figure[data-page]'));
};
function dismissOperation() {
  window.clearTimeout(noticeTimer);
  operation.hidden = true;
}
const notify = (message: string, error = false) => {
  window.clearTimeout(noticeTimer);
  operation.hidden = false;
  operation.dataset.state = error ? 'error' : 'ready';
  el('operation-message').textContent = message;
  if (!error) noticeTimer = window.setTimeout(dismissOperation, 4500);
};
el('operation-dismiss').addEventListener('click', dismissOperation);
function viewSpans(view: View): PageSpan[] {
  const spans: PageSpan[] = [];
  const origin = documentPane.getBoundingClientRect().top - documentPane.scrollTop;
  const append = (node: HTMLElement, parts: PageSpan[]) => {
    const rect = node.getBoundingClientRect();
    if (!rect.height) return;
    const top = rect.top - origin;
    for (const p of parts)
      spans.push({ page: p.page, start: top + p.start * rect.height, end: top + p.end * rect.height });
  };
  if (view === 'pdf')
    for (const figure of pdfView.querySelectorAll<HTMLElement>(':scope > figure[data-page]'))
      append(figure, [{ page: Number(figure.dataset.page), start: 0, end: 1 }]);
  else {
    for (const [i, item] of (items ?? []).entries()) {
      const node = bodyNodes[i];
      if (node) append(node, itemPageSpans(item));
    }
    for (const node of textView.querySelectorAll<HTMLElement>(':scope > details.page-table-disclosure[data-page]'))
      append(node, [{ page: Number(node.dataset.page), start: 0, end: 1 }]);
  }
  return spans.sort((a, b) => a.start - b.start);
}
let previewPromise: Promise<PdfPreviewRenderer> | undefined;
const renderedPages = new Map<number, Promise<void>>();
function ensurePreview(): Promise<PdfPreviewRenderer> {
  if (!previewPromise) {
    if (!original) return Promise.reject(new Error('No PDF loaded'));
    previewPromise = openPdfPreview(original);
  }
  return previewPromise;
}
function renderPreviewCanvas(pageNumber: number, canvas: HTMLCanvasElement): Promise<void> {
  if (canvas.dataset.rendered === 'true') return Promise.resolve();
  let pending = renderedPages.get(pageNumber);
  if (!pending) {
    const target =
      pdfView.querySelector<HTMLCanvasElement>(`:scope > figure[data-page="${pageNumber}"] > canvas`) ?? canvas;
    pending = ensurePreview()
      .then((renderer) => renderer.render(pageNumber, target))
      .then(() => {
        target.dataset.rendered = 'true';
      });
    renderedPages.set(pageNumber, pending);
  }
  return pending
    .then(() => {
      if (canvas.dataset.rendered === 'true') return;
      const sourceCanvas = pdfView.querySelector<HTMLCanvasElement>(
        `:scope > figure[data-page="${pageNumber}"] > canvas`,
      );
      if (sourceCanvas && sourceCanvas !== canvas && sourceCanvas.width > 0 && sourceCanvas.height > 0) {
        canvas.width = sourceCanvas.width;
        canvas.height = sourceCanvas.height;
        canvas.getContext('2d')?.drawImage(sourceCanvas, 0, 0);
        canvas.dataset.rendered = 'true';
      }
    })
    .catch((error) => {
      renderedPages.delete(pageNumber);
      console.error('pdf preview', error);
    });
}
const pdfObserver =
  typeof IntersectionObserver === 'function'
    ? new IntersectionObserver(
        (entries) => {
          if (pdfView.hidden) return;
          for (const entry of entries) {
            if (!entry.isIntersecting) continue;
            const figure = entry.target as HTMLElement,
              pageNumber = Number(figure.dataset.page);
            const canvas = figure.querySelector('canvas');
            if (pageNumber > 0 && canvas && canvas.dataset.rendered !== 'true')
              void renderPreviewCanvas(pageNumber, canvas);
          }
        },
        { root: documentPane, rootMargin: '600px 0px' },
      )
    : undefined;
function renderVisiblePdfPreviews(): void {
  if (pdfView.hidden) return;
  const paneRect = documentPane.getBoundingClientRect();
  for (const figure of pdfView.querySelectorAll<HTMLElement>(':scope > figure[data-page]')) {
    const rect = figure.getBoundingClientRect();
    if (rect.bottom >= paneRect.top - 600 && rect.top <= paneRect.bottom + 600) {
      const pageNumber = Number(figure.dataset.page),
        canvas = figure.querySelector('canvas');
      if (pageNumber > 0 && canvas && canvas.dataset.rendered !== 'true') void renderPreviewCanvas(pageNumber, canvas);
    }
  }
}
documentPane.addEventListener(
  'scroll',
  () => {
    if (!pdfView.hidden) renderVisiblePdfPreviews();
  },
  { passive: true },
);
window.addEventListener('pagehide', () => {
  void previewPromise?.then((r) => r.destroy());
  previewPromise = undefined;
});
function select(view: View): void {
  const current: View = pdfView.hidden ? 'text' : 'pdf';
  if (current === view) return;
  const page = pageAtPosition(viewSpans(current), documentPane.scrollTop);
  for (const name of Object.keys(views) as View[]) views[name].hidden = name !== view;
  for (const tab of tabs) tab.setAttribute('aria-pressed', String(tab.dataset.view === view));
  showLoadFailure();
  updatePanelLayout();
  if (page !== null) {
    const target = positionForPage(viewSpans(view), page);
    if (target !== null) documentPane.scrollTop = target;
  }
  if (view === 'pdf') renderVisiblePdfPreviews();
}
for (const tab of tabs) tab.addEventListener('click', () => select(tab.dataset.view as View));
const saveMenu = el<HTMLDetailsElement>('save-menu'),
  exportMenu = saveMenu.querySelector<HTMLElement>('.export-menu')!,
  menuSummary = saveMenu.querySelector<HTMLElement>('summary')!,
  notifications = el('notifications');
function layoutExportMenu(): void {
  // The visible summary and the absolute menu share the same positioning ancestor,
  // including when the native details element is closed or the toolbar wraps.
  const anchor = menuSummary.offsetParent?.getBoundingClientRect();
  if (!anchor) return;
  const notice = notifications.getBoundingClientRect();
  const boundary = notice.height > 0 ? notice.top : window.innerHeight;
  const space = Math.max(0, Math.floor(boundary - anchor.bottom - 8));
  exportMenu.style.setProperty('--export-space', `${space}px`);
}
const overlayResize = new ResizeObserver(layoutExportMenu);
overlayResize.observe(document.querySelector('.toolbar')!);
overlayResize.observe(menuSummary);
overlayResize.observe(notifications);
menuSummary.addEventListener('click', layoutExportMenu);
window.addEventListener('resize', layoutExportMenu);
layoutExportMenu();
function closeMenus() {
  for (const menu of menus) menu.open = false;
}
for (const menu of menus)
  menu.addEventListener('toggle', () => {
    if (menu.open) for (const other of menus) if (other !== menu) other.open = false;
  });
const fontHelp = document.querySelector<HTMLElement>('.font-help');
if (fontHelp) {
  fontHelp.addEventListener('mouseleave', () => delete fontHelp.dataset.dismissed);
  fontHelp.addEventListener('focusout', (e) => {
    if (!(e.relatedTarget instanceof Node) || !fontHelp.contains(e.relatedTarget)) delete fontHelp.dataset.dismissed;
  });
  fontHelp.querySelector('button')?.addEventListener('click', () => {
    if (fontHelp.hasAttribute('data-dismissed')) delete fontHelp.dataset.dismissed;
  });
}
document.addEventListener('click', (e) => {
  if (e.target instanceof Node && !menus.some((menu) => menu.contains(e.target as Node))) closeMenus();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (
      fontHelp &&
      !fontHelp.hasAttribute('data-dismissed') &&
      (fontHelp.matches(':hover') || fontHelp.contains(document.activeElement))
    ) {
      fontHelp.dataset.dismissed = 'true';
      return;
    }
    const openMenu = menus.find((menu) => menu.open);
    if (openMenu) {
      closeMenus();
      openMenu.querySelector<HTMLElement>('summary')?.focus({ preventScroll: true });
      return;
    }
    if (activePanel) closePanel();
  }
});
function download(out: Output): void {
  const url = URL.createObjectURL(new Blob([out.data], { type: out.mime }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `${filename}.${out.ext}`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
function selectedOutput(key: string | undefined): Output | undefined {
  if (key === 'pdf' && original)
    return { label: '元のPDF (.pdf)', data: original, mime: 'application/pdf', ext: 'pdf' };
  return outputs?.[key as keyof NonNullable<typeof outputs>];
}
function available() {
  for (const button of copyButtons)
    button.disabled = button.dataset.copy === 'rich' ? !outputs : !selectedOutput(button.dataset.copy);
  for (const button of saveButtons) button.disabled = !selectedOutput(button.dataset.save);
}
for (const button of saveButtons)
  button.addEventListener('click', () => {
    closeMenus();
    dismissOperation();
    const out = selectedOutput(button.dataset.save);
    if (!out) return;
    try {
      download(out);
      notify(messages.save);
    } catch (error) {
      console.error('save', error);
      notify(messages.saveFailed, true);
    }
  });
for (const button of copyButtons)
  button.addEventListener('click', () => {
    closeMenus();
    dismissOperation();
    void (async () => {
      const key = button.dataset.copy;
      if (key === 'rich' ? !outputs : !selectedOutput(key)) return;
      try {
        if (key === 'rich') {
          if (!items) throw new Error('不正なコピー形式');
          await navigator.clipboard.write([
            new ClipboardItem({
              'text/html': new Blob([html(items)], { type: 'text/html' }),
              'text/plain': new Blob([plainText(items)], { type: 'text/plain' }),
            }),
          ]);
        } else {
          const data = selectedOutput(key)?.data;
          if (typeof data !== 'string') throw new Error('不正なコピー形式');
          await navigator.clipboard.writeText(data);
        }
        notify(messages.copy);
      } catch (error) {
        console.error('copy', error);
        notify(messages.copyFailed, true);
      }
    })();
  });
function closePanel() {
  const button = activePanel ? panelControls[activePanel].button : undefined;
  activePanel = undefined;
  sidePanel.hidden = true;
  resizer.hidden = true;
  for (const { button, section } of Object.values(panelControls)) {
    section.hidden = true;
    button.setAttribute('aria-expanded', 'false');
  }
  updatePanelLayout();
  if (button && !button.hidden) {
    setTabStop(button);
    button.focus({ preventScroll: true });
  }
}
function openPanel(panel: Panel) {
  if (panelControls[panel].button.hidden) return;
  closeMenus();
  activePanel = panel;
  setTabStop(panelControls[panel].button);
  sidePanel.hidden = false;
  resizer.hidden = false;
  for (const [key, { button, section }] of Object.entries(panelControls)) {
    section.hidden = key !== panel;
    button.setAttribute('aria-expanded', String(key === panel));
  }
  sidePanel.scrollTop = 0;
  updatePanelLayout();
}
function openSupport(key?: string) {
  openPanel('support');
  if (key) {
    const item = document.getElementById(key);
    if (item) {
      for (let parent = item.parentElement; parent; parent = parent.parentElement)
        if (parent instanceof HTMLDetailsElement) parent.open = true;
      item.focus({ preventScroll: true });
      item.scrollIntoView({ block: 'center', inline: 'nearest' });
    }
  }
}
// A search highlight is separate from original underline, links, selection and exports.
function hitRanges(hit: Hit): Range[] | null {
  const ranges: Range[] = [];
  for (const span of hit.spans) {
    const node = bodyNodes[span.item],
      item = items?.[span.item];
    if (!node || !item || item.kind === 'image') return null;
    const cell = span.cell;
    if ((item.kind === 'table') !== !!cell) return null;
    const root = cell ? node.querySelector<HTMLElement>(`[data-cell="${cell[0]}:${cell[1]}"]`) : node;
    const parts = item.kind === 'table' ? item.rows[cell![0]]?.[cell![1]]?.parts : item.parts;
    if (!root || !parts || root.textContent !== parts.map((p) => (p.origin === 'inline-image' ? '' : p.text)).join(''))
      return null;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let at = 0,
      start: Text | undefined,
      end: Text | undefined,
      first = 0,
      last = 0;
    for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
      const length = node.length;
      if (!start && span.start >= at && span.start < at + length) {
        start = node;
        first = span.start - at;
      }
      if (span.end > at && span.end <= at + length) {
        end = node;
        last = span.end - at;
        break;
      }
      at += length;
    }
    if (!start || !end) return null;
    const range = document.createRange();
    range.setStart(start, first);
    range.setEnd(end, last);
    ranges.push(range);
  }
  return ranges.length ? ranges : null;
}
function updateFindLabels() {
  for (const [row, { label, hits }] of findLabels) {
    const i = activeHit?.row === row ? selectedHit(hits, activeHit.key) : -1;
    label.textContent =
      hits.length > 1 ? (i < 0 ? `${hits.length}件` : `${i + 1}/${hits.length}件`) : `本文内検索：${hits.length}件`;
  }
}
function paintHit() {
  const highlights = typeof CSS !== 'undefined' ? CSS.highlights : undefined;
  highlights?.delete('cpv-find');
  if (!activeHit || !navigation) return;
  const hit = searchNavigation(navigation, activeHit.anchor).hits.find((h) => h.key === activeHit!.key),
    ranges = hit && hitRanges(hit);
  if (!ranges) {
    activeHit = undefined;
    updateFindLabels();
    return;
  }
  if (typeof Highlight !== 'undefined') highlights?.set('cpv-find', new Highlight(...ranges));
}
function goToHit(row: string, anchor: Anchor, hit: Hit, direct: boolean) {
  const ranges = hitRanges(hit);
  if (!ranges) {
    notify('本文内の位置を確認できませんでした。', true);
    return;
  }
  select('text');
  activeHit = { row, anchor, key: hit.key };
  if (typeof CSS !== 'undefined' && typeof Highlight !== 'undefined')
    CSS.highlights?.set('cpv-find', new Highlight(...ranges));
  updateFindLabels();
  const target = bodyNodes[hit.spans[0].item];
  if (direct) {
    target.tabIndex = -1;
    target.focus({ preventScroll: true });
  }
  const rect = ranges[0].getBoundingClientRect(),
    pane = documentPane.getBoundingClientRect();
  documentPane.scrollTop += rect.top - pane.top - (pane.height - rect.height) / 2;
}
function appendAnchor(cell: HTMLElement, row: string, anchor: Anchor) {
  if (!navigation) return;
  const result = searchNavigation(navigation, anchor);
  if (result.mode === 'direct') {
    const jump = document.createElement('button');
    jump.className = 'jump';
    jump.textContent = '本文へ移動';
    jump.addEventListener('click', () => goToHit(row, anchor, result.hits[0], true));
    cell.append(jump);
    return;
  }
  const controls = document.createElement('div');
  controls.className = 'anchor-find';
  const label = document.createElement('span');
  label.setAttribute('role', 'status');
  findLabels.set(row, { label, hits: result.hits });
  const button = (caption: string, action: () => void, description?: string) => {
    const element = document.createElement('button');
    element.className = 'jump';
    element.textContent = caption;
    if (description) element.setAttribute('aria-label', description);
    element.addEventListener('click', action);
    return element;
  };
  if (result.hits.length === 1) {
    controls.append(
      button('検索結果へ移動', () => goToHit(row, anchor, result.hits[0], false)),
      ' ',
      label,
    );
  } else if (result.hits.length > 1) {
    controls.classList.add('multiple');
    const move = (direction: -1 | 1) => {
      const key = moveHit(result.hits, activeHit?.row === row ? activeHit.key : undefined, direction);
      const hit = result.hits.find((h) => h.key === key);
      if (hit) goToHit(row, anchor, hit, false);
    };
    const previous = button('前へ', () => move(-1), '前の本文検索候補へ'),
      next = button('次へ', () => move(1), '次の本文検索候補へ');
    controls.append(previous, ' ', label, ' ', next);
  } else controls.append(label);
  cell.append(controls);
}
function renderBody() {
  if (!items) return;
  const openedTables = new Set(
    Array.from(
      textView.querySelectorAll<HTMLDetailsElement>('details.page-table-disclosure[open]'),
      (d) => d.dataset.page,
    ),
  );
  if (record && settings.inlineSupport) {
    textView.replaceChildren(renderSupported(items, candidatesFor(record), openSupport, settings.referenceStyles));
  } else {
    textView.innerHTML = html(items);
  }
  bodyNodes = Array.from(textView.children) as HTMLElement[];
  if (extracted) renderPhysicalTables(extracted.pages, openedTables);
  paintHit();
  updatePanelLayout();
}
const restoreControls = {
  leading: el<HTMLInputElement>('restore-leading'),
  internal: el<HTMLInputElement>('restore-internal'),
  paragraph: el<HTMLInputElement>('restore-paragraph'),
};
const readingControls = {
  panelSide: el<HTMLSelectElement>('panel-side'),
  lineHeight: el<HTMLInputElement>('line-height'),
  letterSpacing: el<HTMLInputElement>('letter-spacing'),
  paragraphSpacing: el<HTMLInputElement>('paragraph-spacing'),
  readingWidth: el<HTMLSelectElement>('reading-width'),
  highContrast: el<HTMLInputElement>('high-contrast'),
};
const panelWidthNarrow = el<HTMLButtonElement>('panel-width-narrow'),
  panelWidthWide = el<HTMLButtonElement>('panel-width-wide'),
  panelWidthLabel = el('panel-width-label');
const styleControls = Object.fromEntries(highlightKinds.map((k) => [k, el<HTMLSelectElement>(`style-${k}`)])) as Record<
  HighlightKind,
  HTMLSelectElement
>;
const colorControls = Object.fromEntries(
  highlightKinds.map((k) => [
    k,
    Object.fromEntries(colorThemes.map((t) => [t, el<HTMLInputElement>(`color-${k}-${t}`)])),
  ]),
) as Record<HighlightKind, Record<(typeof colorThemes)[number], HTMLInputElement>>;
const styleMode = el<HTMLSelectElement>('style-preset');
const referenceKinds = ['law', 'case', 'term'] as const;
const readingMode = el<HTMLSelectElement>('reading-mode'),
  quickReadingMode = el<HTMLSelectElement>('quick-reading-mode');
function updatePanelLayout() {
  const width = workspace.clientWidth,
    { min, max } = panelBounds(width),
    effective = effectivePanelWidth(settings.panelWidth, width);
  workspace.style.setProperty('--panel-width', `${effective}px`);
  resizer.setAttribute('aria-valuemin', String(min));
  resizer.setAttribute('aria-valuemax', String(max));
  resizer.setAttribute('aria-valuenow', String(effective));
  panelWidthLabel.textContent = `${effective}px`;
  panelWidthNarrow.disabled = effective <= min;
  panelWidthWide.disabled = effective >= max;
  const scrollbar = `${Math.max(0, documentPane.offsetWidth - documentPane.clientWidth)}px`;
  mainRegion.style.setProperty('--scrollbar-width', scrollbar);
  workspace.style.setProperty('--scrollbar-width', scrollbar);
}
function stepPanelWidth(delta: number) {
  const current = effectivePanelWidth(settings.panelWidth, workspace.clientWidth),
    previous = settings;
  settings = { ...settings, panelWidth: effectivePanelWidth(current + delta, workspace.clientWidth) };
  saveSettings(previous);
}
panelWidthNarrow.addEventListener('click', () => stepPanelWidth(-48));
panelWidthWide.addEventListener('click', () => stepPanelWidth(48));
const layoutObserver = new ResizeObserver(updatePanelLayout);
layoutObserver.observe(workspace);
layoutObserver.observe(documentPane);
layoutObserver.observe(textView);
layoutObserver.observe(pdfView);
window.addEventListener('resize', updatePanelLayout);
let drag: { id: number; x: number; width: number; direction: number; previous: Settings } | undefined;
resizer.addEventListener('pointerdown', (event) => {
  if (event.button !== 0 || window.innerWidth <= 760) return;
  event.preventDefault();
  drag = {
    id: event.pointerId,
    x: event.clientX,
    width: sidePanel.getBoundingClientRect().width,
    direction: settings.panelSide === 'left' ? 1 : -1,
    previous: settings,
  };
  resizer.setPointerCapture(event.pointerId);
  resizer.classList.add('dragging');
});
resizer.addEventListener('pointermove', (event) => {
  if (!drag || event.pointerId !== drag.id) return;
  settings = {
    ...settings,
    panelWidth: effectivePanelWidth(drag.width + (event.clientX - drag.x) * drag.direction, workspace.clientWidth),
  };
  updatePanelLayout();
});
function endDrag(event: PointerEvent) {
  if (!drag || event.pointerId !== drag.id) return;
  const previous = drag.previous;
  drag = undefined;
  resizer.classList.remove('dragging');
  saveSettings(previous);
}
resizer.addEventListener('pointerup', endDrag);
resizer.addEventListener('pointercancel', endDrag);
resizer.addEventListener('lostpointercapture', endDrag);
resizer.addEventListener('keydown', (event) => {
  if (window.innerWidth <= 760) return;
  const current = effectivePanelWidth(settings.panelWidth, workspace.clientWidth),
    { min, max } = panelBounds(workspace.clientWidth);
  let next: number;
  if (event.key === 'Home') next = min;
  else if (event.key === 'End') next = max;
  else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight')
    next = current + (event.key === 'ArrowRight' ? 24 : -24) * (settings.panelSide === 'left' ? 1 : -1);
  else return;
  event.preventDefault();
  const previous = settings;
  settings = { ...settings, panelWidth: effectivePanelWidth(next, workspace.clientWidth) };
  saveSettings(previous);
});
function applySettings() {
  const root = document.documentElement,
    p = bodyPresentation(settings);
  root.dataset.theme = p.theme;
  root.dataset.panelSide = settings.panelSide;
  root.dataset.contrast = p.contrast;
  root.dataset.readingWidth = settings.readingWidth;
  for (const [key, value] of Object.entries(p.properties)) root.style.setProperty(key, value);
  theme.value = settings.theme;
  fontFamily.value = settings.fontFamily;
  fontSize.value = String(settings.fontSize);
  el('font-label').textContent = `${settings.fontSize}px`;
  inlineSupport.checked = settings.inlineSupport;
  readingControls.panelSide.value = settings.panelSide;
  readingControls.readingWidth.value = settings.readingWidth;
  readingControls.highContrast.checked = settings.highContrast;
  for (const key of ['lineHeight', 'letterSpacing', 'paragraphSpacing'] as const) {
    readingControls[key].value = String(settings[key]);
    el(readingControls[key].id + '-label').textContent = String(settings[key]);
  }
  for (const kind of highlightKinds) {
    styleControls[kind].value = settings.referenceStyles[kind];
    for (const t of colorThemes) {
      const value = settings.referenceColors[kind][t];
      colorControls[kind][t].value = value;
      root.style.setProperty(`--style-${kind}-${t}`, value);
    }
  }
  root.dataset.underlineStyle = settings.inlineSupport ? settings.referenceStyles.underline : 'off';
  styleMode.value = currentStyleMode(settings);
  readingMode.value = quickReadingMode.value = currentReadingMode(settings);
  for (const key of Object.keys(restoreControls) as (keyof typeof restoreControls)[])
    restoreControls[key].checked = settings.restoration[key];
  updatePanelLayout();
}
function saveSettings(previous: Settings): boolean {
  applySettings();
  if (
    extracted &&
    Object.keys(restoreControls).some(
      (key) =>
        previous.restoration[key as keyof typeof restoreControls] !==
        settings.restoration[key as keyof typeof restoreControls],
    )
  )
    rebuild();
  else if (
    previous.inlineSupport !== settings.inlineSupport ||
    referenceKinds.some((k) => previous.referenceStyles[k] !== settings.referenceStyles[k])
  )
    renderBody();
  try {
    localStorage.setItem('settings', JSON.stringify(settings));
    return true;
  } catch (error) {
    console.error('settings write', error);
    notify(messages.settingsWrite, true);
    return false;
  }
}
function updateSettings() {
  const previous = settings;
  settings = manualSettings(
    previous,
    settingsFrom({
      ...settings,
      restoration: {
        leading: restoreControls.leading.checked,
        internal: restoreControls.internal.checked,
        paragraph: restoreControls.paragraph.checked,
      },
      theme: theme.value,
      fontFamily: fontFamily.value,
      fontSize: Number(fontSize.value),
      inlineSupport: inlineSupport.checked,
      panelSide: readingControls.panelSide.value,
      lineHeight: Number(readingControls.lineHeight.value),
      letterSpacing: Number(readingControls.letterSpacing.value),
      paragraphSpacing: Number(readingControls.paragraphSpacing.value),
      readingWidth: readingControls.readingWidth.value,
      highContrast: readingControls.highContrast.checked,
      referenceStyles: Object.fromEntries(highlightKinds.map((k) => [k, styleControls[k].value])),
      referenceColors: Object.fromEntries(
        highlightKinds.map((k) => [k, Object.fromEntries(colorThemes.map((t) => [t, colorControls[k][t].value]))]),
      ),
    }),
  );
  saveSettings(previous);
}
function initializeSettings() {
  const bundledChoices = registerBundledFonts(JSON.parse(el('bundled-fonts').textContent ?? '[]'));
  if (bundledChoices.length) {
    const group = document.createElement('optgroup');
    group.label = '\u540c\u68b1\u66f8\u4f53';
    for (const { id, label } of bundledChoices) {
      const option = document.createElement('option');
      option.value = id;
      option.textContent = label;
      group.append(option);
    }
    fontFamily.append(group);
  }
  try {
    const stored = localStorage.getItem('settings');
    if (stored !== null) settings = settingsFrom(JSON.parse(stored));
  } catch (error) {
    console.error('settings read', error);
    notify(messages.settingsRead, true);
  }
  applySettings();
}
for (const control of [
  theme,
  fontFamily,
  inlineSupport,
  ...Object.values(restoreControls),
  ...Object.values(readingControls),
  ...Object.values(styleControls),
  ...highlightKinds.flatMap((k) => colorThemes.map((t) => colorControls[k][t])),
])
  control.addEventListener(
    control instanceof HTMLInputElement && ['range', 'color'].includes(control.type) ? 'input' : 'change',
    updateSettings,
  );
fontSize.addEventListener('input', updateSettings);
for (const toggle of document.querySelectorAll<HTMLInputElement>('input[type="checkbox"][role="switch"]')) {
  toggle.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' || event.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey)
      return;
    event.preventDefault();
    if (!event.repeat) toggle.click();
  });
}
function choosePreset(control: HTMLSelectElement, kind: 'reading' | 'style') {
  const selected = control.value;
  const previous = settings;
  const mode = kind === 'reading' ? currentReadingMode(settings) : currentStyleMode(settings);
  if (selected === mode) return;
  if (
    selected !== 'custom' &&
    mode === 'custom' &&
    !window.confirm('カスタム設定を選択したプリセットで上書きしますか？')
  ) {
    applySettings();
    return;
  }
  if (kind === 'reading')
    settings =
      selected === 'custom' ? { ...settings, readingMode: 'custom' } : readingPreset(selected as ReadingMode, settings);
  else
    settings =
      selected === 'custom' ? { ...settings, styleMode: 'custom' } : stylePreset(selected as StyleMode, settings);
  saveSettings(previous);
}
for (const control of [readingMode, quickReadingMode])
  control.addEventListener('change', () => choosePreset(control, 'reading'));
styleMode.addEventListener('change', () => choosePreset(styleMode, 'style'));
el<HTMLButtonElement>('reset-settings').addEventListener('click', () => {
  if (!window.confirm('現在の設定をすべて初期設定に戻しますか？')) return;
  const previous = settings;
  settings = settingsFrom({});
  if (saveSettings(previous)) notify(messages.settingsReset);
});
for (const [key, { button }] of Object.entries(panelControls)) {
  const panel = key as Panel;
  button.addEventListener('click', () => (activePanel === panel ? closePanel() : openPanel(panel)));
}
panelTabList?.addEventListener('focusin', (event) => {
  if (event.target instanceof HTMLButtonElement && panelTabButtons.includes(event.target) && !event.target.hidden)
    setTabStop(event.target);
});
panelTabList?.addEventListener('keydown', (event) => {
  if (event.altKey || event.ctrlKey || event.metaKey) return;
  const visible = visiblePanelButtons();
  if (visible.length < 2) return;
  const index = visible.indexOf(document.activeElement as HTMLButtonElement);
  if (index < 0) return;
  let nextIndex = -1;
  if (event.key === 'ArrowDown' || event.key === 'ArrowRight') nextIndex = (index + 1) % visible.length;
  else if (event.key === 'ArrowUp' || event.key === 'ArrowLeft')
    nextIndex = (index - 1 + visible.length) % visible.length;
  else if (event.key === 'Home') nextIndex = 0;
  else if (event.key === 'End') nextIndex = visible.length - 1;
  else return;
  event.preventDefault();
  const next = visible[nextIndex];
  setTabStop(next);
  next.focus({ preventScroll: true });
});
const category = (title: string): string => {
  if (/品質/.test(title)) return 'PDF品質';
  if (/争点|判断開始/.test(title) && !/参照法/.test(title)) return '争点';
  if (/法令|法条|罰条/.test(title)) return '法令';
  if (/同じ判例|不服申立て|判例|参照事件|参照判例集/.test(title)) return '判例';
  if (/裁判官|個別意見/.test(title)) return '裁判官';
  if (/キーワード|論点|トピック|関連用語/.test(title)) return '論点・キーワード';
  if (/量刑|刑事|特許/.test(title)) return '刑事・知財情報';
  return '事件情報';
};
function makeSupportTable(label: string, kind?: string) {
  const table = document.createElement('table');
  table.className = kind ? `field-table ${kind}` : 'field-table';
  table.setAttribute('aria-label', label);
  const columns = document.createElement('colgroup');
  columns.append(document.createElement('col'), document.createElement('col'));
  const rows = document.createElement('tbody');
  table.append(columns, rows);
  return { table, rows };
}
function makeSupportGroup(label: string, showHeading = true) {
  const section = document.createElement('section');
  section.className = 'support-group';
  const title = document.createElement('h3');
  title.className = 'section-heading';
  title.append(document.createTextNode(label));
  const body = document.createElement('div');
  body.className = 'section-body';
  const { table, rows } = makeSupportTable(label);
  body.append(table);
  if (showHeading) section.append(title);
  section.append(body);
  return { section, rows, body };
}
function makeFieldRow(rows: HTMLTableSectionElement, field?: string) {
  const row = rows.insertRow();
  if (field) {
    const th = document.createElement('th');
    th.scope = 'row';
    th.textContent = field;
    row.append(th);
  }
  const cell = row.insertCell();
  if (!field) cell.colSpan = 2;
  return { row, cell };
}
function appendReference(parent: HTMLElement, label: string, url?: string) {
  if (!url) {
    parent.append(document.createTextNode(label));
    return;
  }
  const link = document.createElement('a');
  link.href = url;
  link.textContent = label;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  parent.append(link);
}
function appendNote(parent: HTMLElement, text: string) {
  const note = document.createElement('span');
  note.className = 'support-note';
  note.textContent = text;
  parent.append(note);
}
function renderArticleCommentarySection(getSection: (name: string) => HTMLDetailsElement) {
  const { section, rows } = makeSupportGroup('判例解説・記事', false);
  const addLinkRow = (
    field: string,
    entries: readonly { label: string; url?: string; dbpedia?: string }[],
    kind: 'url' | 'dbpedia',
  ) => {
    const matched = entries.filter((e) => e[kind]);
    if (!matched.length) return;
    const { cell } = makeFieldRow(rows, field);
    for (const e of matched) {
      const item = document.createElement('div');
      item.className = 'article-item';
      appendReference(item, e.label, e[kind]);
      cell.append(item);
    }
  };
  if (nickname?.names?.length) {
    const { cell } = makeFieldRow(rows, 'Wikipedia');
    for (const e of nickname.names) {
      const item = document.createElement('div');
      item.className = 'article-item';
      appendReference(item, e.label, e.url);
      cell.append(item);
    }
    addLinkRow('DBpedia', nickname.names, 'dbpedia');
  }
  if (nickname?.related?.length) {
    addLinkRow('Wikipedia（関連記事）', nickname.related, 'url');
    addLinkRow('DBpedia（関連記事）', nickname.related, 'dbpedia');
  }
  if (commentary?.items.length) {
    for (const series of reviewCommentarySeries) {
      const entries = commentary.items.filter((e) => e.series === series);
      if (!entries.length) continue;
      const { cell } = makeFieldRow(rows, commentarySeriesLabel(series));
      for (const e of entries) {
        const item = document.createElement('div');
        item.className = 'article-item';
        appendReference(item, e.heading ?? e.pub, e.url);
        const meta = document.createElement('span');
        meta.className = 'article-meta';
        meta.textContent = `（${e.pub}${e.no ? `〔${e.no}〕` : ''}・${e.period}）`;
        item.append(meta);
        cell.append(item);
      }
    }
    for (const series of officialCommentarySeries) {
      const entries = commentary.items.filter((e) => e.series === series);
      if (!entries.length) continue;
      const { cell } = makeFieldRow(rows, commentarySeriesLabel(series));
      for (const e of entries) {
        const item = document.createElement('div');
        item.className = 'article-item';
        appendReference(item, `${e.pub}（${e.period}）`, e.url);
        cell.append(item);
      }
    }
  }
  if (rows.rows.length) getSection('判例解説・記事').append(section);
}
function buildLawDetails(
  entry: CaseRecord['groups'][number]['items'][number],
  note: string,
  lawLink: LawArticleLink | null,
): HTMLDetailsElement {
  const details = document.createElement('details');
  details.className = 'law-details';
  const summary = document.createElement('summary');
  summary.textContent = '詳細';
  details.append(summary);
  if (note) {
    const { table, rows } = makeSupportTable(entry.label + 'の詳細', 'law-fields');
    for (const f of lawFields(note)) {
      const { cell: td } = makeFieldRow(rows, f.name);
      td.textContent = f.value;
    }
    details.append(table);
  }
  for (const ref of entry.references ?? []) {
    const extra = document.createElement('div');
    const { prefix, text } = referencePresentation(ref.label);
    if (prefix) extra.append(prefix);
    appendReference(extra, text, ref.url);
    details.append(extra);
  }
  if (lawLink) {
    const wikiDiv = document.createElement('div');
    wikiDiv.append('Wikipedia：');
    appendReference(wikiDiv, lawLink.label, lawLink.url);
    const dbpDiv = document.createElement('div');
    dbpDiv.append('DBpedia：');
    appendReference(dbpDiv, lawLink.label, lawLink.dbpedia);
    details.append(wikiDiv, dbpDiv);
  }
  return details;
}
function renderSupport() {
  const opened = new Set(
    [...supportContent.querySelectorAll<HTMLDetailsElement>('.support-category[open]')].map((d) => d.dataset.category),
  );
  const otherOpen = !!supportContent.querySelector('.other-laws[open]');
  const first = !supportContent.children.length;
  supportContent.replaceChildren();
  findLabels.clear();
  const order = [
    '事件情報',
    '判例解説・記事',
    '争点',
    '法令',
    '判例',
    '裁判官',
    '論点・キーワード',
    '刑事・知財情報',
    'PDF品質',
  ];
  const sections = new Map<string, HTMLDetailsElement>();
  const getSection = (name: string) => {
    let section = sections.get(name);
    if (!section) {
      section = document.createElement('details');
      section.className = 'support-category';
      section.dataset.category = name;
      section.open = first ? name === '事件情報' : opened.has(name);
      const summary = document.createElement('summary');
      summary.textContent = name;
      section.append(summary);
      sections.set(name, section);
    }
    return section;
  };
  if (nickname || commentary) renderArticleCommentarySection(getSection);
  for (const [gi, group] of (record?.groups ?? []).entries()) {
    const heading = groupHeading(group.title),
      categoryName = category(group.title),
      isIssue = group.title === '争点・判断（機械抽出）',
      sectionRoot = getSection(categoryName);
    const parts =
      group.title === lawGroup
        ? lawSections(group.items).map((part) => ({
            items: part.items,
            core: part.core,
            label: part.core ? '判断の中で参照している法令' : `その他の参照法令（${part.items.length}）`,
          }))
        : [{ items: group.items.map((entry, index) => ({ entry, index })), core: undefined, label: heading.label }];
    for (const part of parts) {
      const { section, rows } = makeSupportGroup(part.label, part.core !== false && part.label !== categoryName);
      for (const { entry, index: ii } of part.items) {
        const field = fieldValue(group.title, entry.label),
          { row, cell } = makeFieldRow(rows, field?.name);
        row.id = groupKey(gi, ii);
        row.tabIndex = -1;
        const value = document.createElement('div');
        value.className = 'field-value';
        if (/^(判示事項|裁判要旨|主な争点)/u.test(group.title)) {
          value.classList.add('narrative');
          value.tabIndex = 0;
        }
        if (!isIssue) {
          appendReference(value, field?.value ?? entryCaption(group.title, entry.label), entry.url);
          cell.append(value);
        }
        const note = entry.note ? presentationNotes(entry.note) : '';
        const isLaw = group.title === lawGroup || /^(争点別参照法条|罰条)/u.test(group.title);
        const lawId = isLaw ? lawIdFromUri(entry.id, entry.url) : null;
        const lawLink = lawId && lawLinks && Object.hasOwn(lawLinks, lawId) ? lawLinks[lawId] : null;
        if (isLaw && (note || entry.references?.length || lawLink)) {
          cell.append(buildLawDetails(entry, note, lawLink));
        } else {
          if (isIssue) {
            const { table, rows: detailRows } = makeSupportTable(entry.label, 'issue-fields');
            const issueNumber = entry.label.startsWith('争点 ') ? entry.label.slice(3) : null;
            const { cell: issue } = makeFieldRow(detailRows, issueNumber === null ? '争点' : '争点の番号');
            appendReference(issue, issueNumber ?? entry.label, entry.url);
            for (const f of issueFields(note)) {
              const { cell: td } = makeFieldRow(detailRows, f.name);
              td.textContent = f.value;
            }
            cell.append(table);
          } else if (note && group.title === '類似判例（機械推定）') {
            const { table, rows } = makeSupportTable(entry.label + 'の詳細', 'similar-fields');
            for (const f of similarCaseFields(note)) {
              const { cell: td } = makeFieldRow(rows, f.name);
              td.textContent = f.value;
            }
            cell.append(table);
          } else if (note) appendNote(cell, noteForDisplay(group.title, note));
          for (const ref of entry.references ?? []) {
            const extra = document.createElement('div');
            const { prefix, text } = referencePresentation(ref.label);
            if (prefix) extra.append(prefix);
            appendReference(extra, text, ref.url);
            cell.append(extra);
          }
        }
        if (entry.anchor) appendAnchor(cell, row.id, entry.anchor);
      }
      if (part.core === false) {
        const disclosure = document.createElement('details');
        disclosure.className = 'support-group other-laws';
        disclosure.open = otherOpen;
        const summary = document.createElement('summary');
        summary.className = 'section-heading';
        summary.textContent = part.label;
        disclosure.append(summary, section);
        sectionRoot.append(disclosure);
      } else sectionRoot.append(section);
    }
  }
  for (const name of order) {
    const section = sections.get(name);
    if (section) supportContent.append(section);
  }
  updateFindLabels();
}
function updateSourceLink(detail?: string): void {
  el<HTMLAnchorElement>('source').href = detailPageUrl(id, detail ?? defaultDetail);
}
async function loadSupport(caseId: string): Promise<void> {
  supportStatus.textContent = '読解支援データを読み込んでいます…';
  const nicknameStatus = el('nickname-status'),
    commentaryStatus = el('commentary-status');
  nicknameStatus.hidden = true;
  commentaryStatus.hidden = true;
  const main = (async () => {
    try {
      const response = await fetch(new URL(`data/${shardName(caseId)}`, location.href));
      record = caseRecord(await decodeShard(response), caseId);
      if (!explicitDetail && record?.detail !== undefined) updateSourceLink(`detail${record.detail}`);
      supportStatus.textContent = record ? '' : messages.supportAbsent;
      supportStatus.classList.toggle('visually-hidden', !!record);
      renderSupport();
      renderBody();
    } catch (error) {
      supportStatus.classList.remove('visually-hidden');
      record = null;
      console.error('knowledge graph', error);
      supportStatus.textContent = messages.supportRead;
      renderSupport();
      renderBody();
    }
  })();
  const names = (async () => {
    try {
      const response = await fetch(new URL('data/names/cases.json', location.href));
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      nickname = nicknameRecord(await response.json(), caseId);
      renderSupport();
    } catch (error) {
      nickname = null;
      nicknameStatus.hidden = false;
      console.error('Wikipedia/DBpedia case links', error);
      nicknameStatus.textContent = messages.nicknameRead;
      renderSupport();
    }
  })();
  const laws = (async () => {
    try {
      const response = await fetch(new URL('data/names/laws.json.gz', location.href));
      lawLinks = lawLinksRecord(await decodeGzipJson(response, '法令リンク索引'));
      renderSupport();
    } catch (error) {
      lawLinks = null;
      nicknameStatus.hidden = false;
      console.error('Wikipedia/DBpedia law links', error);
      nicknameStatus.textContent = messages.nicknameRead;
      renderSupport();
    }
  })();
  const commentaries = (async () => {
    try {
      const response = await fetch(new URL('data/commentaries/cases.json.gz', location.href));
      commentary = commentaryRecord(await decodeGzipJson(response, '判例解説目次索引'), caseId);
      renderSupport();
    } catch (error) {
      commentary = null;
      commentaryStatus.hidden = false;
      console.error('case commentaries', error);
      commentaryStatus.textContent = messages.commentaryRead;
      renderSupport();
    }
  })();
  await Promise.all([main, names, laws, commentaries]);
}
function renderPhysicalTables(pages: Page[], opened: Set<string | undefined>): void {
  if (!items) return;
  for (const placement of tablePagePlacements(items, pages)) {
    const details = document.createElement('details'),
      summary = document.createElement('summary');
    details.className = 'page-table-disclosure';
    details.dataset.page = String(placement.page);
    details.open = opened.has(details.dataset.page);
    const span = placement.tables.find((t) => t.series)?.series;
    summary.textContent =
      `表の物理構造（参考） PDF ${placement.page}ページ` +
      (span ? `（連続ページの表 ${span[0]}〜${span[1]} ページ）` : '');
    details.append(summary);
    for (const {
      reference: { page, table: candidate },
      series,
    } of placement.tables) {
      const wrapper = document.createElement('div');
      wrapper.className = 'physical-table-scroll';
      const table = document.createElement('table');
      table.setAttribute(
        'aria-label',
        `PDF ${page.number} ページ` + (series ? `（連続ページの表 ${series[0]}〜${series[1]} ページ）` : ''),
      );
      const body = document.createElement('tbody');
      for (const [r, cells] of candidate.rows.entries()) {
        const row = document.createElement('tr');
        for (const [c] of cells.entries()) {
          const span = candidate.spans?.find(
            (s) => r >= s.row && r < s.row + s.rowspan && c >= s.col && c < s.col + s.colspan,
          );
          if (span && (r !== span.row || c !== span.col)) continue;
          const cell = document.createElement('td');
          if (span) {
            cell.rowSpan = span.rowspan;
            cell.colSpan = span.colspan;
          }
          cell.textContent = tableCellText(page, candidate, r, c, settings.restoration.paragraph);
          row.append(cell);
        }
        body.append(row);
      }
      table.append(body);
      wrapper.append(table);
      details.append(wrapper);
    }
    if (placement.preview) {
      const label = document.createElement('p');
      label.textContent = '表・格子の構造未確定（原本ページ）';
      details.append(label);
      const pageInfo = pages.find((p) => p.number === placement.page);
      const show = () => {
        if (!details.open || details.querySelector('canvas')) return;
        const canvas = document.createElement('canvas');
        if (pageInfo) {
          const previewScale = Math.min(1.45, Math.sqrt(15_900_000 / (pageInfo.width * pageInfo.height)));
          const pw = Math.max(1, Math.round(pageInfo.width * previewScale)),
            ph = Math.max(1, Math.round(pageInfo.height * previewScale));
          canvas.width = 0;
          canvas.height = 0;
          canvas.style.width = `${pw}px`;
          canvas.style.aspectRatio = `${pw} / ${ph}`;
        }
        canvas.setAttribute('role', 'img');
        canvas.setAttribute('aria-label', `PDF ${placement.page}ページの表・格子`);
        canvas.className = 'table-reference-preview';
        details.append(canvas);
        void renderPreviewCanvas(placement.page, canvas);
      };
      details.addEventListener('toggle', show);
      show();
    }
    const before = bodyNodes.slice(placement.before).find((node) => node?.parentElement === textView);
    textView.insertBefore(details, before ?? null);
  }
}
function renderWarnings(pages: Page[], projectedItems: DocumentItem[], coveredGrids: ReadonlySet<number>): void {
  const entries = warningGroups(pages, projectedItems, coveredGrids),
    { button, section } = panelControls.notice;
  const focused = button === document.activeElement || section.contains(document.activeElement);
  button.hidden = !entries.length;
  if (button.hidden) {
    if (activePanel === 'notice') closePanel();
    if (button.tabIndex === 0) setTabStop(settingsButton);
    if (focused) settingsButton.focus({ preventScroll: true });
  }
  const rows = el<HTMLTableSectionElement>('warning-list');
  rows.replaceChildren();
  for (const entry of entries) {
    const { cell } = makeFieldRow(rows, entry.kind);
    cell.textContent = entry.message + '\nPDF ' + pageRanges(entry.pages) + 'ページ';
  }
}
function rebuild(): void {
  if (!extracted || !original) return;
  // Layout analysis may mark footers and add issues. Start from the same retained
  // extraction on each projection; never accumulate generated spaces or warnings.
  const pages = clonePagesForLayout(extracted.pages),
    fontSpaceWidths = extracted.fontSpaceWidths;
  const evidence: NavigationEvidence = { pageWraps: new Map(), localWraps: new Set(), judgmentStarts: new Set() };
  const blocks = documentBlocks(
      pages,
      fontSpaceWidths,
      settings.restoration,
      extracted.sourceLeading,
      extracted.imageBands,
      extracted.labelColumns,
      evidence,
    ),
    projectedItems = documentItems(blocks, pages, settings.restoration.paragraph);
  items = projectedItems;
  navigation = buildNavigation(items, pages, evidence);
  renderBody();
  renderSupport();
  renderWarnings(pages, projectedItems, extracted.coveredGrids);
  // Retain the current projection, not its potentially large serialized copies.
  outputs =
    canExportText(pages) || pages.some((page) => page.image || page.blockImages?.length)
      ? exportsFor({
          id,
          source,
          pdf: original,
          get settings() {
            return settings;
          },
          get html() {
            return html(projectedItems);
          },
          get markdown() {
            return markdown(projectedItems);
          },
          get plain() {
            return plainText(projectedItems);
          },
          get json() {
            return (
              JSON.stringify(
                {
                  schema: 'court-pdf-viewer/3',
                  status: 'unverified',
                  id,
                  source,
                  sha256: digest,
                  pdfjsVersion: PDFJS_VERSION,
                  coordinateSystem: 'top-left, PDF points',
                  offsetUnit: 'UTF-16',
                  pages,
                  items: projectedItems,
                  markdown: markdown(projectedItems),
                },
                null,
                2,
              ) + '\n'
            );
          },
        })
      : undefined;
  available();
}
async function main(): Promise<void> {
  initializeSettings();
  let documentInfo: ReturnType<typeof courtDocument>;
  try {
    documentInfo = courtDocument(new URLSearchParams(location.search));
  } catch (error) {
    throw new ViewerError('url', error);
  }
  id = documentInfo.id;
  source = documentInfo.source;
  filename = documentInfo.filename;
  explicitDetail = documentInfo.detail;
  defaultDetail = documentInfo.defaultDetail;
  document.title = `${documentInfo.title} | 裁判所PDF Viewer`;
  supportButton.hidden = !documentInfo.support;
  if (supportButton.hidden && supportButton.tabIndex === 0) setTabStop(settingsButton);
  updateSourceLink(explicitDetail);
  if (documentInfo.support) void loadSupport(id);
  status.textContent = messages.fetching;
  let response: Response, bytes: Uint8Array;
  try {
    response = await fetch(source, { credentials: 'omit', redirect: 'error' });
  } catch (error) {
    throw new ViewerError('pdf-network', error);
  }
  if (!response.ok) throw new ViewerError(httpFailure(response.status), `HTTP ${response.status}`);
  try {
    bytes = new Uint8Array(await response.arrayBuffer());
  } catch (error) {
    throw new ViewerError('pdf-network', error);
  }
  if (!new TextDecoder().decode(bytes.subarray(0, 1024)).includes('%PDF-')) throw new ViewerError('not-pdf');
  original = bytes;
  available();
  digest = await sha256(original);
  status.textContent = messages.reading;
  extracted = await extractPdf(original, (page, total) => {
    status.textContent = `${messages.reading}（${page.number}/${total}ページ）`;
    const previewScale = Math.min(1.45, Math.sqrt(15_900_000 / (page.width * page.height)));
    const pw = Math.max(1, Math.round(page.width * previewScale)),
      ph = Math.max(1, Math.round(page.height * previewScale));
    const preview = document.createElement('canvas');
    preview.className = 'pdf-page-canvas';
    preview.width = 0;
    preview.height = 0;
    preview.style.width = `${pw}px`;
    preview.style.aspectRatio = `${pw} / ${ph}`;
    const pageLabel = `PDF ${page.number} / ${total} ページ`;
    preview.setAttribute('role', 'img');
    preview.setAttribute('aria-label', pageLabel);
    const figure = document.createElement('figure'),
      label = document.createElement('figcaption');
    figure.dataset.page = String(page.number);
    label.setAttribute('aria-hidden', 'true');
    label.textContent = pageLabel;
    figure.append(preview, label);
    pdfView.append(figure);
    pdfObserver?.observe(figure);
  });
  rebuild();
  status.dataset.state = 'ready';
  status.hidden = true;
}
main().catch((error) => {
  status.hidden = true;
  status.dataset.state = 'error';
  loadFailure = error instanceof ViewerError ? error : new ViewerError('unexpected', error);
  el('load-error-message').textContent = failureMessage(loadFailure.code, loadFailure.page);
  const version =
    (
      globalThis as { chrome?: { runtime?: { getManifest?: () => { version: string } } } }
    ).chrome?.runtime?.getManifest?.().version ?? '';
  el('load-error-detail').textContent = [
    version && `拡張機能: ${version}`,
    id && `hanrei_id: ${id}`,
    source && `原本URL: ${source}`,
    `処理区分: ${loadFailure.code}`,
    loadFailure.page && `原本ページ: ${loadFailure.page}`,
    loadFailure.cause && String(loadFailure.cause),
  ]
    .filter(Boolean)
    .join('\n');
  showLoadFailure();
  console.error('document loading', error);
});
