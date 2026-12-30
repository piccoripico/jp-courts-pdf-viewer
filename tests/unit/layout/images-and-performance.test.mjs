import { describe } from 'node:test';
import * as _m0 from 'node:test';
import * as _m1 from 'node:assert/strict';
import * as _m2 from '../../../extension/js/layout/core.js';
import * as _m3 from 'node:fs';
import * as _m4 from '../../../extension/js/support/support.js';
import * as _m5 from '../../../extension/js/layout/page-lines.js';
import * as _m6 from '../../../extension/js/pdf/paths.js';
import * as _m7 from '../../../extension/js/support/messages.js';
import * as _m8 from '../../../extension/js/support/navigation.js';
import * as _m9 from '../../../extension/js/layout/layout-regions.js';
import * as _m10 from 'node:path';
import * as _m11 from '../../../extension/js/export/serialize.js';
import * as _m12 from '../../../extension/js/export/presentation.js';

describe('Interleaved image pages and markers', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const core = _m2;
  const image={width:2,height:1,dataUrl:'data:image/png;base64,iVBORw0KGgo='};
  const part=(page,text,underline=false)=>({page,line:1,text,underline,origin:'extracted',item:0,start:0,end:text.length});
  const block=(...parts)=>({kind:'paragraph',parts});
  const p=(number,withImage=false)=>({number,width:100,height:100,raw:[],paths:[],lines:[],issues:[],...(withImage?{image}: {})});

  test('image pages are interleaved with actual text parts, including a cross-page block and consecutive image-only pages',()=>{
    const blocks=[block(part(1,'A'),part(2,'B',true),part(5,'C')),block(part(6,'D'))];
    const pages=[p(1),p(2,true),p(3,true),p(4,true),p(5),p(6,true)];
    const before=JSON.stringify({blocks,pages});
    const items=core.documentItems(blocks,pages);
    assert.deepEqual(items.map(i=>i.kind==='image'?i.page:i.parts.map(p=>p.text).join('')),['AB',2,3,4,'C','D',6]);
    assert.deepEqual(items.filter(i=>i.kind!=='image').flatMap(i=>i.parts),blocks.flatMap(i=>i.parts));
    assert.equal(JSON.stringify({blocks,pages}),before);
  });

  test('one self-contained image in HTML and Markdown, a separately labeled TXT marker, no fabricated source text',()=>{
    const items=core.documentItems([block(part(2,'text',true))],[p(1,true),p(2)]);
    const h=core.html(items),md=core.markdown(items),txt=core.plainText(items);
    assert.match(h,/<figure[^>]*>.*<img[^>]*src="data:image\/png;base64,iVBORw0KGgo="/s);
    assert.ok(h.indexOf('PDF 1ページ')<h.indexOf('<u>text</u>'));
    assert.ok(md.includes(image.dataUrl));assert.equal(md.split(image.dataUrl).length,2);
    assert.equal(txt,'［画像］\n\ntext');assert.ok(!txt.includes('base64'));assert.ok(!h.includes('<figcaption'));
  });

  test('ordinary and true blank output unchanged; image-only sequence has one element',()=>{
    const b=[block(part(1,'literal  ')),block(part(2,'next'))];
    assert.deepEqual(core.documentItems(b,[p(1),p(2)]),b);
    assert.equal(core.markdown(core.documentItems(b,[p(1),p(2)])),core.markdown(b));
    assert.deepEqual(core.documentItems([], [{...p(1),blank:true}]),[]);
    assert.deepEqual(core.documentItems([], [p(1,true)]),[{kind:'image',page:1,image}]);
  });
});

