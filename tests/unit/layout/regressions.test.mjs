import { describe } from 'node:test';
import * as _m0 from 'node:test';
import * as _m1 from 'node:assert/strict';
import * as _m2 from 'node:fs';
import * as _m3 from 'node:path';
import * as _m4 from '../../../extension/js/layout/core.js';
import * as _m5 from '../../../extension/js/pdf/core-types.js';
import * as _m6 from 'node:vm';
import * as _m7 from '../../../extension/js/layout/layout-regions.js';
import * as _m8 from '../../../extension/js/layout/layout-wraps.js';

describe('Multi-line signatures, subheadings, and appendix origins', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const { readFileSync } = _m2;
  const { resolve } = _m3;
  const core = _m4;
  const { namingStart } = _m5;
  const ROOT = resolve(import.meta.dirname, '../../..');
  const read = (rel) => readFileSync(resolve(ROOT, rel), 'utf8');
  const W = '\u3000';
  const raster = { data: new Uint8ClampedArray(12 * 12 * 4).fill(255), width: 12, height: 12, scale: 3 };

  function line(text, x0, y, x1 = x0 + Array.from(text).length * 12, height = 12, kind = 'body', page = 1, lineNum = 1) {
    return {
      x0,
      x1,
      y,
      height,
      kind,
      bands: [],
      parts: [{ text, underline: false, page, line: lineNum, origin: 'extracted', item: lineNum - 1, start: 0, end: text.length }],
    };
  }

  function makeSimplePage(number, lines, extra = {}) {
    const mapped = lines.map((l, i) => ({
      ...l,
      parts: l.parts.map((p, pi) => ({ ...p, page: number, line: i + 1, ...(p.origin === 'extracted' ? { item: p.item ?? i } : {}), ...(pi === 0 ? {} : {}) })),
    }));
    return {
      number,
      width: 595.32,
      height: 841.92,
      raw: mapped.flatMap((l) => l.parts.filter((p) => p.origin === 'extracted').map((p) => ({
        text: p.text, x: l.x0, y: l.y, width: l.x1 - l.x0, height: l.height, dir: 'ltr', hasEOL: true, transform: [l.height, 0, 0, l.height, l.x0, l.y],
      }))),
      paths: [],
      issues: [],
      lines: mapped,
      ...extra,
    };
  }

  const textOf = (b) => b.parts.map((p) => p.text).join('');

  test('T1: 94300 multi-line judge signature & multi-judge/comma attestation in namingStart and p15->p16 join', () => {
    const p15 = makeSimplePage(15, [
      line('第４　結論', 85.1, 705, 150),
      line('　以上のとおり、一審原告の請求は全部理由があるから認容すべきところ、こ', 106.8, 730, 538.4),
      line('れと同旨の原判決は相当であって、本件控訴は理由がないから棄却すべきであ', 106.8, 756.5, 538.6),
      line('- 15 -', 293.8, 789, 329.8, 12, 'footer'),
    ]);
    const sigLines = [
      line('る。', 106.8, 116.4, 131.1),
      line('よって、主文のとおり判決する。', 121.7, 142.0, 305.3),
      line('大阪高等裁判所第８民事部', 146.4, 167.7, 293.3),
      line('裁判長裁判官', 191.7, 270.0, 264.9),
      line('森　　　　崎　　　　英　　　　二', 314.2, 321.3, 510.2),
      line('裁判官奥野寿則及び同山口敦士は、転補につき、署名押印することができない。', 97.3, 372.4, 538.4),
      line('裁判長裁判官', 191.7, 474.9, 264.9),
      line('森　　　　崎　　　　英　　　　二', 314.2, 526.0, 510.2),
    ];
    assert.equal(namingStart(sigLines), 2);

    // No court heading -> still -1 (preserves restoration-039 role/name check)
    assert.equal(namingStart([
      line('本文はここで終わる。', 60, 200, 220),
      line('裁判長裁判官', 80, 240, 140),
      line('甲　乙', 90, 280, 130),
    ]), -1);

    const p16 = makeSimplePage(16, [
      ...sigLines,
      line('- 16 -', 293.8, 789, 329.8, 12, 'footer'),
    ], { issues: ['複数段・表の可能性: 読み順未解決'] });
    // Simulate a wide gap in a signature row so the false warning is present initially
    p16.raw = [
      { text: 'る。', x: 106.8, y: 116.4, width: 24.3, height: 12, dir: 'ltr', hasEOL: true, transform: [12, 0, 0, 12, 106.8, 116.4] },
      { text: 'よって、主文のとおり判決する。', x: 121.7, y: 142.0, width: 183.6, height: 12, dir: 'ltr', hasEOL: true, transform: [12, 0, 0, 12, 121.7, 142.0] },
      { text: '大阪高等裁判所第８民事部', x: 146.4, y: 167.7, width: 146.9, height: 12, dir: 'ltr', hasEOL: true, transform: [12, 0, 0, 12, 146.4, 167.7] },
      { text: '裁判長裁判官', x: 191.7, y: 270.0, width: 73.2, height: 12, dir: 'ltr', hasEOL: true, transform: [12, 0, 0, 12, 191.7, 270.0] },
      { text: '森', x: 314.2, y: 321.3, width: 12, height: 12, dir: 'ltr', hasEOL: false, transform: [12, 0, 0, 12, 314.2, 321.3] },
      { text: '崎英二', x: 400, y: 321.3, width: 110, height: 12, dir: 'ltr', hasEOL: true, transform: [12, 0, 0, 12, 400, 321.3] },
    ];
    p16.lines[4].parts = [
      { text: '森', underline: false, page: 16, line: 5, origin: 'extracted', item: 4, start: 0, end: 1 },
      { text: '崎英二', underline: false, page: 16, line: 5, origin: 'extracted', item: 5, start: 0, end: 3 },
    ];

    const blocks = core.documentBlocks([p15, p16]);
    assert.ok(blocks.some((b) => textOf(b).includes('棄却すべきである。')), 'expected p15:26->p16:1 join');
    assert.equal(p16.issues.includes('複数段・表の可能性: 読み順未解決'), false, 'false column warning on signature page should be cleared');
  });

  test('T2: 95300 inline-image leading line joins hanging continuation without affecting 93104', () => {
    const inlineImgPart = (page, lineNum) => ({
      text: '［画像］',
      underline: false,
      page,
      line: lineNum,
      origin: 'inline-image',
      x0: 109.6,
      x1: 121.6,
      image: { width: 12, height: 12, dataUrl: 'data:image/png;base64,AA==', mono: true },
    });
    const p18 = makeSimplePage(18, [
      line('譲渡原価の額とするのが相当である。', 121.8, 116.4, 329.9),
      {
        x0: 109.6, x1: 538.2, y: 142.0, height: 12, kind: 'body', bands: [],
        parts: [inlineImgPart(18, 2), { text: 'そうすると、本件各譲渡有価証券に係る譲渡原価の額は、移行前取得価額', underline: false, page: 18, line: 2, origin: 'extracted', item: 1, start: 0, end: 33 }],
      },
      line('（原判決別紙４の１から３までの「本件各譲渡有価証券譲渡損益計算一覧」', 121.8, 167.7, 538.4),
      line('の各表の「移行前取得価額②」欄記載の金額）であり、その譲渡対価の額は、', 121.8, 193.2, 538.0),
      line('いて違法である。', 121.8, 218.8, 219.5),
    ]);
    const blocks = core.documentBlocks([p18]);
    assert.ok(blocks.some((b) => textOf(b).includes('移行前取得価額（原判決別紙４の１から３までの')), 'inline-image lead line should join hanging continuation');

    // Non-corroborated hanging line (L2 at +12pt, L3 returns left to 109.6) should NOT join L1 and L2
    const p93104 = makeSimplePage(5, [
      {
        x0: 109.6, x1: 538.2, y: 142.0, height: 12, kind: 'body', bands: [],
        parts: [inlineImgPart(5, 1), { text: 'これは本文の開始行であり右端まで続く長い文章となっているところであ', underline: false, page: 5, line: 1, origin: 'extracted', item: 0, start: 0, end: 33 }],
      },
      line('これは字下げされた独立段落の開始行であり右端まで続かず短い行である', 121.8, 167.7, 360.0),
      line('次の段落は元の左端から始まる。', 109.6, 193.2, 250.0),
    ]);
    const b93104 = core.documentBlocks([p93104]);
    assert.equal(b93104.some((b) => textOf(b).includes('ところであこれは')), false);
  });

  test('T3: 92198 parenthesized subheadings split and indent from documentMargin, and p31->p32 joins', () => {
    const head = makeSimplePage(1, [
      line('令和５年（ワ）第１号', 85.1, 60, 220),
      line('令和６年１月１日言渡', 85.1, 84, 220),
      line('判　決', 260, 120, 320),
      line('主　文', 260, 144, 320, 12, 'heading'),
      line('理由', 260, 190, 320, 12, 'heading'),
      line('第１　事案', 85.1, 220, 180),
    ]);
    const p29 = makeSimplePage(29, [
      line('(9)　争点(8)（被告Ｙ１２が共同して不法行為をした、又は不法行為を幇助した', 103.5, 270.0, 538.1),
      line('ものといえるか）', 121.9, 295.6, 219.7),
      line('（原告らの主張の要旨）', 109.6, 321.3, 244.2),
      line('業務支援部は、Ａ株式会社が行うイベントのパンフレットやチラシを、訴', 134.1, 346.9, 538.5),
      line('の資料の作成を担うことにより他の従業員の不法行為を幇助したものである。', 121.8, 372.4, 550.6),
      line('（被告Ｙ１２の主張の要旨）', 109.6, 398.1, 268.7),
      line('被告Ｙ１２は、Ａ株式会社の商法の問題点を知らなかった。', 134.1, 423.7, 470.0),
      line('(10)　争点(9)（次の争点）', 103.5, 450.0, 260.0),
      line('- 29 -', 296.1, 788.5, 327.8, 10.6, 'footer'),
    ]);
    const p31 = makeSimplePage(31, [
      line('(13)　争点(12)（被告株式会社Ｙ１８が共同して不法行為をした、又は不法行為', 103.5, 628.5, 538.2),
      line('を幇助したものといえるか（原告Ｘ２、原告Ｘ３、原告Ｘ４、原告Ｘ９、原', 121.9, 654.1, 538.5),
      line('告Ｘ１１、原告Ｘ１６、原告Ｘ１８、原告Ｘ２２、原告Ｘ２３関係））', 121.9, 679.7, 508.1),
      line('（原告Ｘ２、原告Ｘ３、原告Ｘ４、原告Ｘ９、原告Ｘ１１、原告Ｘ１６、原告', 109.6, 705.3, 538.5),
      line('Ｘ１８、原告Ｘ２２、原告Ｘ２３の主張の要旨）', 121.8, 730.9, 391.3),
      line('被告株式会社Ｙ１８の従業員は、Ａ株式会社の従業員と協力して、顧客を', 134.1, 756.5, 538.5),
      line('- 31 -', 296.1, 788.5, 327.8, 10.6, 'footer'),
    ]);
    const p32 = makeSimplePage(32, [
      line('マッサージや催事に誘い、長期契約及び短期契約を締結させていた。', 121.8, 116.4, 501.7),
      line('被告株式会社Ｙ１８の従業員は、顧客と契約を締結する中で把握していた。', 134.1, 142.0, 538.2),
      line('（被告株式会社Ｙ１８の主張の要旨）', 109.6, 193.2, 317.7),
      line('被告株式会社Ｙ１８は、短期契約の締結に関与していない。', 134.1, 218.8, 464.6),
      line('- 32 -', 296.1, 788.5, 327.8, 10.6, 'footer'),
    ]);
    const texts = core.documentBlocks([head, p29, p31, p32]).map(textOf);
    assert.ok(texts.includes(W.repeat(2) + '（原告らの主張の要旨）'), `missing indented （原告らの主張の要旨） in ${JSON.stringify(texts)}`);
    assert.ok(texts.includes(W.repeat(2) + '（被告Ｙ１２の主張の要旨）'), `missing indented （被告Ｙ１２の主張の要旨） in ${JSON.stringify(texts)}`);
    assert.ok(texts.includes(W.repeat(2) + '（原告Ｘ２、原告Ｘ３、原告Ｘ４、原告Ｘ９、原告Ｘ１１、原告Ｘ１６、原告Ｘ１８、原告Ｘ２２、原告Ｘ２３の主張の要旨）'), `missing merged indented 2-line subheading in ${JSON.stringify(texts)}`);
    assert.ok(texts.some((t) => t.includes('顧客をマッサージや催事に誘い')), `expected p31->p32 join in ${JSON.stringify(texts)}`);
    assert.ok(texts.includes(W.repeat(2) + '（被告株式会社Ｙ１８の主張の要旨）'));
  });

  test('T4: 90053 single-line 当事者の表示 between 判決 and 主文 restores leading indent', () => {
    const p1 = makeSimplePage(1, [
      line('令和２年９月２４日判決言渡　同日原本領収　裁判所書記官', 85.1, 116.1, 415.9),
      line('平成２８年（ワ）第２５４３６号　特許権侵害差止等請求事件', 85.1, 141.0, 428.1),
      line('口頭弁論終結日　令和２年３月１９日', 85.1, 166.1, 293.2),
      line('判　　　　　決', 232.3, 191.1, 317.7),
      line('当事者の表示　別紙１当事者目録記載のとおり', 183.2, 216.0, 440.5),
      line('主　　　　　文', 232.3, 241.1, 317.7, 12, 'heading'),
      line('１　被告は、原告に支払え。', 172.3, 266.1, 340.0),
    ]);
    const blocks = core.documentBlocks([p1]);
    const party = blocks.find((b) => textOf(b).includes('当事者の表示'));
    assert.ok(party && textOf(party).startsWith(W.repeat(8) + '当事者の表示'), `expected 8em indent, got ${JSON.stringify(party && textOf(party))}`);
    assert.equal(core.alignedPartyRows(p1).length, 0);
  });

  test('T5: 92653 appendixOrigins, appendix-scoped structuralPageReturns, and terminalPeerHanging', () => {
    const head = makeSimplePage(1, [
      line('事件番号', 85.1, 40),
      line('言渡日', 85.1, 60),
      line('判　決', 260, 100, 320),
      line('主　文', 260, 120, 320, 12, 'heading'),
      line('１　棄却する。', 97.1, 140),
      line('理由', 260, 180, 320, 12, 'heading'),
      line('第１　事案', 85.1, 200),
      line('裁判官　甲　乙', 240, 260, 380),
    ]);
    const p27 = makeSimplePage(27, [
      line('別紙１', 502.8, 116.4, 538.8),
      line('第１　前提', 85.1, 142.0, 180.0),
      line('第２　主張', 85.1, 167.7, 180.0),
      line('３　憲法違反について', 97.1, 423.7, 300.0),
      line('(1)　憲法１７条違反', 109.1, 449.2, 223.1),
      line('国賠法１条１項が公務員個人の損害賠償責任を完全に否定する規定であり違', 133.1, 474.9, 538.8),
      line('憲である。', 121.1, 500.5, 181.1),
      line('(2)　憲法１４条違反', 109.1, 602.8, 223.1),
      line('公務員個人の損害賠償責任を否定すると、一般私人とは異なる特権が発生', 133.1, 628.5, 538.8),
      line('する。', 121.1, 654.1, 157.1),
      line('(3)　憲法２９条２項違反', 109.1, 730.9, 247.1),
      line('公務員個人の損害賠償責任を否定すると、被害者は公務員に対して有する損', 133.1, 756.5, 538.8),
      line('27', 306.1, 788.4, 317.8, 10.6, 'footer'),
    ]);
    const p28 = makeSimplePage(28, [
      line('害賠償請求権を一切行使することができなくなるから、憲法２９条２項に違反', 121.1, 116.4, 538.8),
      line('する。', 121.1, 142.0, 157.1),
      line('(4)　憲法１３条違反', 109.1, 167.7, 223.1),
      line('公務員個人の損害賠償責任を否定すると、被害者は誰に対して損害賠償請求', 133.1, 193.2, 538.8),
      line('するかの自己決定権を制約されるから、憲法１３条に違反する。', 121.1, 218.8, 469.1),
      line('以上', 514.8, 244.5, 538.8),
      line('28', 306.1, 788.4, 317.8, 10.6, 'footer'),
    ]);
    const p29 = makeSimplePage(29, [
      line('別紙３', 502.8, 116.4, 538.8),
      line('最 高 裁 判 決 一 覧', 257.9, 142.0, 366.1),
      line('１　最高裁昭和２８年(オ)第６２５号同３０年４月１９日第三小法廷判決・民集９巻', 85.1, 167.7, 538.7),
      line('５号５３４頁', 97.1, 193.2, 169.1),
      line('２　最高裁昭和３７年(オ)第２４８号同４０年３月５日第二小法廷判決・裁判集民事', 85.1, 218.8, 538.7),
      line('７８号１９頁', 97.1, 244.5, 169.1),
      line('11　最高裁平成１７年(受)第２３３５号、第２３３６号同１９年１月２５日第一小法', 85.1, 679.7, 538.7),
      line('廷判決・民集６１巻１号１頁', 97.1, 705.3, 253.1),
      line('以上', 514.8, 730.9, 538.8),
      line('29', 306.1, 788.4, 317.8, 10.6, 'footer'),
    ]);
    const blocks = core.documentBlocks([head, p27, p28, p29]);
    const texts = blocks.map(textOf);
    assert.ok(texts.includes(W.repeat(2) + '(4)　憲法１３条違反'), `expected 2em on (4), got ${JSON.stringify(texts)}`);
    assert.ok(texts.some((t) => t.includes('有する損害賠償請求権を一切行使')), 'expected p27->p28 structuralPageReturn join');
    const title29 = blocks.find((b) => textOf(b).includes('最 高 裁 判 決 一 覧'));
    assert.equal(title29?.centered, true, 'expected centered 最 高 裁 判 決 一 覧');
    assert.ok(texts.some((t) => t.includes('第一小法廷判決・民集６１巻１号１頁')), 'expected p29 item 11 hanging join before 以上');

    // Verify projectTables preserves centered: true when another page contains a projected table
    const tablePage = {
      number: 30, width: 595.32, height: 841.92, paths: [], issues: [], lines: [],
      raw: [{ text: 'セル', x: 100, y: 100, width: 24, height: 12, dir: 'ltr', hasEOL: true, transform: [12, 0, 0, 12, 100, 100] }],
      physicalTables: [{ xs: [90, 200], ys: [80, 120], rows: [[[[0]]]], boundarySpaces: [], marksResolved: true }],
    };
    const cellBlock = { kind: 'paragraph', parts: [{ text: 'セル', underline: false, page: 30, line: 1, origin: 'extracted', item: 0, start: 0, end: 2 }] };
    const projected = core.documentItems([...blocks, cellBlock], [head, p27, p28, p29, tablePage]);
    const projTitle29 = projected.find((b) => b.kind === 'paragraph' && textOf(b).includes('最 高 裁 判 決 一 覧'));
    assert.equal(projTitle29?.centered, true, 'projectTables must preserve centered: true');
  });

  test('T6: 205662 centered appendix title after （別　紙）', () => {
    const p1 = makeSimplePage(1, [
      line('（別　紙）', 474.9, 46.7, 527.5, 10.6),
      line('請　　　求　　　の　　　原　　　因', 215.9, 132.0, 408.1),
      line('第１　本件詐欺事件の概要', 85.1, 157.2, 300.0),
      line('１　本件の概要', 97.1, 182.4, 181.1),
      line('本件は、被告両名が、日本とマカオに在住しながら設立した法人を利用して', 118.1, 207.6, 538.1),
      line('投資被害事案である。', 106.1, 232.8, 250.0),
      line('第２　本件詐欺の内容', 85.1, 280.0, 300.0),
      line('１　虚偽説明', 97.1, 305.0, 181.1),
    ]);
    const blocks = core.documentBlocks([p1]);
    const title = blocks.find((b) => textOf(b).includes('請　　　求'));
    assert.equal(title?.centered, true, 'expected centered 請　　　求　　　の　　　原　　　因');
    assert.ok(blocks.some((b) => textOf(b) === W + '１　本件の概要'), 'expected pageMargin indent on １');
  });

  test('T7: 205663 full-page image fallback omits figcaption and unifies plainText to ［画像］', () => {
    const img = { kind: 'image', page: 1, image: { width: 100, height: 50, dataUrl: 'data:image/png;base64,AA==' } };
    const h = core.html([img]);
    const m = core.markdown([img]);
    assert.doesNotMatch(h, /<figcaption/);
    assert.doesNotMatch(m, /<figcaption/);
    assert.match(h, /<figure class="page-image" data-page="1"><img[^>]*alt="PDF 1ページ（画像あり）"[^>]*><\/figure>/);
    assert.equal(core.plainText([img]), '［画像］');
  });

  test('T8: viewer.html / viewer.css / viewer.ts label-for, visually-hidden help, keyboard order, notice-panel focus', () => {
    const html = read('extension/viewer.html');
    const css = read('extension/viewer.css');
    const viewerTs = read('src/viewer.ts');

    const labelForIds = [
      'theme', 'font-family', 'reading-mode', 'font-size', 'line-height',
      'letter-spacing', 'paragraph-spacing', 'reading-width', 'high-contrast',
      'panel-side', 'inline-support', 'style-preset', 'style-underline',
      'style-law', 'style-case', 'style-term', 'restore-leading',
      'restore-internal', 'restore-paragraph',
    ];
    assert.equal(labelForIds.length, 19);
    for (const id of labelForIds) {
      assert.match(html, new RegExp(`<label id="label-${id}" for="${id}" class="setting-name">`));
      assert.doesNotMatch(html, new RegExp(`id="${id}"[^>]*aria-labelledby=`));
    }
    // panel-width keeps span + role=group aria-labelledby
    assert.match(html, /<span id="label-panel-width" class="setting-name">サイドパネルの幅<\/span>/);
    assert.match(html, /role="group" aria-labelledby="label-panel-width"/);

    // Help button uses visually-hidden text instead of aria-label
    assert.doesNotMatch(html, /aria-label="代替書体について"/);
    assert.match(html, /<button type="button" aria-describedby="font-fallback-help"><span aria-hidden="true">\?<\/span><span class="visually-hidden">代替書体について<\/span><\/button>/);

    // DOM order inside .workspace: panel-tabs -> side-panel -> panel-resizer -> main-region
    const iTabs = html.indexOf('class="panel-tabs"');
    const iAside = html.indexOf('id="side-panel"');
    const iResizer = html.indexOf('id="panel-resizer"');
    const iMain = html.indexOf('class="main-region"');
    assert.ok(iTabs > 0 && iTabs < iAside && iAside < iResizer && iResizer < iMain, `unexpected workspace order: ${[iTabs, iAside, iResizer, iMain]}`);

    // #notice-panel is focusable via Tab
    assert.match(html, /<section id="notice-panel"[^>]*tabindex="0"/);

    // CSS layout preserves visual order & tabs offset
    assert.match(css, /\.workspace\s*\{[^}]*position:\s*relative/);
    assert.match(css, /\.main-region\s*\{[^}]*order:\s*1/);
    assert.match(css, /\.panel-resizer\s*\{[^}]*order:\s*2/);
    assert.match(css, /\.side-panel\s*\{[^}]*order:\s*3/);
    assert.match(css, /\.workspace:has\(>\s*#side-panel:not\(\[hidden\]\)\)\s*>\s*\.panel-tabs/);
    assert.match(css, /#notice-panel:focus-visible/);
    assert.match(viewerTs, /workspace\.style\.setProperty\('--scrollbar-width'/);
  });
});

describe('Pre-title leading, local indent, and toolbar roving tabindex', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const { readFileSync } = _m2;
  const { resolve } = _m3;
  const core = _m4;
  const ROOT = resolve(import.meta.dirname, '../../..');
  const read = (rel) => readFileSync(resolve(ROOT, rel), 'utf8');
  const W = '\u3000';

  function line(text, x0, y, x1 = x0 + Array.from(text).length * 12, height = 12, kind = 'body', page = 1, lineNum = 1) {
    return {
      x0,
      x1,
      y,
      height,
      kind,
      bands: [],
      parts: [{ text, underline: false, page, line: lineNum, origin: 'extracted', item: lineNum - 1, start: 0, end: text.length }],
    };
  }

  function makeSimplePage(number, lines, extra = {}) {
    const mapped = lines.map((l, i) => ({
      ...l,
      parts: l.parts.map((p) => ({ ...p, page: number, line: i + 1, ...(p.origin === 'extracted' ? { item: p.item ?? i } : {}) })),
    }));
    return {
      number,
      width: 595.32,
      height: 841.92,
      raw: mapped.flatMap((l) => l.parts.filter((p) => p.origin === 'extracted').map((p) => ({
        text: p.text, x: l.x0, y: l.y, width: l.x1 - l.x0, height: l.height, dir: 'ltr', hasEOL: true, transform: [l.height, 0, 0, l.height, l.x0, l.y],
      }))),
      paths: [],
      issues: [],
      lines: mapped,
      ...extra,
    };
  }

  const textOf = (b) => b.parts.map((p) => p.text).join('');

  test('T1: 92198 pre-title sourceLeading restores leading space without affecting titleless front matter (97100)', () => {
    const p1 = makeSimplePage(1, [
      line('令和５年５月２３日判決言渡　同日原本領収　裁判所書記官', 85.1, 116.4, 415.9),
      line('平成３０年（ワ）第１６５４号　損害賠償等請求事件（甲事件）', 85.1, 142.0, 440.4),
      line('令和元年（ワ）第３２２２号　損害賠償等請求事件（乙事件）', 85.1, 167.7, 428.1),
      line('口頭弁論終結日　（甲事件被告兼乙事件被告Ｙ１５、甲事件被告Ｙ１６及び乙事件', 85.1, 193.2, 538.5),
      line('被告Ｙ１９関係）　令和５年３月１４日', 85.1, 218.8, 305.4),
      line('（その余の被告関係）　令和５年１月２６日', 97.3, 244.5, 342.3),
      line('判　　　　　　　決', 256.7, 270.0, 366.7),
      line('主　　　　　　　文', 256.7, 346.8, 366.7, 12, 'heading'),
      line('１　被告は原告に支払え。', 97.3, 372.4, 240.0),
    ]);
    const leadingMap = new Map([[1, new Map([[6, { x0: 85.1, x1: 97.3, advances: [12.2] }]])]]);
    const blocksOn = core.documentBlocks([structuredClone(p1)], new Map(), { leading: true, internal: true, paragraph: true }, leadingMap);
    assert.ok(blocksOn.some((b) => textOf(b) === W + '（その余の被告関係）　令和５年１月２６日'), `expected leading indent on L6, got ${JSON.stringify(blocksOn.map(textOf))}`);

    const blocksOff = core.documentBlocks([structuredClone(p1)], new Map(), { leading: false, internal: true, paragraph: true }, leadingMap);
    assert.ok(blocksOff.some((b) => textOf(b) === '（その余の被告関係）　令和５年１月２６日'), 'leading:false should drop geometry indent on L6');

    // Negative control modeled on 97100: no centered 判決/決定 before 主文
    const noTitle = makeSimplePage(1, [
      line('令和５年（行コ）第７０号　処分取消請求控訴事件', 109.1, 116.4, 420.0),
      line('令和８年７月３０日　大阪高等裁判所判決', 109.1, 142.0, 380.0),
      line('主　　　　　　　文', 236.3, 180.0, 377.1, 12, 'heading'),
      line('１　控訴を棄却する。', 85.1, 220.0, 220.0),
      line('２　費用は控訴人の負担とする。', 85.1, 245.0, 280.0),
    ]);
    const ntLead = new Map([[1, new Map([[1, { x0: 85.1, x1: 109.1, advances: [12, 12] }], [2, { x0: 85.1, x1: 109.1, advances: [12, 12] }]])]]);
    const ntBlocks = core.documentBlocks([noTitle], new Map(), { leading: true, internal: true, paragraph: true }, ntLead);
    assert.ok(ntBlocks.some((b) => textOf(b) === '令和５年（行コ）第７０号　処分取消請求控訴事件'), 'titleless pre-heading rows (97100) must not gain leading space');
    assert.ok(ntBlocks.some((b) => textOf(b) === '令和８年７月３０日　大阪高等裁判所判決'), 'titleless pre-heading rows (97100) must not gain leading space');
  });

  test('T2: 92198 single-line paragraph after parenthesized subheading indents when firstLineReturn peer exists', () => {
    const head = makeSimplePage(1, [
      line('令和５年（ワ）第１号', 85.1, 60, 220),
      line('令和６年１月１日言渡', 85.1, 84, 220),
      line('判　決', 260, 120, 320),
      line('主　文', 260, 144, 320, 12, 'heading'),
      line('理　由', 260, 190, 320, 12, 'heading'),
      line('第１　事案', 85.1, 220, 180),
    ]);
    const p32 = makeSimplePage(32, [
      line('以上によれば、被告株式会社Ｙ１８の従業員は、Ａ株式会社の従業員等と', 134.1, 321.3, 538.5),
      line('共同して不法行為をしたものであり、被告株式会社Ｙ１８は使用者責任を負', 121.8, 346.8, 538.5),
      line('う。', 121.8, 372.4, 146.1),
      line('（被告株式会社Ｙ１８の主張の要旨）', 109.6, 398.1, 317.7),
      line('被告株式会社Ｙ１８は、短期契約の締結に関与していない。', 134.1, 423.6, 464.6),
      line('被告株式会社Ｙ１８が締結に関与した長期契約について、顧客に交付する', 134.1, 449.2, 538.2),
      line('商品は存在しており、実際に存在する商品の数が販売した商品の数に大きく', 121.8, 474.9, 538.4),
      line('不足していることを認識していなかった。', 121.8, 500.5, 360.0),
      line('- 32 -', 296.1, 788.5, 327.8, 10.6, 'footer'),
    ]);
    const texts = core.documentBlocks([structuredClone(head), structuredClone(p32)]).map(textOf);
    assert.ok(texts.includes(W.repeat(4) + '被告株式会社Ｙ１８は、短期契約の締結に関与していない。'), `expected 4em indent on single-line paragraph, got ${JSON.stringify(texts)}`);

    // Negative control: no firstLineReturn peer at x0=134.1 on the page -> must NOT indent via peerPlacement
    const noPeer = makeSimplePage(32, [
      line('（被告株式会社Ｙ１８の主張の要旨）', 109.6, 398.1, 317.7),
      line('被告株式会社Ｙ１８は、短期契約の締結に関与していない。', 134.1, 423.6, 464.6),
      line('被告株式会社Ｙ１８は、商品の存在を信じていた。', 134.1, 449.2, 420.0),
      line('第３　被告Ｙ１６に対する請求について', 85.1, 474.9, 305.3),
      line('- 32 -', 296.1, 788.5, 327.8, 10.6, 'footer'),
    ]);
    const npTexts = core.documentBlocks([structuredClone(head), noPeer]).map(textOf);
    assert.ok(!npTexts.includes(W.repeat(4) + '被告株式会社Ｙ１８は、短期契約の締結に関与していない。'), `should not indent without firstLineReturn peer: ${JSON.stringify(npTexts)}`);

    // Negative control: 2-line parenthesized subheading still merges cleanly without treating L2 as paragraph
    const twoLineSub = makeSimplePage(31, [
      line('（原告Ｘ２、原告Ｘ３、原告Ｘ４、原告Ｘ９、原告Ｘ１１、原告Ｘ１６、原告', 109.6, 705.3, 538.5),
      line('Ｘ１８、原告Ｘ２２、原告Ｘ２３の主張の要旨）', 121.8, 730.9, 391.3),
      line('被告株式会社Ｙ１８の従業員は、顧客を勧誘していた。', 134.1, 756.5, 450.0),
      line('これに加えて、被告株式会社Ｙ１８の従業員は、顧客と契約を締結する中で', 134.1, 782.1, 538.5),
      line('商品不足を把握していた。', 121.8, 807.7, 260.0),
      line('- 31 -', 296.1, 830.0, 327.8, 10.6, 'footer'),
    ]);
    const tlTexts = core.documentBlocks([structuredClone(head), twoLineSub]).map(textOf);
    assert.ok(tlTexts.includes(W.repeat(2) + '（原告Ｘ２、原告Ｘ３、原告Ｘ４、原告Ｘ９、原告Ｘ１１、原告Ｘ１６、原告Ｘ１８、原告Ｘ２２、原告Ｘ２３の主張の要旨）'), `2-line subheading must stay merged: ${JSON.stringify(tlTexts)}`);
    assert.ok(tlTexts.includes(W.repeat(4) + '被告株式会社Ｙ１８の従業員は、顧客を勧誘していた。'), `single-line paragraph after 2-line subheading should indent: ${JSON.stringify(tlTexts)}`);
  });

  test('T3: 205662 unstructured localParagraphIndent after hanging numbered heading and page-lead （別　紙）', () => {
    const p1 = makeSimplePage(1, [
      line('（別　紙）', 474.9, 46.7, 527.5, 10.6),
      line('第１　本件の概要', 85.1, 157.2, 180.0),
      line('⑴　マカオの有名ホテル（本件で舞台となったＭＧＭホテルマカオを含む）で開', 107.7, 396.0, 538.7),
      line('催されるカジノの実態', 119.7, 419.4, 239.7),
      line('マカオの有名ホテルで開かれるカジノでは、一般人によるプレイとは別に、', 131.7, 442.8, 544.4),
      line('主に中国の富裕層であるＶＩＰ客のみを対象とするプレイルームが存在して', 119.7, 466.3, 527.7),
      line('いる。そこでは高額な賭けが行われる。', 119.7, 513.1, 350.0),
      line('そのようなプレイルームをホテルから借りて、中国のＶＩＰ客をマカオに誘', 131.7, 536.5, 538.7),
      line('致してカジノで遊ばせる運営をしている。', 119.7, 559.9, 360.0),
    ]);
    const p2 = makeSimplePage(2, [
      line('（別　紙）', 474.9, 46.7, 527.5, 10.6),
      line('ＶＩＰ客がプレイする際は、「ローリングチップ」（被告両名は、これを「ネ', 128.7, 97.2, 536.7),
      line('ゴチップ」と呼称していた）と呼ばれるチップでしか賭けることができず、Ｖ', 116.7, 120.6, 536.7),
      line('ＩＰ客はそれを購入する。', 116.7, 190.8, 270.0),
      line('ＶＩＰ客は、何度もプレイを繰り返すので、必要に応じて中国本土からギャ', 128.7, 214.2, 536.7),
      line('ンブル資金を送金させているのが実態である。', 116.7, 237.6, 368.7),
      line('第２　本件詐欺の内容', 85.1, 284.4, 304.4),
    ]);

    const on = core.documentBlocks([structuredClone(p1), structuredClone(p2)], new Map(), { leading: true, internal: true, paragraph: true }).map(textOf);
    assert.ok(on.some((t) => t.startsWith(W + 'マカオの有名ホテルで開かれるカジノでは、')), `expected indent on p1 L14, got ${JSON.stringify(on)}`);
    assert.ok(on.some((t) => t.startsWith(W + 'ＶＩＰ客がプレイする際は、')), `expected indent on p2 L02, got ${JSON.stringify(on)}`);

    const off = core.documentBlocks([structuredClone(p1), structuredClone(p2)], new Map(), { leading: false, internal: true, paragraph: true }).map(textOf);
    assert.ok(off.some((t) => t.startsWith('マカオの有名ホテルで開かれるカジノでは、')));
    assert.ok(off.some((t) => t.startsWith('ＶＩＰ客がプレイする際は、')));

    // Negative control 1: no same-page peer on p2 -> no indent on p2 L02
    const p2NoPeer = makeSimplePage(2, [...p2.lines.slice(0, 4), p2.lines[6]]);
    const noPeerTexts = core.documentBlocks([structuredClone(p1), p2NoPeer], new Map(), { leading: true, internal: true, paragraph: true }).map(textOf);
    assert.ok(noPeerTexts.some((t) => t.startsWith('ＶＩＰ客がプレイする際は、')), `p2 L02 must not indent without same-page peer: ${JSON.stringify(noPeerTexts)}`);

    // Negative control 2: row-specific reading-order warning on p2 line 2 -> no indent
    const p2Warn = structuredClone(p2);
    p2Warn.issues.push('行2: 文字項目の重複・読み順未解決');
    const warnTexts = core.documentBlocks([structuredClone(p1), p2Warn], new Map(), { leading: true, internal: true, paragraph: true }).map(textOf);
    assert.ok(warnTexts.some((t) => t.startsWith('ＶＩＰ客がプレイする際は、')), 'p2 L02 must not indent with row-specific warning');
  });

  test('T4: Option 1 vertical toolbar roving tabindex and Enter key support on switches', () => {
    const html = read('extension/viewer.html');
    const css = read('extension/viewer.css');
    const viewerTs = read('src/viewer.ts');

    assert.match(html, /<div class="panel-tabs" role="region" aria-label="サイドパネル切替"><div class="panel-tabs-list" role="toolbar" aria-label="パネル切替" aria-orientation="vertical">/);
    assert.match(html, /<button id="support"[^>]*tabindex="0"/);
    assert.match(html, /<button id="settings"[^>]*tabindex="-1"/);
    assert.match(html, /<button id="notice"[^>]*tabindex="-1"[^>]*hidden/);
    assert.doesNotMatch(html, /tabindex="[1-9]/);

    assert.match(css, /\.panel-tabs\s*\{[^}]*position:\s*absolute/);
    assert.match(css, /\.panel-tabs-list\s*\{[^}]*display:\s*flex;\s*flex-direction:\s*column/);
    assert.doesNotMatch(css, /\.panel-tabs-list\s*\{[^}]*display:\s*contents/);

    for (const key of ['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'Home', 'End']) {
      assert.ok(viewerTs.includes(`'${key}'`), `missing keyboard handler for ${key}`);
    }
    assert.match(viewerTs, /function setTabStop\(/);
    assert.match(viewerTs, /if \(button\.tabIndex === 0\) setTabStop\(settingsButton\)/);
    assert.match(viewerTs, /input\[type="checkbox"\]\[role="switch"\]/);
    assert.match(viewerTs, /toggle\.click\(\)/);
  });
});

describe('Attachment routing and PDF preview guard', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const { readFileSync } = _m2;
  const { resolve } = _m3;
  const { runInNewContext } = _m6;
  const ROOT = resolve(import.meta.dirname, '../../..');
  const read = (rel) => readFileSync(resolve(ROOT, rel), 'utf8');

  function routeDetail(page, heading, links, { index = 1, event = {}, target = '_blank' } = {}) {
    let handler;
    let prevented = false;
    const opened = [];
    const anchors = links.map((x) => ({ href: x.href, textContent: x.label, target, closest: () => null }));
    const dl = {
      localName: 'dl',
      querySelector: (s) => (s === ':scope > dt' ? { textContent: heading } : null),
      querySelectorAll: (s) => (s === ':scope > dd a[href]' ? anchors : []),
    };
    const dd = { parentElement: dl, closest: (s) => (s === 'dl' ? dl : null) };
    for (const a of anchors) {
      a.closest = (s) => (s === 'a[href]' ? a : s === 'dd' ? dd : null);
    }
    const loc = new URL(page);
    loc.assign = (url) => opened.push([url, '_self']);
    const doc = {
      querySelectorAll: () => [dl],
      addEventListener: (type, fn) => {
        assert.equal(type, 'click');
        handler = fn;
      },
    };
    const w = { open: (url, name, features) => opened.push([url, name, features]) };
    const Element = class {};
    for (const a of anchors) Object.setPrototypeOf(a, Element.prototype);
    runInNewContext(read('extension/js/detail.js'), {
      URL,
      URLSearchParams,
      location: loc,
      document: doc,
      Element,
      window: w,
      chrome: { runtime: { getURL: (p) => 'chrome-extension://example/' + p } },
    });
    if (handler && anchors[index]) {
      handler({
        target: anchors[index],
        isTrusted: true,
        button: 0,
        defaultPrevented: false,
        ctrlKey: false,
        metaKey: false,
        altKey: false,
        shiftKey: false,
        preventDefault: () => {
          prevented = true;
        },
        ...event,
      });
    }
    return { opened, prevented };
  }

  test('T1: detail[0-9]+ attachment routing and manifest content_scripts without extra permissions', () => {
    const manifest = JSON.parse(read('extension/manifest.json'));
    assert.deepEqual(manifest.permissions, ['declarativeNetRequestWithHostAccess', 'clipboardWrite']);
    assert.deepEqual(manifest.content_scripts, [
      {
        matches: [
          'https://www.courts.go.jp/hanrei/*/detail*/index.html',
          'https://www.courts.go.jp/hanrei/*/detail*/index.html?*',
        ],
        js: ['js/detail.js'],
        run_at: 'document_idle',
      },
    ]);

    const detailSrc = read('src/detail.ts');
    assert.doesNotMatch(detailSrc, /current\.searchParams/);

    const links94080 = [
      { label: '全文', href: 'https://www.courts.go.jp/assets/hanrei/hanrei-pdf-94080.pdf' },
      { label: '添付文書1', href: 'https://www.courts.go.jp/osaka/vc-files/osaka/attachmentfile/attachmentfile-file-205662.pdf' },
    ];
    const links97248 = [
      { label: '全文', href: 'https://www.courts.go.jp/assets/hanrei/hanrei-pdf-97248.pdf' },
      { label: '添付文書1', href: 'https://www.courts.go.jp/sendai/vc-files/sendai/attachmentfile/attachmentfile-file-999001.pdf' },
    ];

    const positiveCases = [
      ['https://www.courts.go.jp/hanrei/94080/detail2/index.html', '94080', links94080],
      ['https://www.courts.go.jp/hanrei/97248/detail4/index.html', '97248', links97248],
      ['https://www.courts.go.jp/hanrei/94080/detail4/index.html?from=search', '94080', links94080],
      ...['detail3', 'detail5', 'detail6', 'detail7', 'detail8', 'detail12'].map((d) => [
        `https://www.courts.go.jp/hanrei/94080/${d}/index.html`,
        '94080',
        links94080,
      ]),
    ];
    for (const [page, id, links] of positiveCases) {
      const r = routeDetail(page, '全文', links);
      assert.equal(r.prevented, true, `expected interception on ${page}`);
      assert.equal(r.opened.length, 1, `expected one opened viewer on ${page}`);
      const u = new URL(r.opened[0][0]);
      const detailSeg = /\/(detail[0-9]+)\/index\.html/.exec(page)[1];
      assert.equal(u.href, `chrome-extension://example/viewer.html?id=${id}&attachment=${encodeURIComponent(links[1].href)}&detail=${detailSeg}`);
    }

    const unchanged = (r, label) => {
      assert.equal(r.prevented, false, `must not prevent default for ${label}`);
      assert.equal(r.opened.length, 0, `must not intercept for ${label}`);
    };
    for (const badPage of [
      'https://www.courts.go.jp/hanrei/94080/detail/index.html',
      'https://www.courts.go.jp/hanrei/94080/detail2x/index.html',
      'https://www.courts.go.jp/hanrei/94080/detail_2/index.html',
    ]) {
      unchanged(routeDetail(badPage, '全文', links94080), badPage);
    }
    const wrongMainLinks = [
      { label: '全文', href: 'https://www.courts.go.jp/assets/hanrei/hanrei-pdf-94080.pdf' },
      links97248[1],
    ];
    unchanged(routeDetail('https://www.courts.go.jp/hanrei/97248/detail4/index.html', '全文', wrongMainLinks), 'wrong main pdf id');
    unchanged(routeDetail('https://www.courts.go.jp/hanrei/97248/detail4/index.html', 'その他', links97248), 'non-全文 dt');
    unchanged(routeDetail('https://www.courts.go.jp/hanrei/97248/detail4/index.html', '全文', links97248, { event: { ctrlKey: true } }), 'ctrlKey click');
    unchanged(routeDetail('https://www.courts.go.jp/hanrei/97248/detail4/index.html', '全文', links97248, { event: { isTrusted: false } }), 'untrusted click');
  });

  test('T2: attachment document moves initial roving tab stop from hidden #support to #settings', () => {
    const viewerTs = read('src/viewer.ts');
    assert.match(
      viewerTs,
      /supportButton\.hidden\s*=\s*!documentInfo\.support;\s*\n\s*if\s*\(supportButton\.hidden\s*&&\s*supportButton\.tabIndex\s*===\s*0\)\s*setTabStop\(settingsButton\);/,
    );
  });

  test('T3: PDF tab Option A note, unified deduplicated page labels, and showLoadFailure guard', () => {
    const html = read('extension/viewer.html');
    const css = read('extension/viewer.css');
    const viewerTs = read('src/viewer.ts');

    assert.ok(
      html.includes(
        '<section id="pdf" hidden aria-label="元のPDF"><p id="pdf-a11y-note" class="visually-hidden">元のPDFの各ページを画像として表示しています。本文の読み上げや選択・コピーは「テキスト」表示をご利用ください。</p></section>',
      ),
      'missing #pdf-a11y-note in viewer.html',
    );
    assert.match(css, /#pdf\s*\{[^}]*position:\s*relative/);

    assert.ok(viewerTs.includes("pdfView.querySelector(':scope > figure[data-page]')"));
    assert.doesNotMatch(viewerTs, /pdfView\.childElementCount\s*>\s*0/);
    assert.ok(viewerTs.includes('const pageLabel = `PDF ${page.number} / ${total} ページ`;'));
    assert.ok(viewerTs.includes("preview.setAttribute('aria-label', pageLabel);"));
    assert.ok(viewerTs.includes("label.setAttribute('aria-hidden', 'true');"));
    assert.ok(viewerTs.includes('label.textContent = pageLabel;'));
    assert.doesNotMatch(viewerTs, /`原本 \$\{page\.number\} \/ \$\{total\}/);
    assert.doesNotMatch(viewerTs, /原本PDF|原文PDF|PDF原本/);
    assert.ok(!viewerTs.includes('頁'));
  });
});

describe('TOC origin exclusion and compound disposition wraps', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const { readFileSync } = _m2;
  const { resolve } = _m3;
  const core = _m4;
  const coreTypes = _m5;
  const regions = _m7;
  const wraps = _m8;
  const ROOT = resolve(import.meta.dirname, '../../..');
  const read = (rel) => readFileSync(resolve(ROOT, rel), 'utf8');
  const em = 12;

  function buildPage(number, specs, { width = 595.3, height = 841.9, issues = [] } = {}) {
    const raws = [];
    const lines = [];
    for (let i = 0; i < specs.length; i++) {
      const s = specs[i];
      const h = s.height ?? em;
      const text = s.text;
      const x0 = s.x0;
      const w = s.width ?? text.length * h;
      const rawIdx = raws.length;
      raws.push({
        text,
        x: x0,
        y: s.y,
        width: w,
        height: h,
        dir: 'ltr',
        hasEOL: true,
        transform: [h, 0, 0, h, x0, s.y],
        fontName: s.fontName ?? 'f1',
      });
      lines.push({
        x0,
        x1: x0 + w,
        y: s.y,
        height: h,
        kind: s.kind ?? 'body',
        parts: [
          {
            text,
            underline: false,
            page: number,
            line: i + 1,
            origin: 'extracted',
            item: rawIdx,
            start: 0,
            end: text.length,
          },
        ],
        bands: [],
      });
    }
    return { number, width, height, raw: raws, paths: [], lines, issues: [...issues] };
  }

  test('T1: pdf.ts sets VerbosityLevel.ERRORS and inline crop willReadFrequently', () => {
    const pdfTs = read('src/pdf/pdf.ts');
    assert.match(pdfTs, /VerbosityLevel\?:\s*\{/, 'PdfModule should declare VerbosityLevel');
    assert.match(
      pdfTs,
      /stopAtErrors:\s*true[\s\S]{0,80}verbosity:\s*pdfjs\.VerbosityLevel\?\.ERRORS\s*\?\?\s*0/,
      'openPdfDocument must pass verbosity: pdfjs.VerbosityLevel?.ERRORS ?? 0 while preserving stopAtErrors: true',
    );
    assert.match(
      pdfTs,
      /const\s+inlineCandidates\s*=[\s\S]{0,600}cropCanvas\.getContext\('2d',\s*\{\s*willReadFrequently:\s*true\s*\}\)/,
      'inline image cropCanvas must request willReadFrequently: true',
    );
  });

  test('T2: documentOrigin excludes TOC 第N entries independently of paragraph restoration', () => {
    const dots = '.'.repeat(24);
    const p1 = buildPage(1, [
      { kind: 'body', y: 116, x0: 85.1, width: 320, text: '（当事者の表示省略。）' },
      { kind: 'heading', y: 150, x0: 257.3, width: 84, text: '主　　文' },
      { kind: 'body', y: 185, x0: 157.1, width: 220, text: '１　原判決を変更する。' },
      { kind: 'body', y: 210, x0: 169.1, width: 220, text: '⑴　請求を棄却する。' },
    ]);
    const p2 = buildPage(2, [
      { kind: 'body', y: 116, x0: 157.1, width: 220, text: '２　控訴を棄却する。' },
      { kind: 'body', y: 142, x0: 169.1, width: 220, text: '⑴　仮執行を免れる。' },
    ]);
    const p3 = buildPage(3, [
      { kind: 'heading', y: 116, x0: 257.3, width: 84, text: '事実及び理由' },
      { kind: 'body', y: 150, x0: 85.1, width: 48, text: '（前注）' },
      { kind: 'body', y: 180, x0: 85.1, width: 32, text: '目次' },
      { kind: 'body', y: 210, x0: 97.1, width: 441.0, text: `第１　当事者の求めた裁判 ${dots} 7` },
      { kind: 'body', y: 235, x0: 97.1, width: 441.0, text: `第２　事案の概要等 ${dots} 10` },
      { kind: 'body', y: 260, x0: 109.1, width: 429.0, text: `⑴　本件除染請求 ${dots} 12` },
    ]);
    const p4 = buildPage(4, [
      { kind: 'body', y: 116, x0: 97.1, width: 441.0, text: `第３　当審の主張 ${dots} 18` },
      { kind: 'body', y: 142, x0: 109.1, width: 429.0, text: `⑵　本件確認請求 ${dots} 19` },
    ]);
    const p5 = buildPage(5, [
      { kind: 'body', y: 116, x0: 85.1, width: 144, text: '第１　当事者の求めた裁判' },
      { kind: 'body', y: 142, x0: 97.1, width: 180, text: '１　控訴の趣旨' },
      { kind: 'body', y: 168, x0: 85.1, width: 144, text: '第２　事案の概要等' },
      { kind: 'body', y: 194, x0: 109.1, width: 180, text: '⑴　本件除染請求' },
    ]);
    const pages = [p1, p2, p3, p4, p5];
    const toc = regions.contentsStarts(pages);
    assert.ok(toc.entries.size >= 4, 'TOC entries should be detected');

    const orig = regions.documentOrigin(pages, toc.entries);
    assert.ok(orig && Math.abs(orig.x - 85.1) < 0.05, `expected origin x=85.1, got ${orig?.x}`);

    for (const mask of [7, 3]) {
      const cloned = core.clonePagesForLayout(pages);
      const restoration = { leading: !!(mask & 1), internal: !!(mask & 2), paragraph: !!(mask & 4) };
      const blocks = core.documentBlocks(cloned, new Map(), restoration);
      const texts = blocks.map((b) => b.parts.map((p) => p.text).join(''));
      const find = (sub) => texts.find((t) => t.includes(sub)) ?? '';
      assert.ok(find('１　原判決').startsWith('　　　　　　１'), `mask ${mask}: 主文 １ should have 6 spaces, got ${JSON.stringify(find('１　原判決'))}`);
      assert.ok(find('⑴　請求').startsWith('　　　　　　　⑴'), `mask ${mask}: 主文 ⑴ should have 7 spaces, got ${JSON.stringify(find('⑴　請求'))}`);
      assert.ok(find('第３　当審').startsWith('　第３'), `mask ${mask}: TOC 第３ on p4 should have 1 space, got ${JSON.stringify(find('第３　当審'))}`);
      assert.ok(find('⑵　本件確認').startsWith('　　⑵'), `mask ${mask}: TOC ⑵ on p4 should have 2 spaces, got ${JSON.stringify(find('⑵　本件確認'))}`);
      assert.ok(find('⑴　本件除染請求').startsWith('　　⑴'), `mask ${mask}: body/TOC ⑴ should have 2 spaces, got ${JSON.stringify(find('⑴　本件除染請求'))}`);
    }

    // Negative control: non-TOC 第N at 97.3 while a body row sits at 85.1 must stay undefined.
    const neg = buildPage(1, [
      { kind: 'heading', y: 100, x0: 257.3, width: 84, text: '主　文' },
      { kind: 'body', y: 130, x0: 157.1, width: 120, text: '１　棄却する。' },
      { kind: 'heading', y: 170, x0: 257.3, width: 84, text: '理　由' },
      { kind: 'body', y: 200, x0: 97.3, width: 120, text: '第１　事案の概要' },
      { kind: 'body', y: 225, x0: 85.1, width: 453, text: 'あいうえお。' },
      { kind: 'body', y: 250, x0: 97.3, width: 120, text: '第２　判断' },
    ]);
    assert.equal(regions.documentOrigin([neg], new Set()), undefined);
  });

  test('T3: compoundNumber matches [⑴-⒇] compound forms without broadening kana compounds', () => {
    assert.equal(coreTypes.compoundNumber.test('３⑴　本文'), true);
    assert.equal(coreTypes.compoundNumber.test('６⑴　本文'), true);
    assert.equal(coreTypes.compoundNumber.test('⑶ア　主位的請求'), true);
    assert.equal(coreTypes.compoundNumber.test('エ(ｱ)　本文'), false);
    assert.equal(coreTypes.compoundNumber.test('⑴　本文'), false);
    assert.equal(coreTypes.compoundNumber.test('３⑴本文'), false);

    const p1 = buildPage(1, [
      { kind: 'body', y: 100, x0: 85.1, width: 300, text: '（当事者の表示省略。）' },
      { kind: 'heading', y: 130, x0: 257.3, width: 84, text: '主　　文' },
      { kind: 'body', y: 165, x0: 157.1, width: 381.0, text: '１　控訴に基づき変更する。' },
      { kind: 'body', y: 190, x0: 169.1, width: 369.0, text: '⑵　一審被告東電は支払え。' },
      { kind: 'body', y: 215, x0: 169.1, width: 369.0, text: '⑶　前項の控訴人兼被控訴人らの一審被告東電に対す' },
      { kind: 'body', y: 240, x0: 184.4, width: 210.0, text: 'るその余の請求をいずれも棄却する。' },
      { kind: 'body', y: 265, x0: 157.1, width: 381.0, text: '３⑴　一審被告国の控訴に基づき敗訴' },
      { kind: 'body', y: 290, x0: 184.4, width: 100.0, text: '部分を取り消す。' },
      { kind: 'body', y: 315, x0: 169.1, width: 369.0, text: '⑵　上記部分につき棄却する。' },
      { kind: 'body', y: 340, x0: 157.1, width: 381.0, text: '６⑴　訴訟承継により原判決主文第三項のうち別紙三' },
      { kind: 'body', y: 365, x0: 182.4, width: 355.7, text: '一覧表記載の備考欄に承継による更正とある' },
      { kind: 'body', y: 390, x0: 182.4, width: 355.7, text: '控訴人らについて次のとおり更正する。' },
      { kind: 'body', y: 415, x0: 169.1, width: 369.0, text: '⑵　一審被告東電は支払え。' },
      { kind: 'heading', y: 460, x0: 257.3, width: 84, text: '事実及び理由' },
      { kind: 'body', y: 495, x0: 85.1, width: 144, text: '第１　当事者の求めた裁判' },
      { kind: 'body', y: 520, x0: 109.6, width: 428.9, text: '⑵　一審被告らは津島地区全域の放射線量を' },
      { kind: 'body', y: 545, x0: 121.8, width: 250.0, text: '毎時０．２３μ㏜まで低下させよ。（請求２）' },
      { kind: 'body', y: 570, x0: 109.6, width: 100.0, text: '⑶ア　主位的請求' },
    ]);
    const blocks = core.documentBlocks([p1], new Map(), core.defaultRestoration);
    const texts = blocks.map((b) => b.parts.map((p) => p.text).join(''));
    assert.ok(texts.some((t) => t.includes('３⑴　一審被告国の控訴に基づき敗訴部分を取り消す。')), '３⑴ should join');
    assert.ok(texts.some((t) => t.includes('６⑴　訴訟承継により原判決主文第三項のうち別紙三一覧表記載の備考欄に承継による更正とある控訴人らについて次のとおり更正する。')), '６⑴ should join');
    assert.ok(texts.some((t) => t.includes('⑵　一審被告らは津島地区全域の放射線量を毎時０．２３μ㏜まで低下させよ。（請求２）')), '⑵ before ⑶ア should join');
  });

  test('T4: paragraphLayout joins numbered-disposition 2-line sub-item before outdented sibling', () => {
    const numbered = (l) => coreTypes.numberedRow.test(coreTypes.lineText(l));
    const p = buildPage(1, [
      { y: 120, x0: 170.2, width: 368.0, text: '⑴　前項の控訴人兼被控訴人らの一審被告東電に対す' },
      { y: 145, x0: 184.4, width: 208.0, text: 'るその余の請求をいずれも棄却する。' },
      { y: 170, x0: 158.5, width: 379.5, text: '２　一審被告東電の本件控訴に基づき変更する。' },
    ]);
    const [before, line, after] = p.lines;
    const pos = regions.paragraphLayout(line, before, after, 158.5, 538.2, 'numbered-disposition', 12, numbered, false);
    assert.equal(pos.paragraphStart, false, '2-line numbered-disposition item before outdented ２ must join');

    const notOutdented = buildPage(1, [
      { y: 120, x0: 170.2, width: 368.0, text: '⑴　前項の控訴人兼被控訴人らの一審被告東電に対す' },
      { y: 145, x0: 184.4, width: 208.0, text: 'るその余の請求をいずれも棄却する。' },
      { y: 170, x0: 175.0, width: 363.0, text: '２　次の別項目。' },
    ]);
    const [nb, nl, na] = notOutdented.lines;
    const neg = regions.paragraphLayout(nl, nb, na, 158.5, 538.2, 'numbered-disposition', 12, numbered, false);
    assert.equal(neg.paragraphStart, true, 'must not join when after.x0 >= before.x0 and not sameLeft');
  });

  test('T5: numberedDispositionWraps supports cross-page [⑴-⒇] family with >=2 siblings', () => {
    const makeFixture = (includeSecondSibling) => {
      const p1 = buildPage(1, [
        { kind: 'heading', y: 116, x0: 257.3, width: 84, text: '主　　文' },
        { y: 150, x0: 158.5, width: 210, text: '７　訴訟費用は、次のとおりとする。' },
        { y: 175.0, x0: 170.2, width: 368.0, text: '⑴　別紙三認容額等一覧表記載の棄却欄にある原告ら' },
        { y: 200.6, x0: 182.2, width: 220.0, text: 'の訴訟費用は原告らの負担とする。' },
        ...(includeSecondSibling
          ? [
              { y: 226.2, x0: 170.2, width: 368.0, text: '⑵　別紙三認容額等一覧表記載の一部認容欄にある原' },
              { y: 251.8, x0: 182.2, width: 220.0, text: '告らと国の間の費用は原告らの負担とする。' },
            ]
          : []),
      ]);
      const p2 = buildPage(2, [
        { y: 730.9, x0: 170.2, width: 368.0, text: '⑶　別紙三認容額等一覧表記載の一部認容欄にある一' },
        { y: 756.5, x0: 182.2, width: 356.0, text: '審原告らと東電との間の費用は同表記載の訴訟' },
      ]);
      const p3 = buildPage(3, [
        { y: 116.4, x0: 182.2, width: 356.0, text: '費用欄の割合を一審被告東電のその余をそれぞ' },
        { y: 142.0, x0: 182.2, width: 124.0, text: 'れ一審原告らの負担とする。' },
        { y: 167.7, x0: 158.5, width: 379.5, text: '８　この判決は、仮に執行することができる。' },
      ]);
      const pages = [p1, p2, p3];
      const namingRows = new Set();
      const numbered = (l) => coreTypes.numberedRow.test(coreTypes.lineText(l));
      const regs = regions.bodyRegions(pages, namingRows, numbered, new Map(), new Map());
      const wrapped = wraps.numberedDispositionWraps(pages, regs, numbered, namingRows, new Map());
      return { p3, wrapped };
    };

    const pos = makeFixture(true);
    assert.equal(pos.wrapped.has(pos.p3.lines[0]), true, 'p3 line 0 should join across page break');
    assert.equal(pos.wrapped.has(pos.p3.lines[1]), true, 'p3 line 1 should join across page break');

    const neg = makeFixture(false);
    assert.equal(neg.wrapped.has(neg.p3.lines[0]), false, 'must not join cross-page with only 1 sibling');
  });

  test('T6: terminalBeforePageParagraph joins short unfinished hanging heading before next-page numbered item', () => {
    const numbered = (l) => coreTypes.numberedRow.test(coreTypes.lineText(l));
    const makeCase = ({ nextX0 = 109.6, nextText = '⑵　一審被告東電の責任原因（争点４）', lineWidth = 122.3 } = {}) => {
      const p1 = buildPage(1, [
        { kind: 'heading', y: 116, x0: 257.3, width: 84, text: '主　文' },
        { y: 142, x0: 158.5, width: 120, text: '１　棄却する。' },
        { kind: 'heading', y: 180, x0: 257.3, width: 84, text: '事実及び理由' },
        { y: 210, x0: 85.1, width: 120, text: '第１　主張' },
      ]);
      const p2 = buildPage(2, [
        { y: 730.9, x0: 134.2, width: 404.2, text: '(ｵ)　国際放射線防護委員会の勧告に従った除染計画の策定義' },
        { y: 756.5, x0: 146.4, width: lineWidth, text: '務違反（争点３－５）' },
      ]);
      const p3 = buildPage(3, [
        { y: 116.4, x0: nextX0, width: 220.0, text: nextText },
      ]);
      const pages = [p1, p2, p3];
      const regs = regions.bodyRegions(pages, new Set(), numbered, new Map(), new Map());
      const successors = regions.physicalSuccessors(pages);
      const [before, line] = p2.lines;
      const next = successors.get(line);
      return wraps.terminalBeforePageParagraph(p2, before, line, next, regs.get(line), regs, numbered, successors);
    };

    assert.equal(makeCase(), true, 'short hanging heading before higher-level next-page ⑵ must join');
    assert.equal(makeCase({ nextX0: 146.4 }), false, 'must not join when next-page numbered row is deeper than before.x0 + 0.2*em');
    assert.equal(makeCase({ nextText: '本文行である。' }), false, 'must not join when next-page row is unnumbered');
    assert.equal(makeCase({ lineWidth: 384.0 }), false, 'must not join when hanging line reaches right margin');
  });
});

describe('Quoted numbered blocks and aligned front-matter columns', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const core = _m4;
  const coreTypes = _m5;
  const regions = _m7;
  const wraps = _m8;
  const em = 12;

  function buildPage(number, specs, { width = 595.3, height = 841.9, issues = [] } = {}) {
    const raws = [];
    const lines = [];
    for (let i = 0; i < specs.length; i++) {
      const s = specs[i];
      const h = s.height ?? em;
      const x0 = s.x0;
      const w = s.width ?? (s.text.length * h);
      let parts;
      if (s.parts) {
        parts = s.parts.map((p) => {
          if (p.origin === 'geometry') {
            return {
              text: p.text,
              underline: false,
              page: number,
              line: i + 1,
              origin: 'geometry',
              x0: p.x0,
              x1: p.x1,
            };
          }
          const rawIdx = raws.length;
          const pw = p.width ?? p.text.length * h;
          raws.push({
            text: p.text,
            x: p.x0,
            y: s.y,
            width: pw,
            height: h,
            dir: 'ltr',
            hasEOL: false,
            transform: [h, 0, 0, h, p.x0, s.y],
            fontName: s.fontName ?? 'f1',
          });
          return {
            text: p.text,
            underline: false,
            page: number,
            line: i + 1,
            origin: 'extracted',
            item: rawIdx,
            start: 0,
            end: p.text.length,
          };
        });
      } else {
        const rawIdx = raws.length;
        raws.push({
          text: s.text,
          x: x0,
          y: s.y,
          width: w,
          height: h,
          dir: 'ltr',
          hasEOL: true,
          transform: [h, 0, 0, h, x0, s.y],
          fontName: s.fontName ?? 'f1',
        });
        parts = [
          {
            text: s.text,
            underline: false,
            page: number,
            line: i + 1,
            origin: 'extracted',
            item: rawIdx,
            start: 0,
            end: s.text.length,
          },
        ];
      }
      lines.push({
        x0,
        x1: s.x1 ?? x0 + w,
        y: s.y,
        height: h,
        kind: s.kind ?? 'body',
        parts,
        bands: [],
      });
    }
    return { number, width, height, raw: raws, paths: [], lines, issues: [...issues] };
  }

  test('T1: sameLeft absorbs IEEE-754 rounding error at 0.2*em boundary', () => {
    const a = { x0: 146.42, height: 12 };
    const b = { x0: 148.82, height: 12 };
    assert.ok(b.x0 - a.x0 > 12 * 0.2, 'precondition: raw IEEE-754 diff exceeds 2.4');
    assert.equal(coreTypes.sameLeft(a, b), true, '148.82 - 146.42 must satisfy sameLeft');
    assert.equal(coreTypes.sameLeft(a, { x0: 148.83, height: 12 }), false, '2.41 must remain outside sameLeft');
  });

  test('T2: quotedNumbered and paragraphLayout join quoted/hanging continuation structures', () => {
    assert.equal(typeof regions.quotedNumbered, 'function', 'quotedNumbered must be exported');
    const numbered = (l) => coreTypes.numberedRow.test(coreTypes.lineText(l));

    const qLine = (text) => buildPage(1, [{ y: 100, x0: 100, width: 120, text }]).lines[0];
    assert.equal(regions.quotedNumbered(qLine('「ウ　株式会社ワンワールドは')), true);
    assert.equal(regions.quotedNumbered(qLine('「(6)　開発・発売')), true);
    assert.equal(regions.quotedNumbered(qLine('「３　違反となるか')), true);
    assert.equal(regions.quotedNumbered(qLine('「現在施設見学の調整が')), false);
    assert.equal(regions.quotedNumbered(qLine('ウ　株式会社ワンワールドは')), false);

    // Quoted numbered hanging 2-line heading before outdented numbered item
    const pQuoted = buildPage(1, [
      { y: 120, x0: 119.18, width: 390.82, text: '「(3)　一審原告による本件原告メール等の送信は本件代理店契約１８条１' },
      { y: 144, x0: 148.82, width: 159.17, text: '項の違反となるか（争点３）' },
      { y: 168, x0: 131.42, width: 378.58, text: '(4)　一審原告は本件代理店契約が終了する前に原告製品を製造しその販' },
    ]);
    const [qb, ql, qa] = pQuoted.lines;
    assert.equal(
      regions.paragraphLayout(ql, qb, qa, 85.1, 510.0, 'ordinary', 12, numbered, false).paragraphStart,
      false,
      'quotedNumbered 2-line item before outdented numbered item must join',
    );

    // Quoted numbered item followed by outdented numbered item
    const pOutdent = buildPage(1, [
      { y: 120, x0: 121.8, width: 388.2, text: '「３　一審原告による本件原告メール等の送信は本件契約１８条１項' },
      { y: 144, x0: 146.3, width: 150.0, text: 'の違反となるか（争点３）' },
      { y: 168, x0: 109.6, width: 300.0, text: '４　一審原告は契約終了前に製造を試みたか' },
    ]);
    const [ob, ol, oa] = pOutdent.lines;
    assert.equal(
      regions.paragraphLayout(ol, ob, oa, 85.1, 510.0, 'ordinary', 12, numbered, false).paragraphStart,
      false,
      'quotedNumbered 2-line item before outdented numbered item must join',
    );

    // Short hanging line ending with sentence before indented 「 quote (after.x0 > before.x0 + 0.2em)
    const pQuoteFollow = buildPage(1, [
      { y: 120, x0: 109.6, width: 400.4, text: '(3)　原判決７頁１２行目冒頭から同頁１６行目末尾までを次のとおり改め' },
      { y: 144, x0: 134.1, width: 24.0, text: 'る。' },
      { y: 168, x0: 121.8, width: 388.2, text: '「(2)　一審原告は見積りを依頼した会社から情報を取得した。' },
    ]);
    const [fb, fl, fa] = pQuoteFollow.lines;
    assert.equal(
      regions.paragraphLayout(fl, fb, fa, 85.1, 510.0, 'ordinary', 12, numbered, false).paragraphStart,
      false,
      'short hanging sentence end before 「 quote indented relative to before must join',
    );

    // Short hanging line before outdented parenthesized subheading
    const pSubhead = buildPage(1, [
      { y: 120, x0: 121.8, width: 388.2, text: '４　一審原告は本件代理店契約が終了する前に原告製品を製造しその販売' },
      { y: 144, x0: 134.1, width: 60.0, text: 'を試みたか' },
      { y: 168, x0: 109.6, width: 120.0, text: '（一審原告の主張）' },
    ]);
    const [sb, sl, sa] = pSubhead.lines;
    assert.equal(
      regions.paragraphLayout(sl, sb, sa, 85.1, 510.0, 'ordinary', 12, numbered, false).paragraphStart,
      false,
      'short hanging heading before outdented parenthesized subheading must join',
    );

    // afterReturnsToLine: (2) heading + 1em-indented full paragraph line returning to line.x0
    const pReturn = buildPage(1, [
      { y: 120, x0: 97.3, width: 412.7, text: '(2)　本件情報①に係る不正競争防止法２条１項８号に該当する不正競争の成' },
      { y: 144, x0: 121.8, width: 60.0, text: '否について' },
      { y: 168, x0: 134.1, width: 375.9, text: '本件情報①は秘密管理性が認められるか否かが問題となるところである。' },
    ]);
    const [rb, rl, ra] = pReturn.lines;
    assert.equal(
      regions.paragraphLayout(rl, rb, ra, 85.1, 510.0, 'ordinary', 12, numbered, false, false, true).paragraphStart,
      false,
      'afterReturnsToLine must join 2-line hanging heading before 1em-indented full paragraph',
    );

    // Negative controls
    assert.equal(
      regions.paragraphLayout(ql, qb, qa, 85.1, 510.0, 'numbered-disposition', 12, numbered, false).paragraphStart,
      true,
      'numbered-disposition must not treat quotedNumbered as hanging head',
    );
    const pNonNum = buildPage(1, [
      { y: 120, x0: 121.8, width: 388.2, text: '通常の本文行が右端まで連続している場合であって次行へ折り返' },
      { y: 144, x0: 134.1, width: 60.0, text: 'した行である。' },
      { y: 168, x0: 109.6, width: 120.0, text: '（一審原告の主張）' },
    ]);
    const [nb, nl, na] = pNonNum.lines;
    assert.equal(
      regions.paragraphLayout(nl, nb, na, 85.1, 510.0, 'ordinary', 12, numbered, false).paragraphStart,
      true,
      'non-numbered line before parenthesized subheading must not spuriously join',
    );
  });

  test('T3: completedWraps joins full sentence-ending line inside hanging numbered and quotedNumbered blocks', () => {
    const numbered = (l) => coreTypes.numberedRow.test(coreTypes.lineText(l));
    const makeCase = ({ withRegionIndent = true, headText = '(ｱ)　', plainNoHead = false } = {}) => {
      const p1 = buildPage(1, [
        { kind: 'heading', y: 100, x0: 257.3, width: 84, text: '理　　由' },
        { y: 130, x0: 85.1, width: 140, text: '第１　事案の概要' },
        ...(withRegionIndent
          ? [
              { y: 155, x0: 97.3, width: 412.7, text: '一審原告は、一審被告に対し、代理店契約に基づく請求として損害賠償' },
              { y: 180, x0: 85.1, width: 220.0, text: '等を求める本件訴えを提起した。' },
            ]
          : []),
        ...(plainNoHead
          ? [
              { y: 205, x0: 97.3, width: 412.7, text: '見出し番号を持たない通常の段落先頭行が右端まで満たされている場合' },
            ]
          : [
              { y: 205, x0: 85.1, width: 424.9, text: `${headText}ワンワールド社は被告製品を富士市に設置し運転を開始したと認めら` },
            ]),
        { y: 230, x0: 97.3, width: 412.7, text: 'れるが、その後過熱水蒸気発生装置にゆがみが生じて稼働が困難となり、' },
        { y: 255, x0: 97.3, width: 412.7, text: '担当者に点検と修理を依頼したものの十分な回答が得られないまま、' },
        { y: 280, x0: 97.3, width: 412.7, text: '複数回の確認にもかかわらず原因が特定されないまま故障状態が継続した。' },
        { y: 305, x0: 97.3, width: 220.0, text: 'そこで、拓進社は見に来てほしいと依頼した。' },
      ]);
      const regs = regions.bodyRegions([p1], new Set(), numbered, new Map(), new Map());
      const wrapped = wraps.completedWraps([p1], regs, numbered, new Set(), new Set(), new Map());
      return { p1, wrapped, lastLine: p1.lines.at(-1) };
    };

    const posNum = makeCase({ withRegionIndent: true, headText: '(ｱ)　' });
    assert.equal(posNum.wrapped.has(posNum.lastLine), true, 'hanging numbered block with regionIndent must join');

    const posQuoted = makeCase({ withRegionIndent: true, headText: '「ウ　' });
    assert.equal(posQuoted.wrapped.has(posQuoted.lastLine), true, 'hanging quotedNumbered block with regionIndent must join');

    const negNoIndent = makeCase({ withRegionIndent: false, headText: '(ｱ)　' });
    assert.equal(negNoIndent.wrapped.has(negNoIndent.lastLine), false, 'must not join without regionIndent');

    const negNoHead = makeCase({ withRegionIndent: true, plainNoHead: true });
    assert.equal(negNoHead.wrapped.has(negNoHead.lastLine), false, 'must not join without upstream hanging numbered head');
  });

  test('T4: localRun restores source-leading indent on ordinary body paragraphs while excluding judicial signatures', () => {
    const p = buildPage(1, [
      { kind: 'heading', y: 100, x0: 257.3, width: 84, text: '主　　文' },
      { y: 130, x0: 158.5, width: 120, text: '１　棄却する。' },
      { kind: 'heading', y: 170, x0: 257.3, width: 84, text: '事実及び理由' },
      { y: 200, x0: 85.1, width: 120, text: '第１　事案の概要' },
      { y: 225, x0: 85.1, width: 425.0, text: '本件は原告が被告に対して契約違反を理由とする損害賠償を求める事案で' },
      { y: 250, x0: 85.1, width: 100.0, text: 'ある。' },
      { y: 275, x0: 85.1, width: 120, text: '第２　争点' },
      { y: 300, x0: 109.6, width: 120.0, text: '（一審原告の主張）' },
      { y: 325, x0: 146.3, width: 180.0, text: '一審被告の主張事実は否認する。」' },
      // Judicial signature negative controls
      { y: 395, x0: 158.5, width: 140.0, text: '大津地方裁判所刑事部' },
      { y: 420, x0: 230.0, width: 140.0, text: '裁判官　甲野太郎' },
      { y: 445, x0: 230.0, width: 160.0, text: '裁判長裁判官　乙野次郎' },
    ]);
    const sourceLeading = new Map([
      [
        1,
        new Map([
          [9, { x0: 109.58, x1: 146.3, advances: [12.24, 12.24, 12.24] }],
          [10, { x0: 121.82, x1: 158.5, advances: [12.24, 12.24, 12.24] }],
          [11, { x0: 193.28, x1: 230.0, advances: [12.24, 12.24, 12.24] }],
          [12, { x0: 193.28, x1: 230.0, advances: [12.24, 12.24, 12.24] }],
        ]),
      ],
    ]);
    const blocks = core.documentBlocks([p], new Map(), core.defaultRestoration, sourceLeading);
    const texts = blocks.map((b) => b.parts.map((x) => x.text).join(''));
    const target = texts.find((t) => t.includes('一審被告の主張事実は否認する。」')) ?? '';
    assert.ok(target.startsWith('　　　　　一審被告の主張事実は否認する。」'), `expected 5 fullwidth spaces, got ${JSON.stringify(target)}`);

    // Negative control: verify judicial signature rows are NOT altered by localRun (no documentPlacement origin mismatch warning)
    assert.equal(p.issues.length, 0, `unexpected issues on signature rows: ${JSON.stringify(p.issues)}`);
    // Check specifically that a judicialRole row with localRun alone does not receive extra leading indent beyond normal handling
    const pSig = buildPage(1, [
      { kind: 'heading', y: 100, x0: 257.3, width: 84, text: '主　　文' },
      { y: 130, x0: 158.5, width: 120, text: '１　棄却する。' },
      { kind: 'heading', y: 170, x0: 257.3, width: 84, text: '理　　由' },
      { y: 200, x0: 85.1, width: 120, text: '第１　概要' },
      { y: 225, x0: 85.1, width: 425.0, text: 'あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめも' },
      { y: 250, x0: 85.1, width: 100.0, text: '終了。' },
      { y: 275, x0: 85.1, width: 120, text: '第２　結論' },
      { y: 325, x0: 146.3, width: 140.0, text: '大津地方裁判所刑事部' },
      { y: 350, x0: 207.5, width: 140.0, text: '裁判長裁判官　甲野太郎' },
    ]);
    const slSig = new Map([
      [
        1,
        new Map([
          [8, { x0: 109.58, x1: 146.3, advances: [12.24, 12.24, 12.24] }],
          [9, { x0: 170.78, x1: 207.5, advances: [12.24, 12.24, 12.24] }],
        ]),
      ],
    ]);
    const sigWithoutRun = core.documentBlocks(core.clonePagesForLayout([pSig]), new Map(), core.defaultRestoration, new Map())
      .map((b) => b.parts.map((x) => x.text).join(''));
    const sigWithRun = core.documentBlocks(core.clonePagesForLayout([pSig]), new Map(), core.defaultRestoration, slSig)
      .map((b) => b.parts.map((x) => x.text).join(''));
    assert.deepEqual(
      sigWithRun.filter((t) => /大津地方裁判所|裁判長裁判官/.test(t)),
      sigWithoutRun.filter((t) => /大津地方裁判所|裁判長裁判官/.test(t)),
      'localRun must not change indentation of court division / judicial signature rows',
    );
  });

  test('T5: alignedFrontMatterColumnParts aligns front-matter label/value gaps onto a common column grid', () => {
    assert.equal(typeof regions.frontMatterRows, 'function', 'frontMatterRows must be exported');
    const left = 158.66;
    const valueX = 367.03;
    const pitch = (valueX - left) / 17;
    const makeRow = (y, role, gapText, name) => {
      const roleEnd = left + role.length * pitch;
      return {
        y,
        x0: left,
        x1: valueX + name.length * pitch,
        height: 12,
        text: role + gapText + name,
        parts: [
          { origin: 'extracted', text: role, x0: left, width: role.length * pitch },
          { origin: 'geometry', text: gapText, x0: roleEnd, x1: valueX },
          { origin: 'extracted', text: name, x0: valueX, width: name.length * pitch },
        ],
      };
    };
    const makeFrontPage = ({ badValueX = false, singleLongRole = false } = {}) => {
      const rows = [
        makeRow(160, singleLongRole ? '控訴' : '控訴人兼被控訴人', '　'.repeat(singleLongRole ? 15 : 9), '株式会社甲'),
        makeRow(185, singleLongRole ? '同' : '同訴訟代理人弁護士', '　'.repeat(singleLongRole ? 16 : 8), '樽谷進'),
        makeRow(210, '同', '　'.repeat(16) + ' ', '樽谷徹'),
      ];
      if (badValueX) {
        rows[2].parts[1].x1 = valueX + 1.5;
        rows[2].parts[2].x0 = valueX + 1.5;
      }
      return buildPage(1, [
        { y: 60, x0: 85.1, width: 120, text: '令和６年（ネ）第１号' },
        { y: 85, x0: 85.1, width: 120, text: '控訴審事件' },
        { y: 120, x0: 257.3, width: 84, text: '判　　　決' },
        ...rows,
        { kind: 'heading', y: 260, x0: 257.3, width: 84, text: '主　　　文' },
        { y: 295, x0: 158.66, width: 120, text: '１　控訴を棄却する。' },
      ]);
    };

    const posPage = makeFrontPage();
    const mapped = wraps.distributedPartyParts(posPage);
    const targetRow = posPage.lines.find((l) => coreTypes.lineText(l).includes('樽谷徹'));
    assert.ok(targetRow && mapped.has(targetRow), 'misaligned 同 row must be normalized');
    assert.equal(mapped.get(targetRow)[1].text, '　'.repeat(16), 'expected exact 16 fullwidth spaces after 同');

    const negBadX = makeFrontPage({ badValueX: true });
    assert.equal(wraps.distributedPartyParts(negBadX).size, 0, 'inconsistent valueX must disable alignment');

    const negShortRoles = makeFrontPage({ singleLongRole: true });
    assert.equal(wraps.distributedPartyParts(negShortRoles).size, 0, 'fewer than 2 roles >=4 chars must disable alignment');
  });

  test('T6: multi-feature synthetic document preserves nonwhite text across masks 1, 3, and 7', () => {
    const makeDoc = () =>
      buildPage(1, [
        { kind: 'heading', y: 100, x0: 257.3, width: 84, text: '主　　文' },
        { y: 130, x0: 158.5, width: 120, text: '１　棄却する。' },
        { kind: 'heading', y: 170, x0: 257.3, width: 84, text: '事実及び理由' },
        { y: 200, x0: 85.1, width: 120, text: '第１　事案の概要' },
        { y: 225, x0: 121.8, width: 388.2, text: '「(6)　一審原告による廃プラスチックの熱分解油化・炭化再生資源回収装' },
        { y: 250, x0: 134.1, width: 100.0, text: '置の開発・発売' },
        { y: 275, x0: 109.6, width: 120.0, text: '（一審原告の主張）' },
        { y: 300, x0: 146.3, width: 180.0, text: '一審被告の主張事実は否認する。」' },
      ]);
    const sl = new Map([[1, new Map([[8, { x0: 109.58, x1: 146.3, advances: [12.24, 12.24, 12.24] }]])]]);
    const strip = (s) => s.replace(/\s/gu, '');
    const expectedNonwhite = strip(makeDoc().lines.map((l) => coreTypes.lineText(l)).join(''));
    for (const mask of [1, 3, 7]) {
      const restoration = { leading: !!(mask & 1), internal: !!(mask & 2), paragraph: !!(mask & 4) };
      const blocks = core.documentBlocks([makeDoc()], new Map(), restoration, sl);
      const joined = blocks.map((b) => b.parts.map((p) => p.text).join('')).join('');
      assert.equal(strip(joined), expectedNonwhite, `mask ${mask} must preserve nonwhite text`);
      if (!restoration.paragraph) {
        assert.ok(blocks.some((b) => b.parts.map((p) => p.text).join('') === '置の開発・発売'), `mask ${mask} must keep physical lines separate`);
      } else {
        assert.ok(blocks.some((b) => b.parts.map((p) => p.text).join('').includes('装置の開発・発売')), `mask ${mask} must join wrapped heading`);
      }
    }
    const noLead = core.documentBlocks([makeDoc()], new Map(), { leading: false, internal: true, paragraph: true }, sl);
    const deny = noLead.map((b) => b.parts.map((p) => p.text).join('')).find((t) => t.includes('否認する')) ?? '';
    assert.equal(deny.startsWith('一審被告'), true, 'leading=false must omit geometry leading spaces');
  });

  test('T7: afterReturnsToLine negative controls reject numbered, non-returning, and short after rows', () => {
    const numbered = (l) => coreTypes.numberedRow.test(coreTypes.lineText(l));
    const p = buildPage(1, [
      { y: 120, x0: 97.3, width: 412.7, text: '(2)　本件情報①に係る不正競争防止法２条１項８号に該当する不正競争の成' },
      { y: 144, x0: 121.8, width: 60.0, text: '否について' },
      { y: 168, x0: 134.1, width: 375.9, text: 'ア　番号付きの次行である。' },
    ]);
    const [b, l, a] = p.lines;
    // after is numbered
    assert.equal(
      regions.paragraphLayout(l, b, a, 85.1, 510.0, 'ordinary', 12, numbered, false, false, true).paragraphStart,
      true,
      'numbered after row must not trigger afterReturnsToLine',
    );
    // after is not numbered, but afterReturnsToLine is false
    const pUnnum = buildPage(1, [
      { y: 120, x0: 97.3, width: 412.7, text: '(2)　本件情報①に係る不正競争防止法２条１項８号に該当する不正競争の成' },
      { y: 144, x0: 121.8, width: 60.0, text: '否について' },
      { y: 168, x0: 134.1, width: 375.9, text: '本件情報①は秘密管理性が認められるか否かが問題となるところである。' },
    ]);
    const [ub, ul, ua] = pUnnum.lines;
    assert.equal(
      regions.paragraphLayout(ul, ub, ua, 85.1, 510.0, 'ordinary', 12, numbered, false, false, false).paragraphStart,
      true,
      'must not join when afterReturnsToLine is false',
    );
    // after is short
    const pShort = buildPage(1, [
      { y: 120, x0: 97.3, width: 412.7, text: '(2)　本件情報①に係る不正競争防止法２条１項８号に該当する不正競争の成' },
      { y: 144, x0: 121.8, width: 60.0, text: '否について' },
      { y: 168, x0: 134.1, width: 120.0, text: '短い行。' },
    ]);
    const [sb, sl, sa] = pShort.lines;
    assert.equal(
      regions.paragraphLayout(sl, sb, sa, 85.1, 510.0, 'ordinary', 12, numbered, false, false, true).paragraphStart,
      true,
      'short after row must not trigger afterReturnsToLine',
    );
  });
});

describe('Quoted indented and cross-page hanging headings', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const core = _m4;
  const coreTypes = _m5;
  const regions = _m7;
  const em = 12;

  function buildPage(number, specs, { width = 595.3, height = 841.9, issues = [] } = {}) {
    const raws = [];
    const lines = [];
    for (let i = 0; i < specs.length; i++) {
      const s = specs[i];
      const h = s.height ?? em;
      const x0 = s.x0;
      const w = s.width ?? s.text.length * h;
      const rawIdx = raws.length;
      raws.push({
        text: s.text,
        x: x0,
        y: s.y,
        width: w,
        height: h,
        dir: 'ltr',
        hasEOL: true,
        transform: [h, 0, 0, h, x0, s.y],
        fontName: s.fontName ?? 'f1',
      });
      lines.push({
        x0,
        x1: s.x1 ?? x0 + w,
        y: s.y,
        height: h,
        kind: s.kind ?? 'body',
        parts: [
          {
            text: s.text,
            underline: false,
            page: number,
            line: i + 1,
            origin: 'extracted',
            item: rawIdx,
            start: 0,
            end: s.text.length,
          },
        ],
        bands: [],
      });
    }
    return { number, width, height, raw: raws, paths: [], lines, issues: [...issues] };
  }

  test('T1: quotedIndented predicate and hanging quoted-paragraph wrap conditions', () => {
    assert.equal(typeof regions.quotedIndented, 'function', 'quotedIndented must be exported');
    const numbered = (l) => coreTypes.numberedRow.test(coreTypes.lineText(l));
    const lineOf = (text) => buildPage(1, [{ y: 100, x0: 100, width: 120, text }]).lines[0];

    assert.equal(regions.quotedIndented(lineOf('「　一審被告は、本件各情報が')), true);
    assert.equal(regions.quotedIndented(lineOf('『　引用段落である')), true);
    assert.equal(regions.quotedIndented(lineOf('「ウ　株式会社ワンワールドは')), false);
    assert.equal(regions.quotedIndented(lineOf('「現在施設見学の調整が')), false);
    assert.equal(regions.quotedIndented(lineOf('一審被告は、本件各情報が')), false);

    const p = buildPage(1, [
      { y: 218.78, x0: 109.46, x1: 538.15, text: '「　一審被告は、本件各情報が本件代理店契約２４条の秘密保持義務の対象と' },
      { y: 244.49, x0: 121.10, x1: 218.78, text: 'なる旨主張する。' },
      { y: 270.05, x0: 133.46, x1: 537.84, text: 'しかし、本件代理店契約２４条によれば、一審原告が漏洩ないし第三者へ' },
    ]);
    const [before, line, after] = p.lines;
    assert.equal(
      regions.paragraphLayout(line, before, after, 85.1, 538.5, 'ordinary', 12, numbered, false, false, true).paragraphStart,
      false,
      'ordinary-body quotedIndented hanging line with afterReturnsToLine must join',
    );

    // Negative controls
    assert.equal(
      regions.paragraphLayout(line, before, after, 85.1, 538.5, 'numbered-disposition', 12, numbered, false, false, true).paragraphStart,
      true,
      'numbered-disposition must not treat quotedIndented as hanging head',
    );
    const pWideShift = buildPage(1, [
      { y: 218.78, x0: 109.46, x1: 538.15, text: '「　一審被告は、本件各情報が本件代理店契約２４条の秘密保持義務の対象と' },
      { y: 244.49, x0: 133.46, x1: 231.14, text: 'なる旨主張する。' },
      { y: 270.05, x0: 145.46, x1: 537.84, text: 'しかし、本件代理店契約２４条によれば、一審原告が漏洩ないし第三者へ' },
    ]);
    const [wb, wl, wa] = pWideShift.lines;
    assert.equal(
      regions.paragraphLayout(wl, wb, wa, 85.1, 538.5, 'ordinary', 12, numbered, false, false, true).paragraphStart,
      true,
      'quotedIndented with shift > 1.5*em must not join',
    );
    assert.equal(
      regions.paragraphLayout(line, before, after, 85.1, 538.5, 'ordinary', 12, numbered, false, false, false).paragraphStart,
      true,
      'quotedIndented without sameLeft or afterReturnsToLine must not join',
    );
  });

  test('T2: unfinished 2-line numbered hanging heading joins before half-indented numbered sub-item', () => {
    const numbered = (l) => coreTypes.numberedRow.test(coreTypes.lineText(l));
    const p2 = buildPage(1, [
      { y: 141.98, x0: 99.26, x1: 538.48, text: '２　一審原告による一審被告の営業秘密の使用による不正競争（不正競争防止' },
      { y: 167.66, x0: 113.42, x1: 395.13, text: '法２条１項７号、８号）の成否（争点２）について' },
      { y: 193.22, x0: 106.46, x1: 433.89, text: '(1)　 時機に後れた攻撃防御方法であるとの申立てについて' },
    ]);
    const [b2, l2, a2] = p2.lines;
    assert.equal(
      regions.paragraphLayout(l2, b2, a2, 85.1, 538.8, 'ordinary', 12, numbered, false).paragraphStart,
      false,
      '争点２ unfinished 2-line heading before half-indented (1) must join',
    );

    const p3 = buildPage(1, [
      { y: 654.10, x0: 99.26, x1: 538.56, text: '３　一審原告による本件原告メール等の送信は本件代理店契約１８条１項の違' },
      { y: 679.66, x0: 113.42, x1: 284.81, text: '反となるか（争点３）について' },
      { y: 705.36, x0: 106.46, x1: 538.78, text: '(1)　 本件原告メールは、被告製品の製造元であるワンワールド社は故障した' },
    ]);
    const [b3, l3, a3] = p3.lines;
    assert.equal(
      regions.paragraphLayout(l3, b3, a3, 85.1, 538.8, 'ordinary', 12, numbered, false).paragraphStart,
      false,
      '争点３ unfinished 2-line heading before half-indented (1) must join',
    );

    // Negative controls
    const pEnded = buildPage(1, [
      { y: 141.98, x0: 99.26, x1: 538.48, text: '２　一審原告による主張の要約について確認すると次のとおり認められ' },
      { y: 167.66, x0: 113.42, x1: 233.42, text: 'ると判断された。' },
      { y: 193.22, x0: 106.46, x1: 433.89, text: '(1)　 時機に後れた攻撃防御方法であるとの申立てについて' },
    ]);
    const [eb, el, ea] = pEnded.lines;
    assert.equal(
      regions.paragraphLayout(el, eb, ea, 85.1, 538.8, 'ordinary', 12, numbered, false).paragraphStart,
      true,
      'sentence-ending line before (1) must not join via unfinished heading rule',
    );

    const pFull = buildPage(1, [
      { y: 141.98, x0: 99.26, x1: 538.48, text: '２　一審原告による一審被告の営業秘密の使用による不正競争防止法違反' },
      { y: 167.66, x0: 113.42, x1: 535.0, text: '法２条１項７号、８号）の成否（争点２）に関する主張の整理について' },
      { y: 193.22, x0: 106.46, x1: 433.89, text: '(1)　 時機に後れた攻撃防御方法であるとの申立てについて' },
    ]);
    const [fb, fl, fa] = pFull.lines;
    assert.equal(
      regions.paragraphLayout(fl, fb, fa, 85.1, 538.8, 'ordinary', 12, numbered, false).paragraphStart,
      true,
      'full-width second line must not trigger short unfinished heading rule',
    );

    const pUnnumAfter = buildPage(1, [
      { y: 141.98, x0: 99.26, x1: 538.48, text: '２　一審原告による一審被告の営業秘密の使用による不正競争（不正競争防止' },
      { y: 167.66, x0: 113.42, x1: 395.13, text: '法２条１項７号、８号）の成否（争点２）について' },
      { y: 193.22, x0: 106.46, x1: 433.89, text: '時機に後れた攻撃防御方法であるとの申立てについて' },
    ]);
    const [ub, ul, ua] = pUnnumAfter.lines;
    assert.equal(
      regions.paragraphLayout(ul, ub, ua, 85.1, 538.8, 'ordinary', 12, numbered, false).paragraphStart,
      true,
      'unnumbered after row must not trigger rule',
    );

    assert.equal(
      regions.paragraphLayout(l2, b2, a2, 85.1, 538.8, 'numbered-disposition', 12, numbered, false).paragraphStart,
      true,
      'numbered-disposition must not trigger ordinary-body rule',
    );
  });

  test('T3: cross-page ordinaryPageWraps joins hanging heading via afterReturnsToLine', () => {
    const numbered = (l) => coreTypes.numberedRow.test(coreTypes.lineText(l));
    const runCase = ({ next2X0 = 113.42, next1Text = '原判決１０頁１行目冒頭から同頁９行目末尾までを次のとおり改めるほか', next1X1 = 538.56, withSourceLeading = false } = {}) => {
      const p1 = buildPage(1, [
        { kind: 'heading', y: 116, x0: 257.3, width: 84, text: '事実及び理由' },
        { y: 730.92, x0: 85.10, x1: 206.54, text: '第３　当裁判所の判断' },
        { y: 756.48, x0: 99.26, x1: 538.47, text: '１　本件各契約に基づく一審原告の秘密保持義務違反等の有無（争点１）につ' },
      ]);
      const p2 = buildPage(2, [
        { y: 116.42, x0: 113.42, x1: 137.66, text: 'いて' },
        { y: 141.98, x0: 125.90, x1: next1X1, text: next1Text },
        { y: 167.66, x0: next2X0, x1: 538.50, text: 'は、原判決「事実及び理由」第４の１に記載のとおりであるからこれを引用する。' },
      ]);
      const pages = [p1, p2];
      const regs = regions.bodyRegions(pages, new Set(), numbered, new Map(), new Map());
      const successors = regions.physicalSuccessors(pages);
      const sl = withSourceLeading ? new Map([[2, new Map([[1, { x0: 85.10, x1: 113.42, advances: [12, 12] }]])]]) : new Map();
      const wraps = regions.ordinaryPageWraps(pages, successors, new Set(), regs, numbered, sl, new Set(), true);
      return { src: p1.lines[2], dst: p2.lines[0], wraps };
    };

    const pos = runCase();
    assert.equal(pos.wraps.get(pos.src)?.line, pos.dst, 'cross-page １…につ -> いて must wrap');

    const negNoReturn = runCase({ next2X0: 125.90 });
    assert.equal(negNoReturn.wraps.has(negNoReturn.src), false, 'must not wrap when third line does not return to line.x0');

    const negNumbered = runCase({ next1Text: '(1)　原判決１０頁１行目冒頭から同頁９行目末尾までを次のとおり改める' });
    assert.equal(negNumbered.wraps.has(negNumbered.src), false, 'must not wrap when after row is numbered');

    const negShort = runCase({ next1X1: 280.0 });
    assert.equal(negShort.wraps.has(negShort.src), false, 'must not wrap when after row is short');

    const negLeading = runCase({ withSourceLeading: true });
    assert.equal(negLeading.wraps.has(negLeading.src), false, 'must not wrap when P2 top line has printed sourceLeading');
  });

  test('T4: multi-page documentBlocks restores all four R246 patterns across masks 1, 3, 7 and leading=false', () => {
    const makePages = () => [
      buildPage(1, [
        { kind: 'heading', y: 100, x0: 257.3, width: 84, text: '主　　文' },
        { y: 130, x0: 158.5, width: 120, text: '１　控訴を棄却する。' },
        { kind: 'heading', y: 170, x0: 257.3, width: 84, text: '事実及び理由' },
        { y: 200, x0: 85.10, width: 120, text: '第１　事案の概要' },
        { y: 225, x0: 85.10, x1: 538.50, text: '本件は原告が被告に対して代理店契約に基づく返還を求める事案である。' },
        { y: 730.92, x0: 85.10, x1: 206.54, text: '第３　当裁判所の判断' },
        { y: 756.48, x0: 99.26, x1: 538.47, text: '１　本件各契約に基づく一審原告の秘密保持義務違反等の有無（争点１）につ' },
      ]),
      buildPage(2, [
        { y: 116.42, x0: 113.42, x1: 137.66, text: 'いて' },
        { y: 141.98, x0: 125.90, x1: 538.56, text: '原判決１０頁１行目冒頭から同頁９行目末尾までを次のとおり改めるほか' },
        { y: 167.66, x0: 113.42, x1: 538.50, text: 'は、原判決に記載のとおりであるからこれを引用する。' },
        { y: 193.22, x0: 109.46, x1: 538.15, text: '「　一審被告は、本件各情報が本件代理店契約２４条の秘密保持義務の対象と' },
        { y: 218.78, x0: 121.10, x1: 218.78, text: 'なる旨主張する。' },
        { y: 244.49, x0: 133.46, x1: 537.84, text: 'しかし、本件代理店契約２４条によれば、一審原告が漏洩ないし第三者へ' },
        { y: 270.05, x0: 121.22, x1: 538.08, text: 'の提供をしてはならないとされているのは取引において取得した情報である。' },
        { y: 295.61, x0: 99.26, x1: 538.48, text: '２　一審原告による一審被告の営業秘密の使用による不正競争（不正競争防止' },
        { y: 321.29, x0: 113.42, x1: 395.13, text: '法２条１項７号、８号）の成否（争点２）について' },
        { y: 346.85, x0: 106.46, x1: 433.89, text: '(1)　 時機に後れた攻撃防御方法であるとの申立てについて' },
        { y: 372.41, x0: 99.26, x1: 538.56, text: '３　一審原告による本件原告メール等の送信は本件代理店契約１８条１項の違' },
        { y: 398.11, x0: 113.42, x1: 284.81, text: '反となるか（争点３）について' },
        { y: 423.67, x0: 106.46, x1: 538.78, text: '(1)　 本件原告メールは、被告製品の製造元に関するものである。' },
      ]),
    ];

    const strip = (s) => s.replace(/\s/gu, '');
    const expectedNonwhite = strip(makePages().flatMap((p) => p.lines.map((l) => coreTypes.lineText(l))).join(''));
    for (const mask of [1, 3, 7]) {
      const restoration = { leading: !!(mask & 1), internal: !!(mask & 2), paragraph: !!(mask & 4) };
      const blocks = core.documentBlocks(makePages(), new Map(), restoration);
      const texts = blocks.map((b) => b.parts.map((p) => p.text).join(''));
      assert.equal(strip(texts.join('')), expectedNonwhite, `mask ${mask} must preserve nonwhite text`);
      if (mask === 7) {
        assert.ok(texts.includes('\u3000１　本件各契約に基づく一審原告の秘密保持義務違反等の有無（争点１）について'), `mask 7 item 1 missing: ${JSON.stringify(texts)}`);
        assert.ok(texts.includes('\u3000\u3000「　一審被告は、本件各情報が本件代理店契約２４条の秘密保持義務の対象となる旨主張する。'), `mask 7 quote missing/unindented: ${JSON.stringify(texts)}`);
        assert.ok(texts.includes('\u3000２　一審原告による一審被告の営業秘密の使用による不正競争（不正競争防止法２条１項７号、８号）の成否（争点２）について'), `mask 7 item 2 missing: ${JSON.stringify(texts)}`);
        assert.ok(texts.includes('\u3000３　一審原告による本件原告メール等の送信は本件代理店契約１８条１項の違反となるか（争点３）について'), `mask 7 item 3 missing: ${JSON.stringify(texts)}`);
      } else {
        assert.ok(texts.some((t) => t.endsWith('いて') && t === 'いて'), `mask ${mask} must keep physical line separate`);
      }
    }

    const noLead = core.documentBlocks(makePages(), new Map(), { leading: false, internal: true, paragraph: true });
    const noLeadTexts = noLead.map((b) => b.parts.map((p) => p.text).join(''));
    assert.ok(
      noLeadTexts.includes('「　一審被告は、本件各情報が本件代理店契約２４条の秘密保持義務の対象となる旨主張する。'),
      'leading=false must omit geometry spaces on hanging quote',
    );
  });

  test('T5: multi-line quotedIndented with sameLeft continuation joins and negative control avoids unshifted start', () => {
    const makeMultiQuote = () => [
      buildPage(1, [
        { kind: 'heading', y: 100, x0: 257.3, width: 84, text: '主　　文' },
        { y: 130, x0: 158.5, width: 120, text: '１　棄却する。' },
        { kind: 'heading', y: 170, x0: 257.3, width: 84, text: '事実及び理由' },
        { y: 200, x0: 85.10, width: 120, text: '第１　概要' },
        { y: 225, x0: 85.10, width: 120, text: '第２　判断' },
        { y: 255, x0: 109.46, x1: 538.15, text: '「　引用段落の１行目が右端まで続き、２行目以降に折り返されて記述され' },
        { y: 280, x0: 121.10, x1: 538.20, text: 'ている内容であり、さらに３行目まで同じ左端位置で継続して段落が構成さ' },
        { y: 305, x0: 121.10, x1: 240.00, text: 'れているものである。」' },
      ]),
    ];
    const texts = core.documentBlocks(makeMultiQuote(), new Map(), core.defaultRestoration)
      .map((b) => b.parts.map((p) => p.text).join(''));
    assert.ok(
      texts.includes('\u3000\u3000「　引用段落の１行目が右端まで続き、２行目以降に折り返されて記述されている内容であり、さらに３行目まで同じ左端位置で継続して段落が構成されているものである。」'),
      `multi-line hanging quote should join and indent: ${JSON.stringify(texts)}`,
    );

    // Negative control: at 4*em (> 3.15*em, so layout.indentText is null), an unshifted next line must NOT trigger quotedHangingStart
    const unshifted = [
      buildPage(1, [
        { kind: 'heading', y: 100, x0: 257.3, width: 84, text: '主　　文' },
        { y: 130, x0: 158.5, width: 120, text: '１　棄却する。' },
        { kind: 'heading', y: 170, x0: 257.3, width: 84, text: '事実及び理由' },
        { y: 200, x0: 85.10, width: 120, text: '第１　概要' },
        { y: 225, x0: 85.10, width: 120, text: '第２　判断' },
        { y: 255, x0: 133.10, x1: 538.15, text: '「　引用行であるが次行が右へ折り返されていないためぶら下げではない。' },
        { y: 280, x0: 133.10, x1: 260.00, text: '同じ左端から始まる行。' },
      ]),
    ];
    const negTexts = core.documentBlocks(unshifted, new Map(), core.defaultRestoration)
      .map((b) => b.parts.map((p) => p.text).join(''));
    const target = negTexts.find((t) => t.includes('引用行であるが')) ?? '';
    assert.equal(target.startsWith('「　'), true, `unshifted quoted line must not receive quotedHangingStart indent, got ${JSON.stringify(target)}`);
  });

  test('T6: cross-page hanging (ｱ) heading joins via afterReturnsToLine and rejects full-width after row', () => {
    const numbered = (l) => coreTypes.numberedRow.test(coreTypes.lineText(l));
    const runCase = (p2TopX1) => {
      const p1 = buildPage(1, [
        { kind: 'heading', y: 116, x0: 257.3, width: 84, text: '事実及び理由' },
        { y: 756.48, x0: 134.18, x1: 538.50, text: '(ｱ)　本件記事１の掲載による被告Ｃの本件主張書面案の著作権侵害（本' },
      ]);
      const p2 = buildPage(2, [
        { y: 116.42, x0: 146.42, x1: p2TopX1, text: '訴請求⑴ア）' },
        { y: 141.98, x0: 158.66, x1: 538.56, text: '証拠及び弁論の全趣旨によれば、被告Ｃは本件主張書面案を作成したことが' },
        { y: 167.66, x0: 146.42, x1: 360.00, text: '認められ、これを掲載した経緯は次のとおりである。' },
      ]);
      const pages = [p1, p2];
      const regs = regions.bodyRegions(pages, new Set(), numbered, new Map(), new Map());
      const successors = regions.physicalSuccessors(pages);
      const wraps = regions.ordinaryPageWraps(pages, successors, new Set(), regs, numbered, new Map(), new Set(), true);
      return { src: p1.lines[1], dst: p2.lines[0], wraps };
    };

    const pos = runCase(240.0);
    assert.equal(pos.wraps.get(pos.src)?.line, pos.dst, 'short cross-page (ｱ) heading must wrap');

    const negFull = runCase(538.0);
    assert.equal(negFull.wraps.has(negFull.src), false, 'full-width P2 top line must not trigger afterReturnsToLine wrap');
  });
});
