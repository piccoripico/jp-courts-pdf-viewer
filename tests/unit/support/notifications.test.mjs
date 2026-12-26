import { describe } from 'node:test';
import * as _m0 from 'node:test';
import * as _m1 from 'node:assert/strict';
import * as _m2 from 'node:fs';
import * as _m3 from '../../../extension/js/support/messages.js';
import * as _m4 from '../../../extension/js/pdf/paths.js';
import * as _m5 from '../../../extension/js/support/support.js';

describe('Nine notification groups and grid suppression contract', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const { readFileSync } = _m2;
  const messages = _m3;
  const paths = _m4;
  const support = _m5;
  const gridIssue='罫線付きの表・格子構造: 行列関係未解決';
  const page=(number,issues=[],extra={})=>({number,width:100,height:100,raw:[],lines:[],paths:[],issues,...extra});
  const groups=(pages,items=[],covered=new Set())=>messages.warningGroups(pages,items,covered);
  const kinds=(...args)=>groups(...args).map(({kind})=>kind);
  const table={xs:[10,40,70],ys:[10,30,50],rows:[[[ ],[ ]],[[ ],[ ]]],boundarySpaces:[],marksResolved:true,literalRows:[[[],[]],[[],[]]]};
  const projected=(number,index=0,reference=false,source='physical')=>({kind:'table',page:number,source,index,reference,rows:[]});
  const expected=[
   ['画像','文字・記号・図などが画像として記録されています。画像内の文字はテキストに変換されません。該当ページのページ画像も表示します。'],
   ['文字抽出なし','このページから文字を抽出できませんでした。'],
   ['文字','抽出結果に置換文字（\uFFFD）が含まれているか、フォントの読み込みエラーが発生しています。元の文字と異なるか、文字が欠落している可能性があります。'],
   ['空白・字下げ','空白や字下げの量を確定できない箇所があります。'],
   ['改行','単語の途中の折返しか、語の区切りかを判定できないため、原本の改行を残した箇所があります。'],
   ['読み順','文字の重なりや段組みの可能性などにより、読み順を確定できない箇所があります。'],
   ['線引き','原本の下線の範囲を確定できない箇所があります。'],
   ['表・罫線','表や罫線の構造を確定できない箇所があります。元のPDFでご確認ください。'],
   ['その他の描画・配置','未対応の描画形式などにより、原本の配置を確認できない箇所があります。']
  ];
  test('R080 approved exact nine groups, order and source evidence',()=>{
   const p=page(3,['画像描画を含むページ: 原本頁画像を保持、頁内構造の復元は未確認','抽出テキストなし: 画像PDF/OCR対象外の可能性','抽出項目2: Unicode置換文字','行1: 抽出空白の幅が未解決','行2: 英数文字の行境界未解決','抽出項目1: 非横書き又は不正な座標','行4: 下線の文字境界に未解決箇所',gridIssue,'未対応の描画パス形式']);
   const before=structuredClone(p);assert.deepEqual(groups([p]),expected.map(([kind,message])=>({kind,message,pages:[3]})));assert.deepEqual(p,before);
  });
  test('R080 every known issue maps to its actual category; unknown is not lost',()=>{
   const cases=[['行3: 記名欄の空白量が未解決','空白・字下げ'],['行3: 字下げの空白量が未解決','空白・字下げ'],['行2: 文字間の空白量が未解決','空白・字下げ'],['行2: 文字項目の重複・読み順未解決','読み順'],['複数段・表の可能性: 読み順未解決','読み順'],['描画解像度が3画素/pt未満: 下線精度未確認','線引き'],['行1: 独立描画パスと画素帯の不一致（下線未解決）','線引き'],['透過グループ・注釈の独立パス解析は対象外','その他の描画・配置'],['描画状態の終端が未解決','その他の描画・配置'],['テキスト項目以外の構造が存在します: 抽出原文の照合が必要','その他の描画・配置'],['unknown','その他の描画・配置']];
   for(const [issue,kind] of cases)assert.deepEqual(kinds([page(1,[issue])]),[kind],issue);
  });
  test('R080 range deduplication, blank and normal old/variant character',()=>{
   const pages=[page(7,['抽出項目1: Unicode置換文字']),page(3,['抽出項目1: Unicode置換文字','抽出項目2: Unicode置換文字','行2: 英数文字の行境界未解決']),page(2,['抽出項目4: Unicode置換文字']),page(4,[],{blank:true}),page(5,[],{raw:[{text:'兎梗汲'}]})];
   const g=groups(pages);assert.deepEqual(g.map(x=>[x.kind,x.pages]),[['文字',[2,3,7]],['改行',[3]]]);assert.equal(messages.pageRanges(g[0].pages),'2–3、7');assert.deepEqual(groups([pages[3],pages[4]]),[]);
  });
  test('R080 exact full grid proof + every strict projection suppresses only the grid issue',()=>{
   const p=page(1,[gridIssue,'行2: 英数文字の行境界未解決'],{physicalTables:[table]});const before=structuredClone(p);
   assert.deepEqual(kinds([p],[projected(1)],new Set([1])),['改行']);assert.deepEqual(p,before);
  });
  test('R080 missing proof, unprojected, reference, preview, duplicate, and missing candidate remain notified',()=>{
   const p=page(1,[gridIssue],{physicalTables:[table]});const covered=new Set([1]);
   for(const [pages,items,proof] of [ [[p],[projected(1)],new Set()],[[p],[],covered],[[p],[projected(1,0,true)],covered],[[p],[projected(1),projected(1)],covered],[[{...p,physicalTables:[table,table]}],[projected(1)],covered],[[{...p,tablePreview:true}],[projected(1)],covered],[[{...p,referenceTables:[table]}],[projected(1)],covered],[[page(1,[],{referenceTables:[table]})],[projected(1,0,true,'reference')],new Set()],[[page(1,[],{tablePreview:true})],[],new Set()],[[page(1,[],{physicalTables:[table]})],[],new Set()] ])assert.ok(kinds(pages,items,proof).includes('表・罫線'));
  });
  const rail=(horizontal,axis,start,end)=>({horizontal,axis,start,end});
  const railsFor=t=>[...t.ys.map(y=>rail(true,y,t.xs[0],t.xs.at(-1))),...t.xs.map(x=>rail(false,x,t.ys[0],t.ys.at(-1)))];
  test('R080 all detected rail components must be covered, not just the complete tables',()=>{
   const complete=railsFor(table);assert.equal(paths.allGridComponentsCovered(complete,[table]),true);
   const other={...table,xs:[100,130,160],ys:[100,120,140]},independent=railsFor(other);
   assert.equal(paths.allGridComponentsCovered([...complete,...independent],[table,other]),true);
   assert.equal(paths.allGridComponentsCovered([...complete,...independent],[table]),false);
   assert.equal(paths.allGridComponentsCovered([...complete,...independent.slice(1)],[table]),false);
   assert.equal(paths.allGridComponentsCovered([...complete,rail(true,30,70,90),rail(false,90,10,50),rail(true,10,70,90),rail(true,50,70,90)],[table]),false);
   assert.equal(paths.allGridComponentsCovered([...complete,rail(true,90,12,40)],[table]),true);
   assert.equal(paths.allGridComponentsCovered(complete,[]),false);assert.equal(paths.allGridComponentsCovered(complete,[table,table]),false);
  });
  test('R080 app-owned page wording, existing About note and operation notifications',()=>{
   assert.equal(messages.failureMessage('pdf-page',3),'原本の3ページを処理できませんでした。裁判所Webの元のPDFを確認してください。');
   assert.equal(support.groupHeading('参照判例集（抽出）').label,'この判例が参照している判例集の巻号頁');
   assert.equal(support.fieldValue('事件情報','判例集掲載: a').name,'判例集等巻・号・頁');
   const read=p=>readFileSync(new URL('../../../'+p,import.meta.url),'utf8');
   assert.doesNotMatch(read('src/viewer.ts'),/頁/u);assert.match(read('extension/viewer.html'),/情報の正確性については、必要に応じて元のPDFや出典をご確認ください。/u);
   assert.equal(messages.messages.copy,'コピーしました。');assert.equal(messages.messages.save,'保存を開始しました。');
  });
  test('R080 all-color joined axis uses the existing grid contact proof, not exact float equality',()=>{
   const complete=railsFor(table),background=rail(true,29.7,10,70);
   assert.equal(paths.allGridComponentsCovered([...complete,background],[table]),true);
   assert.equal(paths.allGridComponentsCovered([...complete,rail(true,29.4,10,70)],[table]),false);
  });
});