describe('Source-order image projection', () => {
  const core = _m2;
  const test = _m0.default;
  const assert = _m1.default;
  const { readFileSync } = _m3;
  const viewer=readFileSync(new URL('../../../src/viewer.ts',import.meta.url),'utf8');
  const html=readFileSync(new URL('../../../extension/viewer.html',import.meta.url),'utf8');

  test('R082 screen, navigation and export have one source-order projection',()=>{
   assert.equal('documentDisplayItems' in core,false,'no competing screen-only projection');
   assert.doesNotMatch(viewer,/pageImagesView|displayItems/);
   assert.doesNotMatch(html,/id="page-images"/);
   assert.match(viewer,/renderSupported\(items,/);
   assert.match(viewer,/textView\.replaceChildren\(renderSupported\(items,/);
   assert.doesNotMatch(viewer,/\.innerHTML\s*\+?=/);
   assert.match(viewer,/buildNavigation\(items,\s*pages,\s*evidence\)/);
  });
});

describe('Layout cloning, raster skipping, and matcher scaling', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const { readFileSync } = _m3;
  const core = _m2;
  const { referenceMatcher } = _m4;
  const read = (p) => readFileSync(new URL('../../../' + p, import.meta.url), 'utf8');

  test('R238 clonePagesForLayout clones mutable page fields without deep-cloning immutable raw/table/image data', () => {
    assert.equal(typeof core.clonePagesForLayout, 'function');

    const raw = [{ text: '主文', x: 100, y: 100, width: 24, height: 12, dir: 'ltr', hasEOL: true, transform: [12, 0, 0, 12, 100, 100] }];
    const paths = [{ x0: 10, x1: 90, y0: 20, y1: 21 }];
    const physicalTables = [{ xs: [10, 50, 90], ys: [10, 30, 50], rows: [[[], []]], boundarySpaces: [] }];
    const referenceTables = [{ xs: [10, 50], ys: [60, 80], rows: [[[]]], boundarySpaces: [] }];
    const image = { width: 100, height: 100, dataUrl: 'data:image/png;base64,AAAA' };
    const parts = [{ text: '主文', underline: false, page: 1, line: 1, origin: 'extracted', item: 0, start: 0, end: 2 }];
    const original = [{
      number: 1,
      width: 595,
      height: 842,
      raw,
      paths,
      lines: [{ x0: 100, x1: 124, y: 100, height: 12, kind: 'heading', parts, bands: [] }],
      issues: ['既存の警告'],
      physicalTables,
      referenceTables,
      image,
    }];

    const cloned = core.clonePagesForLayout(original);
    assert.notEqual(cloned, original);
    assert.notEqual(cloned[0], original[0]);
    assert.notEqual(cloned[0].issues, original[0].issues);
    assert.notEqual(cloned[0].lines, original[0].lines);
    assert.notEqual(cloned[0].lines[0], original[0].lines[0]);

    cloned[0].issues.push('レイアウト警告');
    cloned[0].lines[0].kind = 'footer';
    assert.deepEqual(original[0].issues, ['既存の警告']);
    assert.equal(original[0].lines[0].kind, 'heading');

    assert.equal(cloned[0].raw, raw);
    assert.equal(cloned[0].paths, paths);
    assert.equal(cloned[0].physicalTables, physicalTables);
    assert.equal(cloned[0].referenceTables, referenceTables);
    assert.equal(cloned[0].image, image);
    assert.equal(cloned[0].lines[0].parts, parts);
  });

  test('R238 confirmedBands skips raster.data reads when no underline path candidate overlaps the line band', () => {
    const throwRaster = {
      width: 1200,
      height: 1500,
      scale: 3,
      get data() {
        throw new Error('raster.data must not be accessed without an underline candidate');
      },
    };
    const raw = [{ text: '本文の行です。', x: 50, y: 100, width: 72, height: 12, dir: 'ltr', hasEOL: true, transform: [12, 0, 0, 12, 50, 100] }];
    const p = core.makePage(1, 595, 842, raw, throwRaster, []);
    assert.equal(p.lines.length, 1);
    assert.deepEqual(p.issues, []);

    // Far-away path unrelated to row y=100 must also avoid reading raster.data
    const p2 = core.makePage(1, 595, 842, raw, throwRaster, [{ x0: 50, x1: 122, y0: 400, y1: 401 }]);
    assert.equal(p2.lines.length, 1);

    // Low-scale warning must still fire without reading raster.data
    const lowScaleRaster = {
      width: 1200,
      height: 1500,
      scale: 2.5,
      get data() {
        throw new Error('raster.data must not be accessed without an underline candidate');
      },
    };
    const p3 = core.makePage(1, 595, 842, raw, lowScaleRaster, []);
    assert.ok(p3.issues.includes('描画解像度が3画素/pt未満: 下線精度未確認'));
  });

  test('R238 referenceMatcher first-char bucket lookup matches longest-first, statutes, and scales cleanly', () => {
    const candidates = [
      { label: '民法第709条', key: 'L/709', kind: 'law' },
      { label: '民法第710条', key: 'L/710', kind: 'law' },
      { label: '民法第1条の第2項', key: 'L/1-2', kind: 'law' },
      { label: '最大判昭和40年6月30日', key: 'C/s40', kind: 'case' },
      { label: '共同不法行為', key: 'T/joint' },
      { label: '不法行為', key: 'T/tort' },
    ];
    for (let k = 0; k < 500; k++) {
      candidates.push({ label: `ダミー法令${k}法第1条`, key: `L/dummy-${k}`, kind: 'law' });
      candidates.push({ label: `ダミー判例${k}`, key: `C/dummy-${k}`, kind: 'case' });
    }
    const match = referenceMatcher(candidates);
    const sample = '民法第７０９条、同法第710条及び旧民法第709条並びに民法第1条の第2項に基づく共同不法行為及び最大判昭和40年6月30日。';
    match(sample); // warm up JIT before timing
    const start = performance.now();
    const hits = match(sample);
    const elapsed = performance.now() - start;
    assert.ok(elapsed < 500, `matching took too long: ${elapsed}ms`);
    assert.deepEqual(
      hits.map((h) => [sample.slice(h.start, h.end), h.key, h.kind ?? null]),
      [
        ['民法第７０９条', 'L/709', 'law'],
        ['同法第710条', 'L/710', 'law'],
        ['民法第1条の第2項', 'L/1-2', 'law'],
        ['共同不法行為', 'T/joint', null],
        ['最大判昭和40年6月30日', 'C/s40', 'case'],
      ]
    );
  });

  test('R238 M2/M5 viewer & pdf contracts: openPdfPreview, shallow rebuild, and endDrag previous settings', () => {
    const pdfTs = read('src/pdf/pdf.ts');
    const viewerTs = read('src/viewer.ts');
    assert.match(pdfTs, /export async function openPdfPreview\(/);
    assert.doesNotMatch(viewerTs, /structuredClone\(extracted\.pages\)/);
    assert.match(viewerTs, /clonePagesForLayout\(extracted\.pages\)/);
    assert.match(viewerTs, /saveSettings\([^)]*previous/);
  });
});

describe('Inline images, vector diagrams, and multi-page origins', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const { readFileSync } = _m3;
  const core = _m2;
  const pageLines = _m5;
  const pathsMod = _m6;
  const messages = _m7;
  const nav = _m8;
  const support = _m4;
  const regions = _m9;
  const read = (p) => readFileSync(new URL('../../../' + p, import.meta.url), 'utf8');
  const em = 12;
  const raster = { width: 1200, height: 1600, scale: 3, data: new Uint8ClampedArray(1200 * 1600 * 4).fill(255) };

  function makeRawLine(pageNo, idx, text, x0, y, width, { kind = 'body', height = em, parts = null, fontName = 'f1' } = {}) {
    const x1 = x0 + width;
    const raw = { text, x: x0, y, width, height, dir: 'ltr', hasEOL: true, transform: [height, 0, 0, height, x0, y], fontName };
    const lineParts = parts ?? [{ text, underline: false, page: pageNo, line: idx + 1, origin: 'extracted', item: idx, start: 0, end: text.length }];
    return { raw, line: { x0, x1, y, height, kind, parts: lineParts, bands: [] } };
  }

  function buildPage(number, specs, { width = 595, height = 842, issues = [], image = undefined, marginLineNumbers = undefined } = {}) {
    const raws = [];
    const lines = [];
    for (let i = 0; i < specs.length; i++) {
      const s = specs[i];
      const items = s.items ?? [{ text: s.text, x0: s.x0, width: s.width ?? s.text.length * (s.height ?? em) }];
      const lineParts = [];
      for (const it of items) {
        if (it.geometry) {
          lineParts.push({ text: it.text, underline: false, page: number, line: i + 1, origin: 'geometry', x0: it.x0, x1: it.x0 + it.width });
        } else {
          const rawIdx = raws.length;
          raws.push({
            text: it.text, x: it.x0, y: s.y, width: it.width, height: s.height ?? em,
            dir: 'ltr', hasEOL: !!it.eol, transform: [s.height ?? em, 0, 0, s.height ?? em, it.x0, s.y],
            fontName: it.fontName ?? 'f1'
          });
          if (it.text.trim() || !it.skipPart) {
            lineParts.push({ text: it.text, underline: !!it.underline, page: number, line: i + 1, origin: 'extracted', item: rawIdx, start: 0, end: it.text.length });
          }
        }
      }
      const x0 = Math.min(...items.map(it => it.x0));
      const x1 = Math.max(...items.map(it => it.x0 + it.width));
      lines.push({ x0, x1, y: s.y, height: s.height ?? em, kind: s.kind ?? 'body', parts: lineParts, bands: [] });
    }
    return { number, width, height, raw: raws, paths: [], lines, issues: [...issues], ...(image ? { image } : {}), ...(marginLineNumbers ? { marginLineNumbers } : {}) };
  }

  test('R239 1. UI wording, font fallback stacks (BIZ UDGothic/Mincho), and no duplicate fallback', () => {
    const html = read('extension/viewer.html');
    const css = read('extension/viewer.css');
    const tooltip = html.match(/id="font-fallback-help" role="tooltip">([^<]+)<\/span>/)?.[1];
    assert.equal(tooltip, 'ブラウザ既定はブラウザのフォント設定に従います。個別指定のフォントが使えない場合は、ゴシック系は BIZ UDゴシック、明朝系は BIZ UD明朝を優先して表示します。');

    const about = html.match(/<details id="about-rights"[^>]*>[\s\S]*?<\/details>/)?.[0] ?? '';
    const firstP = about.match(/<p>([^<]+)<\/p>/)?.[1];
    assert.equal(firstP, '裁判所ウェブサイト「裁判例検索」に掲載されているPDFの閲覧・読解を支援するビューアです。PDFのテキスト化、画面表示の調整、事件に関する情報の表示などの機能を備えています。');

    assert.match(css, /--body-font:"BIZ UDGothic","Meiryo",/);
    assert.doesNotMatch(css, /"BIZ UDGothic","BIZ UDGothic"/);
    assert.match(support.fonts['biz-ud'], /^"BIZ UDGothic","Meiryo",/);
    assert.match(support.fonts['biz-udp'], /^"BIZ UDPGothic","BIZ UDGothic","Meiryo",/);
    assert.match(support.fonts['biz-ud-mincho'], /^"BIZ UDMincho","BIZ UDMincho Medium","Yu Mincho",/);
    assert.match(support.fonts['biz-mincho'], /^"BIZ UDPMincho","BIZ UDMincho","BIZ UDMincho Medium",/);
    for (const [k, v] of Object.entries(support.fonts)) {
      const list = v.split(',');
      assert.equal(new Set(list).size, list.length, `duplicate font entry in ${k}: ${v}`);
    }
  });

  test('R239 2. Inline small images: classify, attach, serialize, preserve sentence continuity, negative controls', () => {
    assert.equal(typeof pageLines.mergeImageBands, 'function', 'mergeImageBands must be exported');
    assert.equal(typeof pageLines.classifyInlineImages, 'function', 'classifyInlineImages must be exported');
    assert.equal(typeof pageLines.attachInlineImages, 'function', 'attachInlineImages must be exported');

    // 93104-like page 1 (near bottom so p1 -> p2 wraps naturally) + page 2 continuation
    const p1 = buildPage(1, [
      { kind: 'heading', y: 120, items: [{ text: '理　由', x0: 256, width: 84 }] },
      { kind: 'body', y: 740, items: [{ text: '１　事案の概要', x0: 97.3, width: 96 }] },
      { kind: 'body', y: 765, items: [{ text: '被上告人は，', x0: 121.8, width: 72 }, { text: '争点甲について検討の上で', x0: 193.8, width: 344.6 }] },
      { kind: 'body', y: 790, items: [{ text: '本件変更を', x0: 85.1, width: 453.3 }] },
    ]);
    const p2 = buildPage(2, [
      { kind: 'body', y: 116, items: [{ text: 'した。', x0: 85.1, width: 36 }] },
      { kind: 'body', y: 142, items: [{ text: '２　判断', x0: 97.3, width: 72 }] },
    ]);
    const bands = [{ x0: 97.3, x1: 121.8, y0: 754.5, y1: 766.5 }]; // 24.5x12 at head of line index 2 (y=765)
    const classified = pageLines.classifyInlineImages(bands, p1.lines, p1.raw);
    assert.ok(classified && classified.length === 1 && classified[0].lineIndex === 2, 'single line-head small image must classify');

    const png = { width: 74, height: 36, dataUrl: 'data:image/png;base64,AA==' };
    pageLines.attachInlineImages(p1.lines, classified.map(c => ({ ...c, image: png })));
    p1.issues.push('行内画像を含むページ: 切り抜き画像として表示、文字抽出は対象外');

    assert.equal(p1.lines[2].x0, 97.3);
    assert.equal(p1.lines[2].parts[0].origin, 'inline-image');
    assert.equal(p1.lines[2].parts[0].text, '［画像］');

    const wg = messages.warningGroups([p1, p2], [], new Set());
    assert.deepEqual(wg.map(g => [g.kind, g.pages]), [['画像', [1]]]);
    assert.equal(regions.ordinaryPage(p1), true, 'inline-image page remains ordinaryPage=true');

    const sourceLeading = new Map([[1, new Map([[2, { x0: 85.1, x1: 97.3, advances: [12.2] }]])], [2, new Map([[2, { x0: 85.1, x1: 97.3, advances: [12.2] }]])]]);
    const blocks = core.documentBlocks([p1, p2], new Map(), core.defaultRestoration, sourceLeading, new Map(), new Map());
    const items = core.documentItems(blocks, [p1, p2], true);
    assert.equal(items.some(i => i.kind === 'image'), false, 'must not insert page-image break');
    const joinedText = items.map(i => i.parts.map(p => p.text).join('')).join('\n');
    assert.ok(joinedText.includes('［画像］被上告人は，争点甲について検討の上で本件変更をした。'), `got: ${joinedText}`);

    const pText = core.plainText(items);
    assert.ok(pText.includes('［画像］'), 'plainText emits ［画像］');
    const hOut = core.html(items);
    const mOut = core.markdown(items);
    assert.match(hOut, /<img class="inline-image"[^>]*alt="［画像］"/);
    assert.match(mOut, /<img class="inline-image"[^>]*alt="［画像］"/);

    // Navigation & hitRanges DOM offset after inline-image (DOM textContent treats <img> as 0 length!)
    const navIdx = nav.buildNavigation(items, [p1, p2]);
    const sr = nav.searchNavigation(navIdx, { property: 'statement', text: '争点甲' });
    assert.ok(sr.hits.length === 1, 'anchor after inline-image must be found');
    const span = sr.hits[0].spans[0];
    const itemParts = items[span.item].parts;
    const domText = itemParts.map(p => p.origin === 'inline-image' ? '' : p.text).join('');
    assert.equal(domText.slice(span.start, span.end), '争点甲', 'DOM offset must exclude ［画像］ length');

    // Negative controls:
    // (a) 411 contiguous 510.7x1.9 scan strips (9006-like) merge into large block -> null
    const strips = Array.from({ length: 20 }, (_, i) => ({ x0: 40, x1: 550.7, y0: 200 + i * 1.8, y1: 201.9 + i * 1.8 }));
    assert.equal(pageLines.classifyInlineImages(strips, p1.lines, p1.raw), null, 'merged large scan strips must return null');
    // (b) 1 big image + 1 small image (91082 p10-like) -> null
    assert.equal(pageLines.classifyInlineImages([...bands, { x0: 175, x1: 275, y0: 115, y1: 300 }], p1.lines, p1.raw), null, 'mixed big+small must return null');
    // (c) small image overlapping extracted text > 0.15em -> null
    assert.equal(pageLines.classifyInlineImages([{ x0: 120, x1: 145, y0: 754.5, y1: 766.5 }], p1.lines, p1.raw), null, 'overlapping extracted text must return null');
    // (d) band straddling two body lines -> null
    assert.equal(pageLines.classifyInlineImages([{ x0: 97.3, x1: 121.8, y0: 760, y1: 792 }], p1.lines, p1.raw), null, 'straddling two lines must return null');
  });

  test('R239 3. Vector diagram detection (hasVectorFigure): positive curve/other vs negative controls', () => {
    const ops = { save: 10, restore: 11, transform: 12, constructPath: 91, stroke: 20, fill: 22, eoFill: 23, endPath: 24, paintFormXObjectBegin: 74, paintFormXObjectEnd: 75, setFillRGBColor: 59, setStrokeRGBColor: 58, setLineWidth: 2 };
    const vp = (x, y) => [x, y];
    const size = { width: 595, height: 842 };

    // Positive: curved painted diagram spanning 100x80pt
    const curved = pathsMod.extractPaths({
      fnArray: [ops.setStrokeRGBColor, ops.setLineWidth, ops.constructPath],
      argsArray: [['#000000'], [1], [ops.stroke, [new Float32Array([0, 100, 100, 2, 120, 100, 180, 180, 200, 180])], new Float32Array([100, 100, 200, 180])]]
    }, ops, vp, size);
    assert.equal(curved.hasVectorFigure, true, 'painted curve >= 36x36 must set hasVectorFigure');

    // Negative 1: small curved emblem < 36pt
    const smallCurve = pathsMod.extractPaths({
      fnArray: [ops.constructPath],
      argsArray: [[ops.stroke, [new Float32Array([0, 10, 10, 2, 15, 10, 20, 20, 25, 25])], new Float32Array([10, 10, 25, 25])]]
    }, ops, vp, size);
    assert.equal(smallCurve.hasVectorFigure, false, 'small curve < 36pt must not set hasVectorFigure');

    // Negative 2: normal rectangular frame / underline
    const rect = pathsMod.extractPaths({
      fnArray: [ops.setStrokeRGBColor, ops.setLineWidth, ops.constructPath, ops.constructPath],
      argsArray: [['#000000'], [1],
        [ops.stroke, [new Float32Array([0, 50, 50, 1, 250, 50, 1, 250, 150, 1, 50, 150, 4])], new Float32Array([50, 50, 250, 150])],
        [ops.fill, [new Float32Array([0, 50, 200, 1, 150, 200, 1, 150, 201, 1, 50, 201, 4])], new Float32Array([50, 200, 150, 201])]]
    }, ops, vp, size);
    assert.equal(rect.hasVectorFigure, false, 'rectangles and thin horizontal paths must not set hasVectorFigure');

    // Negative 3: clip-only endPath with curves
    const clipOnly = pathsMod.extractPaths({
      fnArray: [ops.constructPath],
      argsArray: [[ops.endPath, [new Float32Array([0, 0, 0, 2, 100, 0, 200, 100, 300, 300])], new Float32Array([0, 0, 300, 300])]]
    }, ops, vp, size);
    assert.equal(clipOnly.hasVectorFigure, false, 'clip-only endPath must not set hasVectorFigure');
  });

  test('R239 4. Multi-page documentOrigin (96871 pattern) with 89772 left-margin guard', () => {
    // Positive: p1 has 主文 only; p2 has 事実及び理由 + 第１ at 85.1; p4 has 第４ at 85.1; p5 has minX=97.1
    const p1 = buildPage(1, [
      { kind: 'heading', y: 120, items: [{ text: '主　文', x0: 256, width: 72 }] },
      { kind: 'body', y: 160, items: [{ text: '１　控訴を棄却する。', x0: 97.1, width: 120 }] },
    ]);
    const p2 = buildPage(2, [
      { kind: 'heading', y: 100, items: [{ text: '事実及び理由', x0: 232, width: 120 }] },
      { kind: 'body', y: 140, items: [{ text: '第１　事案の概要', x0: 85.1, width: 108 }] },
      { kind: 'body', y: 165, items: [{ text: '　本件は損害賠償請求事件である。', x0: 85.1, width: 200 }] },
    ]);
    const p3 = buildPage(3, [
      { kind: 'body', y: 120, items: [{ text: '第４　当裁判所の判断', x0: 85.1, width: 132 }] },
      { kind: 'body', y: 145, items: [{ text: '(6)　甲記載を改める。', x0: 109.1, width: 140 }] },
    ]);
    const p4 = buildPage(4, [
      { kind: 'body', y: 120, items: [{ text: '(7)　乙記載を削除する。', x0: 109.1, width: 140 }] },
      { kind: 'body', y: 145, items: [{ text: '２　その他', x0: 97.1, width: 60 }] },
    ]);
    const orig = regions.documentOrigin([p1, p2, p3, p4]);
    assert.ok(orig && Math.abs(orig.x - 85.1) < 0.05, 'documentOrigin must detect multi-page 第N x0=85.1');
    const blocks = core.documentBlocks([p1, p2, p3, p4], new Map(), core.defaultRestoration);
    const b7 = blocks.find(b => b.parts.map(p => p.text).join('').includes('(7)'));
    assert.ok(b7 && b7.parts.map(p => p.text).join('').startsWith('　　(7)'), '(7) on page without 第 must keep 2-em indent');

    // Negative guard (89772 pattern): 第１/第２ indented at 97.34 while body rows exist at 85.1
    const g1 = buildPage(1, [
      { kind: 'heading', y: 100, items: [{ text: '主　文', x0: 256, width: 72 }] },
      { kind: 'body', y: 130, items: [{ text: '１　上告を棄却する。', x0: 170.8, width: 120 }] },
      { kind: 'heading', y: 170, items: [{ text: '理　由', x0: 256, width: 72 }] },
      { kind: 'body', y: 200, items: [{ text: '第１　事案の概要', x0: 97.34, width: 108 }] },
      { kind: 'body', y: 225, items: [{ text: 'あいうえお。', x0: 85.1, width: 453 }] },
      { kind: 'body', y: 250, items: [{ text: '第２　当裁判所の判断', x0: 97.34, width: 132 }] },
    ]);
    assert.equal(regions.documentOrigin([g1]), undefined, '89772 guard: indented 第N when body line exists at 85.1 must not set origin=97.34');
  });

  test('R239 5. TOC tocStarts retain document-origin indent regardless of prior entry depth (90053 pattern)', () => {
    const dots = '.'.repeat(30);
    const p1 = buildPage(1, [
      { kind: 'body', y: 100, items: [{ text: '令和１年（ワ）第１号', x0: 85.1, width: 120 }] },
      { kind: 'body', y: 125, items: [{ text: '令和２年１月１日', x0: 85.1, width: 100 }] },
      { kind: 'body', y: 160, items: [{ text: '判　　決', x0: 256, width: 72 }] },
      { kind: 'heading', y: 200, items: [{ text: '主　　文', x0: 256, width: 72 }] },
      { kind: 'body', y: 240, items: [{ text: '１　棄却する。', x0: 97.1, width: 96 }] },
      { kind: 'body', y: 280, items: [{ text: '【目次】', x0: 85.1, width: 48 }] },
      { kind: 'body', y: 310, items: [{ text: `(1)　当事者 ${dots} 16`, x0: 109.58, width: 428.5 }] },
      { kind: 'body', y: 335, items: [{ text: `３　争点 ${dots} 22`, x0: 97.34, width: 440.74 }] },
      { kind: 'body', y: 360, items: [{ text: `【原告の主張】 ${dots} 24`, x0: 109.58, width: 428.5 }] },
      { kind: 'body', y: 385, items: [{ text: `(1)　主位的主張 ${dots} 25`, x0: 121.82, width: 416.26 }] },
      { kind: 'body', y: 410, items: [{ text: `【被告の主張】 ${dots} 26`, x0: 109.58, width: 428.5 }] },
      { kind: 'body', y: 435, items: [{ text: `【原告の主張】 ${dots} 28`, x0: 109.58, width: 428.5 }] },
    ]);
    const blocks = core.documentBlocks([p1], new Map(), core.defaultRestoration);
    const claims = blocks.map(b => b.parts.map(p => p.text).join('')).filter(t => t.includes('の主張】'));
    assert.equal(claims.length, 3);
    for (const t of claims) {
      assert.ok(t.startsWith('　　【'), `expected 2-em indent on TOC line: ${JSON.stringify(t)}`);
    }
  });

  test('R239 6. Disposition aligned indent uses documentPitches when fontSpaceWidths omits leading font (96076 pattern)', () => {
    const lead = (x1) => ({ x0: 85.1, x1, advances: [12.24] });
    const p1 = buildPage(1, [
      { kind: 'body', y: 115, items: [{ text: '令和８年判決', x0: 85.1, width: 72 }] },
      { kind: 'body', y: 141, items: [{ text: '令和５年事件', x0: 85.1, width: 72 }] },
      { kind: 'heading', y: 167, items: [{ text: '主　　文', x0: 232, width: 98 }] },
      { kind: 'body', y: 193, items: [{ text: '被告人は無罪。', x0: 170.9, width: 85.47, fontName: 'missing_font' }] },
      { kind: 'heading', y: 218, items: [{ text: '理　　由', x0: 232, width: 98 }] },
      { kind: 'body', y: 244, items: [{ text: '本件公訴事実の要旨は、', x0: 97.34, width: 441 }] },
      { kind: 'body', y: 270, items: [{ text: '被告人が所定の職務に従事', x0: 85.1, width: 453.3 }] },
      { kind: 'body', y: 296, items: [{ text: 'していたことに対する謝礼', x0: 97.34, width: 441 }] },
      { kind: 'body', y: 322, items: [{ text: 'の趣旨の下で振込送金した', x0: 85.1, width: 453.3 }] },
      { kind: 'body', y: 348, items: [{ text: 'ものと主張されている。', x0: 97.34, width: 441 }] },
      { kind: 'body', y: 374, items: [{ text: 'しかし、', x0: 85.1, width: 48 }] },
    ]);
    const sl = new Map([[1, new Map([[6, lead(97.34)], [8, lead(97.34)], [10, lead(97.34)]])]]);
    const blocks = core.documentBlocks([p1], new Map(), core.defaultRestoration, sl);
    const dBlock = blocks.find(b => b.parts.map(p => p.text).join('').includes('被告人は無罪。'));
    assert.ok(dBlock && dBlock.parts.map(p => p.text).join('') === '　'.repeat(7) + '被告人は無罪。', `got: ${JSON.stringify(dBlock?.parts.map(p => p.text).join(''))}`);
  });

  test('R239 7. Front-matter open-parenthesis wrap between centered title and 主文 (92198 pattern)', () => {
    const p1 = buildPage(1, [
      { kind: 'body', y: 116, items: [{ text: '令和５年判決言渡', x0: 85.1, width: 100 }] },
      { kind: 'body', y: 142, items: [{ text: '平成３０年（ワ）第１６５４号', x0: 85.1, width: 180 }] },
      { kind: 'body', y: 270, items: [{ text: '判　　　決', x0: 256.7, width: 110 }] },
      { kind: 'body', y: 296, items: [
        { text: '当事者の表示', x0: 121.82, width: 73.44 },
        { geometry: true, text: '　　', x0: 195.26, width: 24.75 },
        { text: '別紙１記載のとおり（同別紙中で定義した略称は、以下に', x0: 220.01, width: 318.53 }
      ] },
      { kind: 'body', y: 321, items: [{ text: 'おいても同様に用いる。）', x0: 220.01, width: 140.78 }] },
      { kind: 'heading', y: 347, items: [{ text: '主　　　文', x0: 256.7, width: 110 }] },
      { kind: 'body', y: 372, items: [{ text: '１　棄却する。', x0: 97.34, width: 84 }] },
    ]);
    const blocks = core.documentBlocks([p1], new Map(), core.defaultRestoration);
    const party = blocks.find(b => b.parts.map(p => p.text).join('').includes('当事者の表示'));
    assert.ok(party && party.parts.map(p => p.text).join('') === '　　　当事者の表示　　別紙１記載のとおり（同別紙中で定義した略称は、以下においても同様に用いる。）', `got: ${JSON.stringify(party?.parts.map(p => p.text).join(''))}`);
  });

  test('R239 8. Terminal numbered-disposition hanging wrap joins cleanly (89772 pattern)', () => {
    const p1 = buildPage(1, [
      { kind: 'body', y: 116, items: [{ text: '令和元年（受）第７７７号', x0: 90.02, width: 150 }] },
      { kind: 'body', y: 142, items: [{ text: '令和２年判決', x0: 90.02, width: 84 }] },
      { kind: 'heading', y: 194, items: [{ text: '主　　　文', x0: 232.25, width: 85.44 }] },
      { kind: 'body', y: 220, items: [{ text: '１　上告を棄却する。', x0: 170.78, width: 120 }] },
      { kind: 'body', y: 245, items: [{ text: '２　原判決を破棄し、差し戻', x0: 170.78, width: 306.22 }] },
      { kind: 'body', y: 271, items: [{ text: 'す。', x0: 195.38, width: 24 }] },
      { kind: 'body', y: 296, items: [{ text: '３　その余を棄却する。', x0: 170.78, width: 132 }] },
      { kind: 'body', y: 322, items: [{ text: '４　第１項に関する上告費用は第１審被告の負担とし，', x0: 170.78, width: 306.22 }] },
      { kind: 'body', y: 348, items: [{ text: '前項に関する上告費用は第１審原告らの負担とする。', x0: 195.38, width: 293.95 }] },
      { kind: 'heading', y: 399, items: [{ text: '理　　　由', x0: 232.25, width: 85.44 }] },
      { kind: 'body', y: 425, items: [{ text: '第１　事案の概要', x0: 97.34, width: 96 }] },
      { kind: 'body', y: 450, items: [{ text: '本件は、上告人らによる請求事案である。', x0: 85.1, width: 453.3 }] },
    ]);
    const sl = new Map([[1, new Map([
      [4, { x0: 85.1, x1: 170.78, advances: Array(7).fill(12.24) }],
      [5, { x0: 85.1, x1: 170.78, advances: Array(7).fill(12.24) }],
      [7, { x0: 85.1, x1: 170.78, advances: Array(7).fill(12.24) }],
      [8, { x0: 85.1, x1: 170.78, advances: Array(7).fill(12.24) }],
    ])]]);
    const blocks = core.documentBlocks([p1], new Map(), core.defaultRestoration, sl);
    const item4 = blocks.find(b => b.parts.map(p => p.text).join('').includes('４　第１項に関する'));
    assert.ok(item4 && item4.parts.map(p => p.text).join('').endsWith('前項に関する上告費用は第１審原告らの負担とする。'), `item4 not joined: ${JSON.stringify(blocks.map(b => b.parts.map(p => p.text).join('')))}`);
  });

  test('R239 9. Hanging 2-line sentence ending before deeper quote/paragraph joins (82218 pattern) with negative control', () => {
    const lead = (x1) => ({ x0: 85.12, x1, advances: [12] });
    const p1 = buildPage(1, [
      { kind: 'body', y: 116, items: [{ text: '平成２３年言渡', x0: 85.12, width: 84 }] },
      { kind: 'body', y: 142, items: [{ text: '平成２２年（ワ）第９９２号', x0: 85.12, width: 156 }] },
      { kind: 'body', y: 168, items: [{ text: '判　　決', x0: 211, width: 60 }] },
      { kind: 'heading', y: 194, items: [{ text: '主　　文', x0: 211, width: 60 }] },
      { kind: 'body', y: 220, items: [{ text: '１　棄却する。', x0: 97.72, width: 84 }] },
      { kind: 'heading', y: 246, items: [{ text: '理　　由', x0: 211, width: 60 }] },
      // Establish right margin at 550.8
      { kind: 'body', y: 272, items: [{ text: '第１　事案の概要及び前提事実の要旨', x0: 85.12, width: 465.68 }] },
      // Same-page (a) followed by deeper quote 「… (line 8, 9, 10)
      { kind: 'body', y: 529, items: [{ text: '(a)　被告は，昭和５２年７月２０日，組合との間で，労働協約（乙', x0: 160.6, width: 390.2 }] },
      { kind: 'body', y: 555, items: [{ text: '７）を締結し，この労働協約では次のとおりの規定がある。', x0: 173.2, width: 339.6 }] },
      { kind: 'body', y: 581, items: [{ text: '「１　時間内のカットは対象外とする」', x0: 179.56, width: 226 }] },
      // Unclosed non-sentence hanging line followed by unrelated same-depth line (negative control)
      { kind: 'body', y: 630, items: [{ text: '(x)　途中のままで終わらず', x0: 160.6, width: 390.2 }] },
      { kind: 'body', y: 656, items: [{ text: 'ここで句点なく次へ続く', x0: 173.2, width: 200 }] },
      { kind: 'body', y: 682, items: [{ text: '独立した次行の記載', x0: 185.8, width: 140 }] },
      // Page-bottom (b) followed by next page deeper quote 「…
      { kind: 'body', y: 735, items: [{ text: '(b)　昭和５４年４月４日開催の労使協議会に関する報告書（乙１', x0: 160.6, width: 390.1 }] },
      { kind: 'body', y: 761, items: [{ text: '７）には，次の記載がある。', x0: 173.2, width: 163.2 }] },
    ]);
    const p2 = buildPage(2, [
      { kind: 'body', y: 116, items: [{ text: '「議案３　時間内カットの件」', x0: 185.8, width: 163.2 }] },
      // Establish documentPitches 12.6pt from body wraps
      { kind: 'body', y: 650, items: [{ text: '１　理由中の検討事項について以下詳述する', x0: 122.92, width: 427.8 }] },
      { kind: 'body', y: 676, items: [{ text: 'べきであると考えられるところ、次の事実', x0: 135.52, width: 415.2 }] },
      { kind: 'body', y: 702, items: [{ text: 'が認められる。', x0: 135.52, width: 96 }] },
      { kind: 'body', y: 728, items: [{ text: '(ｱ)　労働基準法上の労働時間とは，労働者が使用者の明示又は黙示の指', x0: 135.4, width: 415.3 }] },
    ]);
    const p3 = buildPage(3, [
      { kind: 'body', y: 116, items: [{ text: '揮命令ないし指揮監督の下に置かれている時間をいうというべきである。', x0: 148.0, width: 415.2 }] },
      { kind: 'body', y: 142, items: [{ text: '原告らが待機している時間は所定時間を超える時間である。', x0: 160.6, width: 390 }] },
    ]);
    const sl = new Map([
      [1, new Map([[10, lead(179.56)]])],
      [2, new Map([[1, lead(185.8)], [2, lead(122.92)]])],
      [3, new Map([[2, lead(160.6)]])],
    ]);
    const blocks = core.documentBlocks([p1, p2, p3], new Map(), core.defaultRestoration, sl);
    const texts = blocks.map(b => b.parts.map(p => p.text).join(''));
    assert.ok(texts.some(t => t.includes('(a)　被告は，昭和５２年７月２０日，組合との間で，労働協約（乙７）を締結し')), '(a) must join');
    assert.ok(texts.some(t => t.includes('(b)　昭和５４年４月４日開催の労使協議会に関する報告書（乙１７）には，次の記載がある。')), '(b) across page bottom->top quote must join');
    assert.ok(texts.some(t => t.includes('(ｱ)　労働基準法上の労働時間とは，労働者が使用者の明示又は黙示の指揮命令ないし指揮監督の下に置かれている時間をいうというべきである。')), '(ｱ) across page before deeper paragraph must join');
    assert.equal(texts.some(t => t.includes('(x)　途中のままで終わらずここで句点なく次へ続く')), false, 'negative control without sentence end must NOT join');
  });

  test('R239 10. Blank-line separated indented-block peerPlacement (82218 p7/p15 pattern) with negative control', () => {
    const lead = (x1) => ({ x0: 85.12, x1, advances: [12.6] });
    const p1 = buildPage(1, [
      { kind: 'body', y: 116, items: [{ text: '平成２３年言渡', x0: 85.12, width: 84 }] },
      { kind: 'body', y: 142, items: [{ text: '平成２２年事件', x0: 85.12, width: 84 }] },
      { kind: 'body', y: 168, items: [{ text: '判　　決', x0: 211, width: 60 }] },
      { kind: 'heading', y: 194, items: [{ text: '主　　文', x0: 211, width: 60 }] },
      { kind: 'body', y: 220, items: [{ text: '１　棄却する。', x0: 97.72, width: 84 }] },
      { kind: 'heading', y: 246, items: [{ text: '理　　由', x0: 211, width: 60 }] },
      { kind: 'body', y: 272, items: [{ text: '第１　事案の概要', x0: 85.12, width: 465.68 }] },
      { kind: 'body', y: 310, items: [{ text: '(c)　労働協約（乙８）には次の規定がある。', x0: 160.6, width: 250 }] },
      { kind: 'body', y: 336, items: [{ text: '「１　カット条項確認の件', x0: 192.16, width: 150 }] },
      { kind: 'body', y: 362, items: [{ text: '１　拘束　２３Ｈ　３２，０００', x0: 217.36, width: 188 }] },
      { kind: 'body', y: 388, items: [{ text: '〃　１８Ｈ　２５，０００', x0: 242.56, width: 160 }] }, // line 11, prior to line 12; sl anchored at 217.36!
      { kind: 'body', y: 440, items: [{ text: '上記拘束時間内に水揚達したる時はカットの対象外とする。', x0: 217.36, width: 346 }] }, // gap 52pt > 2.8*12=33.6
      { kind: 'body', y: 466, items: [{ text: '但し　正常な労務を提供していないと思われる者は', x0: 217.36, width: 333 }] },
      { kind: 'body', y: 492, items: [{ text: 'この限りにあらず」', x0: 217.36, width: 120 }] },
      // Negative control: isolated deeply-indented orphan after blank gap, no peer at 300
      { kind: 'body', y: 560, items: [{ text: 'まったく別の箇所', x0: 85.12, width: 100 }] },
      { kind: 'body', y: 610, items: [{ text: '孤立した右寄せ行', x0: 325.12, width: 100 }] },
    ]);
    const sl = new Map([[1, new Map([
      [9, lead(192.16)],
      [10, lead(217.36)],
      [11, { x0: 217.36, x1: 242.56, advances: [12.6, 12.6] }],
    ])]]);
    const blocks = core.documentBlocks([p1], new Map(), core.defaultRestoration, sl);
    const bTarget = blocks.find(b => b.parts.map(p => p.text).join('').includes('上記拘束時間内に水揚達したる時'));
    assert.ok(bTarget, 'target block must exist');
    assert.ok(bTarget.parts.map(p => p.text).join('').startsWith('　'.repeat(11)), `expected 11 fullwidth spaces (or 10.5) on indented quote body line: ${JSON.stringify(bTarget.parts.map(p => p.text).join(''))}`);

    const bOrphan = blocks.find(b => b.parts.map(p => p.text).join('').includes('孤立した右寄せ行'));
    assert.equal(bOrphan?.parts.map(p => p.text).join(''), '孤立した右寄せ行', 'orphan line without peer must NOT invent indent');
  });
});

describe('Cropped block images, dark-mode blending, and WCAG markup', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const { existsSync, readFileSync } = _m3;
  const { resolve } = _m10;
  const core = _m2;
  const serialize = _m11;
  const presentation = _m12;
  const messages = _m7;
  const ROOT = resolve(import.meta.dirname, '../../..');
  const read = (rel) => readFileSync(resolve(ROOT, rel), 'utf8');

  function line(text, x0, y, x1 = x0 + text.length * 12, height = 12, font = 'f') {
    return {
      x0,
      x1,
      y,
      height,
      kind: 'body',
      bands: [],
      parts: [{ text, underline: false, page: 1, line: 1, origin: 'extracted', item: 0, start: 0, end: text.length }],
    };
  }

  function makeSolidRgba(width, height, r, g, b, a = 255) {
    const out = new Uint8ClampedArray(width * height * 4);
    for (let i = 0; i < width * height; i++) {
      out[i * 4] = r;
      out[i * 4 + 1] = g;
      out[i * 4 + 2] = b;
      out[i * 4 + 3] = a;
    }
    return out;
  }

  function paintRect(rgba, width, rx, ry, rw, rh, r, g, b, a = 255) {
    for (let y = ry; y < ry + rh; y++) {
      for (let x = rx; x < rx + rw; x++) {
        const idx = (y * width + x) * 4;
        rgba[idx] = r;
        rgba[idx + 1] = g;
        rgba[idx + 2] = b;
        rgba[idx + 3] = a;
      }
    }
  }

  test('T1: MIT license files, LICENSES.md, and PDF原本 string cleanup', () => {
    const rootLicensePath = resolve(ROOT, 'LICENSE');
    const extLicensePath = resolve(ROOT, 'extension/LICENSE');
    assert.ok(existsSync(rootLicensePath), 'root LICENSE must exist');
    assert.ok(existsSync(extLicensePath), 'extension/LICENSE must exist');
    const rootLicense = readFileSync(rootLicensePath, 'utf8');
    const extLicense = readFileSync(extLicensePath, 'utf8');
    assert.equal(extLicense, rootLicense);
    assert.match(rootLicense, /MIT License/);
    assert.match(rootLicense, /Copyright \(c\) 2026 piccoripico/);

    const licensesMd = read('README.md');
    assert.match(licensesMd, /MIT/);
    assert.match(licensesMd, /piccoripico/);
    assert.match(licensesMd, /WCAG 2\.2/);

    const supportTs = read('src/support/support.ts');
    assert.doesNotMatch(supportTs, /PDF原本/);
    assert.match(supportTs, /判例索引とPDFのIDが一致しません/);
  });

  test('T2: Dark-mode monochrome inline-image blending detection and CSS', () => {
    assert.equal(typeof core.isMonochromeWhiteBg, 'function');

    // Monochrome black/gray symbol on opaque white background -> true
    const monoRgba = makeSolidRgba(16, 16, 255, 255, 255, 255);
    paintRect(monoRgba, 16, 4, 4, 8, 8, 12, 12, 12, 255);
    paintRect(monoRgba, 16, 6, 6, 4, 4, 110, 110, 110, 255);
    assert.equal(core.isMonochromeWhiteBg(monoRgba, 16, 16), true);

    // Colored red stamp on white background -> false
    const colorRgba = makeSolidRgba(16, 16, 255, 255, 255, 255);
    paintRect(colorRgba, 16, 4, 4, 8, 8, 210, 25, 25, 255);
    assert.equal(core.isMonochromeWhiteBg(colorRgba, 16, 16), false);

    // Dark background -> false
    const darkBgRgba = makeSolidRgba(16, 16, 20, 20, 20, 255);
    paintRect(darkBgRgba, 16, 4, 4, 8, 8, 240, 240, 240, 255);
    assert.equal(core.isMonochromeWhiteBg(darkBgRgba, 16, 16), false);

    // Transparent background -> false
    const transparentBgRgba = makeSolidRgba(16, 16, 0, 0, 0, 0);
    paintRect(transparentBgRgba, 16, 4, 4, 8, 8, 15, 15, 15, 255);
    assert.equal(core.isMonochromeWhiteBg(transparentBgRgba, 16, 16), false);

    const viewerCss = read('extension/viewer.css');
    assert.match(viewerCss, /\.inline-image\.mono/);
    assert.match(viewerCss, /invert\(1\)/);
    assert.match(viewerCss, /mix-blend-mode:\s*screen/);

    const presCss = typeof presentation.presentationCss === 'function'
      ? presentation.presentationCss()
      : read('src/export/presentation.ts');
    assert.match(presCss, /\.inline-image\.mono/);
    assert.match(presCss, /mix-blend-mode:\s*screen/);
  });

  test('T3: Cropped block images (Patterns B/C), fallback (D/E), Option A direct images', () => {
    assert.equal(typeof core.mergeVerticalImageBands, 'function');
    assert.equal(typeof core.classifyBlockImages, 'function');
    assert.equal(typeof core.documentItems, 'function');

    // Overlapping vertical bands merge horizontally and vertically
    const merged = core.mergeVerticalImageBands([
      { x0: 100, y0: 100, x1: 280, y1: 180 },
      { x0: 160, y0: 170, x1: 420, y1: 250 },
      { x0: 120, y0: 400, x1: 300, y1: 460 },
    ]);
    assert.equal(merged.length, 2);
    assert.deepEqual(
      { x0: merged[0].x0, y0: merged[0].y0, x1: merged[0].x1, y1: merged[0].y1 },
      { x0: 100, y0: 100, x1: 420, y1: 250 },
    );

    // Pattern D scan (no bodyLines) or unresolved bands -> null (full-page fallback)
    assert.equal(core.classifyBlockImages([{ x0: 0, y0: 0, x1: 500, y1: 700 }], [], 595, 842), null);
    assert.equal(core.classifyBlockImages(null, [line('本文', 85, 100)], 595, 842), null);

    // Band overlapping >= 4 body lines -> null (full-page fallback)
    const manyLines = [
      line('行1', 85, 110),
      line('行2', 85, 130),
      line('行3', 85, 150),
      line('行4', 85, 170),
    ];
    assert.equal(core.classifyBlockImages([{ x0: 80, y0: 100, x1: 500, y1: 200 }], manyLines, 595, 842), null);

    // Pattern B / C (0..2 overlapping caption lines) -> cropped block image with afterLine
    const bodyLines = [
      line('第１　商標の構成', 85, 100),
      line('図１', 200, 260),
      line('第２　判断', 85, 340),
    ];
    const classified = core.classifyBlockImages(
      [{ x0: 140, y0: 160, x1: 400, y1: 280 }],
      bodyLines,
      595,
      842,
    );
    assert.ok(Array.isArray(classified) && classified.length === 1);
    assert.ok(Number.isInteger(classified[0].afterLine));

    // documentItems interleaves page.blockImages when present (no page.image)
    const pageWithCropped = core.makePage(1, 595, 842, [
      { text: '前の行。', x: 85, y: 100, width: 48, height: 12, dir: 'ltr', hasEOL: true, transform: [12, 0, 0, 12, 85, 100] },
      { text: '後の行。', x: 85, y: 300, width: 48, height: 12, dir: 'ltr', hasEOL: true, transform: [12, 0, 0, 12, 85, 300] },
    ], { data: new Uint8ClampedArray(12 * 12 * 4).fill(255), width: 12, height: 12, scale: 3 }, []);
    pageWithCropped.blockImages = [
      { afterLine: 1, dataUrl: 'data:image/png;base64,', width: 200, height: 100 },
    ];
    pageWithCropped.issues.push('切り抜き画像を含むページ: 切り抜き画像として表示、文字抽出は対象外');
    const items = core.documentItems([
      { kind: 'paragraph', parts: [{ text: '前の行。', underline: false, origin: 'extracted', page: 1, line: 1, item: 0, start: 0, end: 4 }] },
      { kind: 'paragraph', parts: [{ text: '後の行。', underline: false, origin: 'extracted', page: 1, line: 2, item: 1, start: 0, end: 4 }] },
    ], [pageWithCropped]);
    assert.equal(items.filter((x) => x.kind === 'image').length, 1);
    assert.equal(items.find((x) => x.kind === 'image').cropped, true);

    // Option A direct image display (no page-image-disclosure) & cropped-image issue category
    const viewerCss = read('extension/viewer.css');
    const viewerTs = read('src/viewer.ts');
    const serializeTs = read('src/export/serialize.ts');
    assert.doesNotMatch(viewerCss, /page-image-disclosure/);
    assert.doesNotMatch(viewerTs, /page-image-disclosure/);
    assert.match(serializeTs, /cropped-image/);
    assert.match(core.html(items), /<figure class="cropped-image"[^>]*><img [^>]*alt="［画像］"/);
    assert.doesNotMatch(core.html(items), /<figcaption/);
    assert.match(core.plainText(items), /前の行。\n\n［画像］\n\n後の行。/);
    const groups = messages.warningGroups([pageWithCropped], items, new Set());
    assert.equal(groups.some((g) => g.kind === '画像' && g.pages.includes(1)), true);

    // 91082 p10: blockImages without page.image should still keep terminalRegionHanging merged
    const raw91082 = (text, x, y, width = text.length * 12) => ({
      text, x, y, width, height: 12, dir: 'ltr', hasEOL: true, transform: [12, 0, 0, 12, x, y],
    });
    const raster91082 = { data: new Uint8ClampedArray(12 * 12 * 4).fill(255), width: 12, height: 12, scale: 3 };
    const p91082 = core.makePage(10, 595, 842, [
      raw91082('図３　図４', 85, 80, 60),
      raw91082('１　当事者の主張について検討するに、原告は別紙目録記載の各製品を製造し、', 85, 340, 425),
      raw91082('販売しているところ、本件特許発明の構成要件Ａ及びＢの充足性が問題となる。', 97, 360, 400),
      raw91082('２　上記認定事実によれば、被告製品は構成要件Ａを充足するものと認められ、', 85, 388, 425),
      raw91082('構成要件Ｂについても均等論の成否が主要な争点となっているところである。', 97, 408, 400),
      raw91082('３　争点', 85, 440, 48),
      raw91082('(1)　被告製品が本件各特許', 97, 464, 413),
      raw91082('発明の技術的範囲に属するか等（争点１）', 109, 484, 240),
      raw91082('10', 291, 790, 14),
    ], raster91082, []);
    p91082.image = undefined;
    p91082.lines.at(-1).kind = 'footer';
    p91082.blockImages = pageWithCropped.blockImages.slice(0, 1).map((b) => ({ ...b, afterLine: 0 }));
    const blocks91082 = core.documentBlocks([p91082]);
    const text91082 = blocks91082.map((b) => b.parts.map((p) => p.text).join('')).join('\n');
    assert.match(text91082, /本件各特許発明の技術的範囲に属するか等（争点１）/);
  });

  test('T4: Body tables omit visual <caption> and keep accessible aria-label', () => {
    const serializeTs = read('src/export/serialize.ts');
    const viewerTs = read('src/viewer.ts');
    const presTs = read('src/export/presentation.ts');
    assert.doesNotMatch(serializeTs, /<caption/);
    assert.match(serializeTs, /<table\b[^>]*aria-label=/);
    assert.doesNotMatch(viewerTs, /<caption/);
    assert.match(viewerTs, /aria-label/);
    assert.doesNotMatch(presTs, /\.physical-table-scroll\s+caption/);
  });

  test('T5: spaceText Option 1 (>= 0.25em half-em quantization) and 205662 centered 記 / standalone 第N origin', () => {
    assert.equal(core.spaceText(2.99, 12), null);
    assert.equal(core.spaceText(3.0, 12), ' ');
    assert.equal(core.spaceText(4.5, 12), ' ');
    assert.equal(core.spaceText(6.0, 12), ' ');
    assert.equal(core.spaceText(9.0, 12), '　');
    assert.equal(core.spaceText(12.0, 12), '　');
    assert.equal(core.spaceText(21.0, 12), '　　');

    // 205662 layout: standalone 第１/第２ establish origin=85.1, page 2 has centered 記 and ⑴-⑶ at 106.1
    const rawRow = (text, x, y, width = text.length * 12) => ({
      text, x, y, width, height: 12, dir: 'ltr', hasEOL: true, transform: [12, 0, 0, 12, x, y],
    });
    const raster = { data: new Uint8ClampedArray(12 * 12 * 4).fill(255), width: 12, height: 12, scale: 3 };
    const p1 = core.makePage(1, 595, 842, [
      rawRow('主文', 280, 100),
      rawRow('第１　請求', 85.1, 140),
    ], raster, []);
    const p2 = core.makePage(2, 595, 842, [
      rawRow('第２　事案の概要', 85.1, 100),
      rawRow('記', 322.37, 200, 12),
      rawRow('⑴　当事者の関係について述べる。', 106.1, 240, 370),
      rawRow('⑵　本件の経緯について述べる。', 106.1, 280, 370),
      rawRow('⑶　結論を述べる。', 106.1, 320, 190),
    ], raster, []);
    const p3 = core.makePage(3, 595, 842, [
      rawRow('ところが、次の事実が認められる。', 118.1, 100, 370),
      rawRow('これが問題となった。', 106.1, 120, 190),
    ], raster, []);
    const blocks = core.documentBlocks([p1, p2, p3]);
    const textOf = (b) => b.parts.map((p) => p.text).join('');
    const ki = blocks.find((b) => textOf(b).trim() === '記');
    assert.ok(ki, '記 block should exist');
    assert.equal(ki.centered, true);
    const sub1 = blocks.find((b) => textOf(b).includes('⑴'));
    assert.ok(sub1 && textOf(sub1).startsWith('　　⑴'), `expected 2em indent on ⑴, got ${JSON.stringify(sub1 && textOf(sub1))}`);
    assert.equal(p2.issues.filter((x) => x.includes('字下げ')).length, 0);
    assert.equal(p3.issues.filter((x) => x.includes('字下げ')).length, 0);
  });

  test('T6: 87281 / 92002 disposition indent and hanging outdent split (殺害し / その際、), without 92653 p26 regression', () => {
    const rawRow = (text, x, y, width = text.length * 12) => ({
      text, x, y, width, height: 12, dir: 'ltr', hasEOL: true, transform: [12, 0, 0, 12, x, y],
    });
    const raster = { data: new Uint8ClampedArray(12 * 12 * 4).fill(255), width: 12, height: 12, scale: 3 };
    const p1 = core.makePage(1, 595, 842, [
      rawRow('主文', 280, 80, 24),
      rawRow('被告人を死刑に処する。', 217, 120, 150),
      rawRow('理由', 280, 160, 24),
      rawRow('第１　Ａに対し、殺意をもって、同人の頸部等を刃物で突き刺し、よって、その頃、同所', 85, 180, 425),
      rawRow('において、同人を左頸動脈切断による失血により死亡させて殺害し、その際、同人所有', 109, 204, 401),
      rawRow('の現金等を強取した。', 109, 228, 130),
      rawRow('第２　Ｂに対し、殺意をもって、同人の頸部等を手に持った刃物で突き刺し、よって、その', 85, 252, 425),
      rawRow('頃、同所において、同人を左頸静脈切損による出血性ショックにより死亡させて殺害し', 109, 276, 401),
      rawRow('その際、Ａ所有の現金を強取した。', 97, 300, 250),
    ], raster, []);
    const blocks = core.documentBlocks([p1]);
    const joinedText = blocks.map((b) => b.parts.map((p) => p.text).join('')).join('\n');
    assert.match(joinedText, /　+被告人を死刑に処する。/);
    assert.match(joinedText, /よって、その頃、同所において/);
    assert.match(joinedText, /死亡させて殺害し\n\n?　その際、Ａ所有/);
    assert.doesNotMatch(joinedText, /殺害しその際、/);

    // 92653 p26: no same-page peer numbered item has 2+ hanging lines, so 員個人の stays merged with 公務
    const p92653 = core.makePage(26, 595, 842, [
      rawRow('　原告らは、本件処分について国賠法上の違法性が認められる旨主張し、その根拠とし', 97, 100, 432),
      rawRow('て以下のとおり複数の見解を主張しているところ、当裁判所はそれらの主張について個', 97, 120, 432),
      rawRow('別に検討を加えることとする。', 97, 140, 200),
      rawRow('１　制限的肯定説は、公務員の職務行為の違法性の存否を基準とするもの（主位的主張）', 97, 168, 432),
      rawRow('国賠法は、被害者救済の見地から国等に損害賠償責任を負担させる一方で、公務', 121, 188, 408),
      rawRow('員個人の責任を否定し、もって公務の萎縮を防止しようとする趣旨である。', 109, 208, 380),
    ], raster, []);
    const blocks92653 = core.documentBlocks([p92653]);
    const text92653 = blocks92653.map((b) => b.parts.map((p) => p.text).join('')).join('\n');
    assert.match(text92653, /公務員個人の責任を否定し/);
    assert.doesNotMatch(text92653, /公務\n/);
  });

  test('T7: 93500 / 94300 endsSentence, image-page marginNumbers, and stretched ASCII spaces', () => {
    assert.equal(core.endsSentence('商標登録を受けた。（甲１、２）'), true);
    assert.equal(core.endsSentence('確定した。）」'), true);

    // Established layout from page 1 excludes monotonic 5, 10 on hasImages page 2 even with irregular Y
    const rawItem = (text, x, y, width, height = 12, fontName = 'body') => ({
      text, x, y, width, height, dir: 'ltr', hasEOL: true, transform: [height, 0, 0, height, x, y], fontName,
    });
    const layouts = [];
    core.marginNumbers([
      rawItem('行1', 85, 60, 200), rawItem('5', 45, 100, 7, 9, 'num'),
      rawItem('行6', 85, 140, 200), rawItem('10', 42, 180, 10, 9, 'num'),
      rawItem('行11', 85, 220, 200), rawItem('15', 42, 260, 10, 9, 'num'),
      rawItem('行16', 85, 300, 200), rawItem('行17', 85, 316, 200),
    ], 595, 842, layouts, false);
    const rawPage2 = [
      rawItem('原告商標', 85, 100, 200),
      rawItem('5', 45, 110, 7, 9, 'num'),
      rawItem('登録番号', 85, 160, 200),
      rawItem('10', 42, 420, 10, 9, 'num'),
      rawItem('指定商品', 85, 430, 200),
    ];
    const excluded = core.marginNumbers(rawPage2, 595, 842, layouts, true);
    assert.deepEqual(excluded, [1, 3]);

    // 93500 p2 L6-19: nested labels & values after short sentence-ending wrap retain leading indents
    const raster93500 = { data: new Uint8ClampedArray(12 * 12 * 4).fill(255), width: 12, height: 12, scale: 3 };
    const p93500_1 = core.makePage(1, 595, 842, [
      rawItem('主文', 285, 60, 24),
      rawItem('１　原告の請求を棄却する。', 96, 84, 168),
      rawItem('理由', 285, 112, 24),
      rawItem('第１　事案の概要', 96, 136, 96),
      rawItem('　', 96, 156, 12),
      rawItem('原告は、特許庁がした無効審決の取消しを求めて本件訴えを提起したものである。', 108, 156, 396),
      rawItem('　', 96, 176, 12),
      rawItem('本件における主たる争点は、商標法４条１項各号該当性の有無である。', 108, 176, 360),
      rawItem('１　当事者の主張の要旨は、以下のとおりである。', 96, 200, 240),
    ], raster93500, []);
    const p93500_2 = core.makePage(2, 595, 842, [
      rawItem('第２　前提事実（当事者間に争いがない事実及び後掲証拠により認められる事実）', 96, 100, 408),
      rawItem('１　当事者等及び本件商標登録', 96, 124, 180),
      rawItem('⑴　被告は、次の商標（以下「本件商標」という。）について、令和４年８月１', 120, 148, 384),
      rawItem('９日に商標登録を受けた（登録番号第６６０３０４８号）。（甲１、２）', 132, 168, 340),
      rawItem('商標の構成', 144, 192, 60),
      rawItem('Ａｉｒ　ｌｉｑｕｉｄ（標準文字）', 160, 212, 192),
      rawItem('商品及び役務の区分', 144, 232, 108),
      rawItem('第３４類', 156, 252, 48),
      rawItem('指定商品', 144, 272, 48),
      rawItem('喫煙用薬草、喫煙用ライター、喫煙用具、喫煙パイプ用吸収紙、電子たばこ', 156, 292, 348),
      rawItem('、水パイプ、シガリロ', 156, 312, 120),
      rawItem('登録出願日　　令和４年２月３日', 144, 336, 180),
      rawItem('登録査定日　　令和４年８月１５日', 144, 356, 192),
      rawItem('設定登録日　　令和４年８月１９日', 144, 376, 192),
    ], raster93500, []);
    const blocks93500 = core.documentBlocks([p93500_1, p93500_2], new Map([['body', 1000]]));
    const text93500 = blocks93500.map((b) => b.parts.map((p) => p.text).join('')).join('\n');
    assert.match(text93500, /^　{3,}商標の構成/m);
    assert.match(text93500, /^　{4,} ?Ａｉｒ　ｌｉｑｕｉｄ/m);
    assert.match(text93500, /^　{3,}商品及び役務の区分/m);
    assert.match(text93500, /^　{4,}第３４類/m);
    assert.match(text93500, /^　{3,}指定商品/m);
    assert.match(text93500, /^　{4,}喫煙用薬草/m);
    assert.match(text93500, /^　{3,}登録出願日/m);
    assert.match(text93500, /^　{3,}登録査定日/m);
    assert.match(text93500, /^　{3,}設定登録日/m);
  });

  test('T8: 95300 same-page omissionNotice separation right after judge signature', () => {
    const rawRow = (text, x, y, width = text.length * 12) => ({
      text, x, y, width, height: 12, dir: 'ltr', hasEOL: true, transform: [12, 0, 0, 12, x, y],
    });
    const raster = { data: new Uint8ClampedArray(12 * 12 * 4).fill(255), width: 12, height: 12, scale: 3 };
    const p = core.makePage(31, 595, 842, [
      rawRow('裁判官　　吉田光寿', 240, 200, 180),
      rawRow('（別紙１、別紙２の１～４、別紙３～６省略）', 85, 224, 295),
    ], raster, []);
    const blocks = core.documentBlocks([p]);
    const textOf = (b) => b.parts.map((x) => x.text).join('');
    assert.equal(blocks.filter((b) => textOf(b).includes('（別紙')).length, 1);
    assert.ok(!blocks.some((b) => textOf(b).includes('吉田光寿（別紙')));
  });

  test('T9: WCAG 2.2 AA markup, landmarks, single-pointer controls, 24px targets, tooltip & focus CSS', () => {
    const html = read('extension/viewer.html');
    const css = read('extension/viewer.css');
    const viewerTs = read('src/viewer.ts');

    assert.match(html, /<aside[^>]*aria-label=/);
    assert.match(html, /class="dropdown export-menu"[^>]*role="region"|role="region"[^>]*class="dropdown export-menu"/);
    assert.match(html, /<section[^>]*class="notification-stack"[^>]*aria-label=/);
    assert.match(html, /id="nickname-status"[^>]*role="status"|role="status"[^>]*id="nickname-status"/);
    assert.match(html, /id="panel-width-narrow"/);
    assert.match(html, /id="panel-width-wide"/);
    assert.match(html, /id="panel-width-label"/);
    assert.match(html, /<h2[^>]*class="visually-hidden"/);

    assert.match(css, /\.reference:hover[^}]*color:\s*var\(--fg\)/);
    assert.match(css, /scroll-padding-bottom:\s*72px/);
    assert.match(css, /data-dismissed/);
    assert.match(css, /min-width:\s*2[48]px/);

    assert.match(viewerTs, /panel-width-narrow/);
    assert.match(viewerTs, /panel-width-wide/);
    assert.match(viewerTs, /aria-hidden/);
    assert.match(viewerTs, /role.*img|setAttribute\(\s*['"]role['"]\s*,\s*['"]img['"]/);
  });
});
