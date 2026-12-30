import { ViewerError, pdfFailure } from '../support/messages.js';
import { glyphSpaces, collectFontSpaceWidths, detectErrorFontUsage, type FontSpaceWidths } from './glyph-spaces.js';
import {
  extractPaths,
  physicalTables,
  tableGrids,
  tableMarksResolved,
  filledTableProofs,
  hasTableProofCandidate,
  hasUnrepresentedGrid,
  hasTableDiagonal,
  allGridComponentsCovered,
  type RailRaster,
  type OperatorList,
} from './paths.js';
import {
  makePage,
  classifyInlineImages,
  classifyBlockImages,
  attachInlineImages,
  isMonochromeWhiteBg,
  columnWarning,
  type Page,
  type RawItem,
  type LeadingSpaceRun,
  type MarginNumberLayout,
  type Band,
  type Raster,
} from '../layout/core.js';
import { tableGlyphLines } from '../tables/table-glyphs.js';
import {
  positionedGlyphs,
  sourceLayoutEvidence,
  type NamingGlyphState,
  type GlyphMetric,
  type PositionedGlyphCache,
} from './source-glyphs.js';
export const PDFJS_VERSION = '6.5.438';
interface TextItem {
  str: string;
  transform: number[];
  width: number;
  height: number;
  dir: string;
  hasEOL: boolean;
  fontName: string;
}
interface Viewport {
  width: number;
  height: number;
  convertToViewportPoint(x: number, y: number): [number, number];
}
interface PdfPage {
  commonObjs?: { get(name: string): unknown };
  getViewport(options: { scale: number }): Viewport;
  getOperatorList(): Promise<OperatorList>;
  getAnnotations(options: { intent: 'any' }): Promise<unknown[]>;
  getTextContent(options: { disableNormalization: boolean }): Promise<{ items: unknown[] }>;
  render(options: {
    canvas: HTMLCanvasElement;
    canvasContext: CanvasRenderingContext2D;
    viewport: Viewport;
    background: string;
  }): { promise: Promise<void> };
  cleanup(): void;
}
interface PdfDocument {
  numPages: number;
  getPage(number: number): Promise<PdfPage>;
}
interface PdfLoadingTask {
  promise: Promise<PdfDocument>;
  destroy(): Promise<void>;
}
interface PdfModule {
  version: string;
  OPS: Record<string, number>;
  GlobalWorkerOptions: { workerSrc: string };
  VerbosityLevel?: { ERRORS: number; WARNINGS: number; INFOS: number };
  getDocument(options: Record<string, unknown>): PdfLoadingTask;
}
export interface PdfPreviewRenderer {
  render(pageNumber: number, canvas: HTMLCanvasElement): Promise<void>;
  destroy(): Promise<void>;
}
const vendor = (name: string) => new URL('../../vendor/' + name, import.meta.url).href;
export async function sha256(bytes: Uint8Array): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, '0')).join('');
}
function isTextItem(value: unknown): value is TextItem {
  return typeof value === 'object' && value !== null && 'str' in value && typeof value.str === 'string';
}
function makeCanvas(view: Viewport): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(view.width);
  canvas.height = Math.ceil(view.height);
  const ctx = canvas.getContext('2d', { willReadFrequently: true, alpha: false });
  if (!ctx) throw new Error('Canvas 2Dを利用できません');
  return [canvas, ctx];
}
function railRaster(canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D, scale: number): RailRaster {
  return { width: canvas.width, height: canvas.height, scale, read: (x, y, w, h) => ctx.getImageData(x, y, w, h).data };
}
async function loadPdfJs(): Promise<PdfModule> {
  let pdfjs: PdfModule;
  try {
    // @ts-expect-error Resolves to extension/vendor/pdf.mjs at runtime from extension/js/pdf/pdf.js.
    pdfjs = (await import('../../vendor/pdf.mjs')) as PdfModule;
  } catch (error) {
    let missing = false;
    try {
      const response = await fetch(vendor('pdf.mjs'));
      missing = response.status === 404;
    } catch {
      /* An import failure alone does not establish a missing file. */
    }
    throw new ViewerError(missing ? 'vendor-missing' : 'vendor-init', error);
  }
  if (pdfjs.version !== PDFJS_VERSION)
    throw new ViewerError('vendor-version', `PDF.js ${pdfjs.version}; required ${PDFJS_VERSION}`);
  pdfjs.GlobalWorkerOptions.workerSrc = vendor('pdf.worker.mjs');
  return pdfjs;
}
function openPdfDocument(pdfjs: PdfModule, bytes: Uint8Array): PdfLoadingTask {
  return pdfjs.getDocument({
    data: bytes.slice(),
    cMapUrl: vendor('cmaps/'),
    cMapPacked: true,
    standardFontDataUrl: vendor('standard_fonts/'),
    wasmUrl: vendor('wasm/'),
    iccUrl: vendor('iccs/'),
    useWorkerFetch: false,
    useWasm: true,
    stopAtErrors: true,
    verbosity: pdfjs.VerbosityLevel?.ERRORS ?? 0,
  });
}
export async function openPdfPreview(bytes: Uint8Array): Promise<PdfPreviewRenderer> {
  const pdfjs = await loadPdfJs();
  const task = openPdfDocument(pdfjs, bytes);
  let pdf: PdfDocument;
  try {
    pdf = await task.promise.catch((error) => {
      throw pdfFailure(error);
    });
  } catch (error) {
    await task.destroy();
    throw error;
  }
  let queue = Promise.resolve();
  return {
    render(pageNumber: number, canvas: HTMLCanvasElement): Promise<void> {
      const run = async () => {
        const page = await pdf.getPage(pageNumber).catch((error) => {
          throw pdfFailure(error, pageNumber);
        });
        try {
          const view = page.getViewport({ scale: 1 });
          const scale = Math.min(1.45, Math.sqrt(15_900_000 / (view.width * view.height)));
          const renderView = page.getViewport({ scale });
          canvas.width = Math.max(1, Math.ceil(renderView.width));
          canvas.height = Math.max(1, Math.ceil(renderView.height));
          const ctx = canvas.getContext('2d', { alpha: false });
          if (!ctx) throw new Error('原本表示を作成できません');
          await page.render({ canvas, canvasContext: ctx, viewport: renderView, background: '#ffffff' }).promise;
        } finally {
          page.cleanup();
        }
      };
      const next = queue.then(run, run);
      queue = next.catch(() => {});
      return next;
    },
    async destroy(): Promise<void> {
      await queue.catch(() => {});
      await task.destroy();
    },
  };
}
export async function extractPdf(
  bytes: Uint8Array,
  onPage: (page: Page, total: number) => void,
): Promise<{
  pages: Page[];
  fontSpaceWidths: FontSpaceWidths;
  sourceLeading: Map<number, Map<number, LeadingSpaceRun>>;
  imageBands: Map<number, Band[]>;
  labelColumns: Map<number, Map<number, number>>;
  coveredGrids: Set<number>;
}> {
  const pdfjs = await loadPdfJs();
  // PDF.js transfers its byte buffer to the worker. Keep the original bytes intact.
  const task = openPdfDocument(pdfjs, bytes);
  try {
    const pdf = await task.promise.catch((error) => {
      throw pdfFailure(error);
    });
    const coveredGrids = new Set<number>();
    const pages: Page[] = [];
    const numberLayouts: MarginNumberLayout[] = [];
    const fontSpaceWidths: FontSpaceWidths = new Map(),
      sourceLeading = new Map<number, Map<number, LeadingSpaceRun>>(),
      imageBands = new Map<number, Band[]>(),
      labelColumns = new Map<number, Map<number, number>>();
    const namingState: NamingGlyphState = { active: false, proved: true, run: [] };
    for (let number = 1; number <= pdf.numPages; number++) {
      const page = await pdf.getPage(number).catch((error) => {
        throw pdfFailure(error, number);
      });
      let parsed: Page;
      try {
        const view = page.getViewport({ scale: 1 });
        const viewport = (x: number, y: number) => view.convertToViewportPoint(x, y);
        const fontLookup = (name: string) => page.commonObjs?.get(name);
        const text = await page.getTextContent({ disableNormalization: true });
        const items: RawItem[] = text.items.filter(isTextItem).map((i) => {
          const [x, y] = viewport(i.transform[4], i.transform[5]);
          return {
            text: i.str,
            x,
            y,
            width: i.width,
            height: i.height || Math.hypot(i.transform[2], i.transform[3]),
            dir: i.dir,
            hasEOL: i.hasEOL,
            transform: [...i.transform],
            fontName: i.fontName,
          };
        });
        const operators = await page.getOperatorList();
        collectFontSpaceWidths(fontSpaceWidths, operators, pdfjs.OPS, fontLookup);
        const vector = extractPaths(operators, pdfjs.OPS, viewport, view);
        const imageOps = new Set(
          Object.entries(pdfjs.OPS)
            .filter(([name]) => /^paint.*Image/u.test(name))
            .map(([, op]) => op),
        );
        const hasImages = operators.fnArray.some((op) => imageOps.has(op));
        const grids = tableGrids(vector.tableRails);
        const blankCandidate =
          text.items.length === 0 &&
          operators.fnArray.length === 0 &&
          operators.argsArray.length === 0 &&
          (await page.getAnnotations({ intent: 'any' })).length === 0;
        const needsTableProof = hasTableProofCandidate(vector.paintedPaths);
        const needsRender =
          blankCandidate ||
          hasImages ||
          vector.paths.length > 0 ||
          grids.length > 0 ||
          needsTableProof ||
          vector.hasVectorFigure;
        const scale = Math.min(3, Math.sqrt(15_900_000 / (view.width * view.height)));
        const renderView = page.getViewport({ scale });
        let canvas: HTMLCanvasElement | undefined, ctx: CanvasRenderingContext2D | undefined;
        let detailCanvas: HTMLCanvasElement | undefined,
          detailCtx: CanvasRenderingContext2D | undefined,
          detailRasterCache: RailRaster | null | undefined;
        const getDetailRaster = async (): Promise<RailRaster | null> => {
          if (detailRasterCache !== undefined) return detailRasterCache;
          if (Math.ceil(view.width * 9) * Math.ceil(view.height * 9) > 45_000_000) {
            detailRasterCache = null;
            return null;
          }
          const detail = page.getViewport({ scale: 9 });
          [detailCanvas, detailCtx] = makeCanvas(detail);
          await page.render({ canvas: detailCanvas, canvasContext: detailCtx, viewport: detail, background: '#ffffff' })
            .promise;
          detailRasterCache = railRaster(detailCanvas, detailCtx, 9);
          return detailRasterCache;
        };
        try {
          let raster: Raster;
          if (needsRender) {
            [canvas, ctx] = makeCanvas(renderView);
            await page.render({ canvas, canvasContext: ctx, viewport: renderView, background: '#ffffff' }).promise;
            let pixels: Uint8ClampedArray | undefined;
            raster = {
              width: canvas.width,
              height: canvas.height,
              scale,
              get data() {
                if (!pixels) pixels = ctx!.getImageData(0, 0, this.width, this.height).data;
                return pixels;
              },
            };
          } else {
            raster = {
              width: Math.ceil(renderView.width),
              height: Math.ceil(renderView.height),
              scale,
              get data() {
                return new Uint8ClampedArray(0);
              },
            };
          }
          let glyphCache: PositionedGlyphCache | undefined;
          const getGlyphs = (): PositionedGlyphCache => {
            if (!glyphCache) {
              const metrics = new Map<number, GlyphMetric>();
              const glyphs = positionedGlyphs(operators, pdfjs.OPS, viewport, fontLookup, metrics, view);
              glyphCache = { glyphs, metrics };
            }
            return glyphCache;
          };
          const sourceRow = !hasImages && !grids.length ? () => getGlyphs().glyphs : undefined;
          // Positive empty-page evidence, not merely absence of extracted nonwhite text.
          const blank =
            blankCandidate &&
            raster.data.length === raster.width * raster.height * 4 &&
            raster.data.every((value) => value === 255);
          const primaryRaster = canvas && ctx ? railRaster(canvas, ctx, scale) : undefined;
          let provedPhysical: ReturnType<typeof physicalTables> = [];
          if (!blank && grids.length && primaryRaster) {
            provedPhysical = physicalTables(vector.tableRails, items, primaryRaster);
            if (provedPhysical.length < grids.length) {
              const detailRaster = await getDetailRaster();
              if (detailRaster) provedPhysical = physicalTables(vector.tableRails, items, detailRaster);
            }
          }
          let filled: ReturnType<typeof filledTableProofs> = [];
          if (!blank && needsTableProof && primaryRaster) {
            filled = filledTableProofs(vector.paintedPaths, items, primaryRaster, !vector.filledPaintUnresolved);
            const hasUnprovedIndependent = filled.some(
              (f) =>
                !f.table &&
                !grids.some(
                  (g) =>
                    f.bounds.x0 < g.xs.at(-1)! &&
                    g.xs[0] < f.bounds.x1 &&
                    f.bounds.y0 < g.ys.at(-1)! &&
                    g.ys[0] < f.bounds.y1,
                ),
            );
            if (!vector.filledPaintUnresolved && hasUnprovedIndependent) {
              const detailRaster = await getDetailRaster();
              if (detailRaster) filled = filledTableProofs(vector.paintedPaths, items, detailRaster, true);
            }
          }
          // Do not requalify a conventional grid rejected by its established proof.
          const independent = filled.filter(
            (f) =>
              !grids.some(
                (g) =>
                  f.bounds.x0 < g.xs.at(-1)! &&
                  g.xs[0] < f.bounds.x1 &&
                  f.bounds.y0 < g.ys.at(-1)! &&
                  g.ys[0] < f.bounds.y1,
              ),
          );
          const additional = independent.flatMap((f) => (f.table ? [f.table] : []));
          const provedTables = [...provedPhysical, ...additional];
          const underlinePaths = provedTables.length
            ? vector.paths.filter(
                (p) =>
                  !(
                    p.y1 - p.y0 <= 1.5 &&
                    provedTables.some(
                      (t) =>
                        p.x0 >= t.xs[0] - 0.5 &&
                        p.x1 <= t.xs.at(-1)! + 0.5 &&
                        t.ys.some((y) => Math.abs((p.y0 + p.y1) / 2 - y) <= 0.5 + 1e-7),
                    )
                  ),
              )
            : vector.paths;
          parsed = blank
            ? {
                number,
                width: view.width,
                height: view.height,
                raw: items,
                paths: [],
                lines: [],
                issues: [],
                blank: true,
              }
            : makePage(
                number,
                view.width,
                view.height,
                items,
                raster,
                underlinePaths,
                glyphSpaces(items, operators, pdfjs.OPS, {
                  viewport,
                  fontLookup,
                  pageSize: view,
                  positioned: getGlyphs,
                }),
                numberLayouts,
                sourceRow,
                hasImages,
              );
          if (!blank) parsed.paths = vector.paths;
          if (!blank && vector.frames.length) parsed.frames = vector.frames;
          parsed.issues.push(...vector.issues);
          if (!blank && detectErrorFontUsage(operators, pdfjs.OPS, fontLookup)) {
            parsed.issues.push('フォント読込エラー: 文字が欠落した可能性があります');
          }
          if (!blank && grids.length && primaryRaster) {
            for (const table of provedPhysical) {
              const literalRows = tableGlyphLines(
                table,
                items,
                operators,
                pdfjs.OPS,
                viewport,
                fontLookup,
                view,
                getGlyphs().glyphs,
              );
              if (literalRows) {
                table.literalRows = literalRows;
                const intersectsUnderline = parsed.lines.some(
                  (line) =>
                    line.parts.some((p) => p.underline) &&
                    line.x0 <= table.xs.at(-1)! &&
                    line.x1 >= table.xs[0] &&
                    line.y >= table.ys[0] &&
                    line.y <= table.ys.at(-1)!,
                );
                if (
                  !hasImages &&
                  items.length === text.items.length &&
                  !intersectsUnderline &&
                  tableMarksResolved(table, vector)
                )
                  table.marksResolved = true;
              }
            }
            if (provedPhysical.length) parsed.physicalTables = provedPhysical;
            if (!parsed.issues.some((issue) => issue.includes('格子構造')))
              parsed.issues.push('罫線付きの表・格子構造: 行列関係未解決');
          }
          if (additional.length) parsed.referenceTables = additional;
          const pageTables = [...(parsed.physicalTables ?? []), ...additional];
          const diagRaster = detailRasterCache ?? primaryRaster;
          if (
            independent.some((f) => !f.table) ||
            grids.length > (parsed.physicalTables?.length ?? 0) ||
            hasUnrepresentedGrid(vector.tableRails, pageTables) ||
            (diagRaster ? hasTableDiagonal(vector.diagonalLines, pageTables, diagRaster) : false)
          )
            parsed.tablePreview = true;
          if (
            !parsed.tablePreview &&
            !additional.length &&
            !vector.paintUnresolved &&
            !vector.issues.some((issue) => !issue.includes('格子構造')) &&
            allGridComponentsCovered(vector.gridRails, parsed.physicalTables ?? [])
          )
            coveredGrids.add(number);
          const canvasPng = (target: HTMLCanvasElement, message: string) => {
            const dataUrl = target.toDataURL('image/png');
            if (!dataUrl.startsWith('data:image/png;base64,') || dataUrl.length < 30) throw new Error(message);
            return { width: target.width, height: target.height, dataUrl };
          };
          let inlineHandled = false;
          let blockHandled = false;
          if (hasImages && canvas) {
            const inlineCandidates =
              !blank &&
              !grids.length &&
              !parsed.physicalTables?.length &&
              !parsed.tablePreview &&
              vector.imageBands?.length
                ? classifyInlineImages(vector.imageBands, parsed.lines, items)
                : null;
            if (inlineCandidates) {
              inlineHandled = true;
              const cropCanvas = document.createElement('canvas');
              const cropCtx = cropCanvas.getContext('2d', { willReadFrequently: true });
              if (!cropCtx) throw new Error('画像を切り抜く描画コンテキストを作成できません');
              try {
                const attachments = inlineCandidates.map((candidate) => {
                  const sx = Math.min(
                    Math.max(0, Math.floor(candidate.band.x0 * scale)),
                    Math.max(0, canvas!.width - 1),
                  );
                  const sy = Math.min(
                    Math.max(0, Math.floor(candidate.band.y0 * scale)),
                    Math.max(0, canvas!.height - 1),
                  );
                  const ex = Math.min(canvas!.width, Math.ceil(candidate.band.x1 * scale));
                  const ey = Math.min(canvas!.height, Math.ceil(candidate.band.y1 * scale));
                  const sw = Math.max(1, ex - sx),
                    sh = Math.max(1, ey - sy);
                  cropCanvas.width = sw;
                  cropCanvas.height = sh;
                  cropCtx.fillStyle = '#ffffff';
                  cropCtx.fillRect(0, 0, sw, sh);
                  cropCtx.drawImage(canvas!, sx, sy, sw, sh, 0, 0, sw, sh);
                  const image: ReturnType<typeof canvasPng> & { mono?: boolean } = canvasPng(
                    cropCanvas,
                    '行内画像を保存できません',
                  );
                  if (isMonochromeWhiteBg(cropCtx.getImageData(0, 0, sw, sh).data, sw, sh)) image.mono = true;
                  return { ...candidate, image };
                });
                attachInlineImages(parsed.lines, attachments, items);
                parsed.issues.push('行内画像を含むページ: 切り抜き画像として表示、文字抽出は対象外');
              } finally {
                cropCanvas.width = 0;
                cropCanvas.height = 0;
              }
            } else {
              const blockCandidates =
                !blank &&
                !grids.length &&
                !parsed.physicalTables?.length &&
                !parsed.referenceTables?.length &&
                !parsed.tablePreview &&
                vector.imageBands?.length
                  ? classifyBlockImages(vector.imageBands, parsed.lines, view.width, view.height)
                  : null;
              if (blockCandidates) {
                blockHandled = true;
                const cropCanvas = document.createElement('canvas');
                const cropCtx = cropCanvas.getContext('2d');
                if (!cropCtx) throw new Error('画像を切り抜く描画コンテキストを作成できません');
                try {
                  parsed.blockImages = blockCandidates.map((candidate) => {
                    const sx = Math.min(
                      Math.max(0, Math.floor(candidate.band.x0 * scale)),
                      Math.max(0, canvas!.width - 1),
                    );
                    const sy = Math.min(
                      Math.max(0, Math.floor(candidate.band.y0 * scale)),
                      Math.max(0, canvas!.height - 1),
                    );
                    const ex = Math.min(canvas!.width, Math.ceil(candidate.band.x1 * scale));
                    const ey = Math.min(canvas!.height, Math.ceil(candidate.band.y1 * scale));
                    const sw = Math.max(1, ex - sx),
                      sh = Math.max(1, ey - sy);
                    cropCanvas.width = sw;
                    cropCanvas.height = sh;
                    cropCtx.fillStyle = '#ffffff';
                    cropCtx.fillRect(0, 0, sw, sh);
                    cropCtx.drawImage(canvas!, sx, sy, sw, sh, 0, 0, sw, sh);
                    return {
                      ...canvasPng(cropCanvas, '切り抜き画像を保存できません'),
                      afterLine: candidate.afterLine,
                      band: candidate.band,
                    };
                  });
                  parsed.issues.push('切り抜き画像を含むページ: 切り抜き画像として表示、文字抽出は対象外');
                } finally {
                  cropCanvas.width = 0;
                  cropCanvas.height = 0;
                }
              } else {
                if (vector.imageBands?.length) imageBands.set(number, vector.imageBands);
                parsed.image = canvasPng(canvas, '原本ページの画像を保存できません');
                parsed.issues.push('画像描画を含むページ: 原本頁画像を保持、頁内構造の復元は未確認');
              }
            }
          } else if (
            !hasImages &&
            canvas &&
            vector.hasVectorFigure &&
            !grids.length &&
            !parsed.physicalTables?.length &&
            !parsed.referenceTables?.length &&
            !parsed.tablePreview &&
            parsed.issues.includes(columnWarning)
          ) {
            parsed.image = canvasPng(canvas, '原本ページの画像を保存できません');
            parsed.issues.push('図表・画像描画を含むページ: 原本頁画像を保持、頁内構造の復元は未確認');
          }
          if (items.length !== text.items.length)
            parsed.issues.push('テキスト項目以外の構造が存在します: 抽出原文の照合が必要');
          if (!blank && !grids.length && (!hasImages || inlineHandled || blockHandled || imageBands.has(number))) {
            const evidence = sourceLayoutEvidence(
              parsed,
              operators,
              pdfjs.OPS,
              viewport,
              fontLookup,
              hasImages && !inlineHandled && !blockHandled,
              getGlyphs().glyphs,
              namingState,
            );
            sourceLeading.set(number, evidence.leading);
            if (evidence.labelColumns.size) labelColumns.set(number, evidence.labelColumns);
          } else {
            namingState.active = false;
            namingState.run = [];
          }
          pages.push(parsed);
        } finally {
          if (canvas) {
            canvas.width = 0;
            canvas.height = 0;
          }
          if (detailCanvas) {
            detailCanvas.width = 0;
            detailCanvas.height = 0;
          }
        }
      } catch (error) {
        throw pdfFailure(error, number);
      } finally {
        page.cleanup();
      }
      onPage(parsed, pdf.numPages);
    }
    return { pages, fontSpaceWidths, sourceLeading, imageBands, labelColumns, coveredGrids };
  } finally {
    await task.destroy();
  }
}
