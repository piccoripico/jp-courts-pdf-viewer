import { describe } from 'node:test';
import * as _m0 from 'node:test';
import * as _m1 from 'node:assert/strict';
import * as _m2 from 'node:fs';
import * as _m3 from '../../../extension/js/support/support.js';
import * as _m4 from 'node:zlib';
import * as _m5 from '../../helpers/read_shard.mjs';
import * as _m6 from 'node:path';
import * as _m7 from '../../../extension/js/layout/core.js';
import * as _m8 from '../../../extension/js/layout/layout-regions.js';
import * as _m9 from 'node:vm';

describe('Expanded record validation and secondary links', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const { readFileSync } = _m2;
  const h=readFileSync(new URL('../../../extension/viewer.html',import.meta.url),'utf8');
  const support=()=>import('../../../extension/js/support/support.js');
  test('one save menu contains all copy and save formats',()=>{
   assert.ok(!h.includes('id="copy-menu"'));
   const menu=h.match(/<details[^>]+id="save-menu"[\s\S]*?<\/details>/)?.[0];assert.ok(menu);
   assert.equal([...menu.matchAll(/data-copy=/g)].length,5);assert.equal([...menu.matchAll(/data-save=/g)].length,5);
  });
  test('alias data is separate and exact ID/source only',async()=>{
   const {nicknameRecord}=await support();const source='https://www.courts.go.jp/assets/hanrei/hanrei-pdf-95223.pdf';
   const r={source,number:'C令和5あ237',names:[{label:'通称',url:'https://ja.wikipedia.org/wiki/%E9%80%9A%E7%A7%B0'}]};
   assert.deepEqual(nicknameRecord({'95223':r},'95223'),r);assert.equal(nicknameRecord({},'95223'),null);
   assert.throws(()=>nicknameRecord({'95223':{...r,source:'https://evil.invalid/'}},'95223'));
   assert.throws(()=>nicknameRecord({'95223':{...r,names:[{label:'通称',url:'javascript:alert(1)'}]}},'95223'));
  });
  test('expanded records validate typed anchor and reject invalid values',async()=>{
   const {caseRecord}=await support();const source='https://www.courts.go.jp/assets/hanrei/hanrei-pdf-95223.pdf';
   const row={source,groups:[{title:'争点・判断（機械抽出）',items:[{label:'争点',anchor:{property:'judgmentStart',text:'裁判所の判断を示す'}}]}]};
   assert.equal(caseRecord({'95223':row},'95223'),row);
   assert.throws(()=>caseRecord({'95223':{...row,groups:[{title:'x',items:[{label:'x',anchor:1}]}]}},'95223'));
  });
  test('secondary links only from approved reference domains',async()=>{
   const {caseRecord}=await support();const source='https://www.courts.go.jp/assets/hanrei/hanrei-pdf-95223.pdf';
   const record=url=>({'95223':{source,groups:[{title:'参照法令',items:[{id:'L/test',core:true,label:'刑法',references:[{label:'解説',url}]}]}]}});
   assert.ok(caseRecord(record('https://ja.wikibooks.org/wiki/%E5%88%91%E6%B3%95'),'95223'));
   assert.ok(caseRecord(record('https://patents.google.com/patent/JPS58214015'),'95223'));
   assert.throws(()=>caseRecord(record('https://ja.wikibooks.org.evil.invalid/wiki/a'),'95223'));
   assert.throws(()=>caseRecord(record('javascript:alert(1)'),'95223'));
  });
  test('formal case-number format generated from explicit source only',async()=>{
   const {citationVariants}=await support();
   assert.deepEqual(citationVariants('令和5(あ)237'),['令和5(あ)237','令和5年(あ)第237号']);
   assert.deepEqual(citationVariants('不明'),['不明']);
  });
});

describe('Case nicknames and related articles', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const { existsSync,readFileSync } = _m2;
  const { nicknameRecord } = _m3;
  test('all source-derived names and related articles load with Wikipedia and DBpedia links',(t)=>{
   if(!existsSync('extension/data/names/cases.json')){t.skip('requires built extension/data/');return;}
   const data=JSON.parse(readFileSync('extension/data/names/cases.json','utf8'));
   let nameCases=0,nameCount=0,nameUnlinked=0,relatedCases=0,relatedCount=0,missingDbp=0;
   for(const [id,row] of Object.entries(data)){
    assert.deepEqual(nicknameRecord(data,id),row);
    assert.ok((row.names?.length??0)+(row.related?.length??0)>0,id);
    if(row.names){nameCases++;nameCount+=row.names.length;nameUnlinked+=row.names.filter(x=>!x.url).length;missingDbp+=row.names.filter(x=>!x.dbpedia).length;}
    if(row.related){relatedCases++;relatedCount+=row.related.length;missingDbp+=row.related.filter(x=>!x.url||!x.dbpedia).length;}
   }
   assert.equal(Object.keys(data).length,449);assert.equal(nameCases,359);assert.equal(nameCount,362);assert.equal(nameUnlinked,0);assert.equal(relatedCases,118);assert.equal(relatedCount,131);assert.equal(missingDbp,0);assert.equal(nicknameRecord(data,'95223'),null);
  });
  test('approved nickname display no longer requires an external corroboration ledger',()=>{
   const code=readFileSync('src/viewer.ts','utf8');assert.doesNotMatch(code,/nicknameReview|reviewedNames|nicknames-reviewed\.json|事件通称候補/);assert.ok(!existsSync('extension/nicknames-reviewed.json'));
   assert.doesNotMatch(readFileSync('extension/viewer.html','utf8'),/確認済み通称とは区別|事件通称候補/);
  });
});

describe('Unified law index identity and partitioning', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const { caseRecord,candidatesFor,referenceMatcher,lawSections,lawGroup } = _m3;
  const item=(id,label,core)=>({id,label,core,match:label});
  const law=(items)=>({title:lawGroup,items});
  const record=items=>({source:'https://www.courts.go.jp/assets/hanrei/hanrei-pdf-1.pdf',groups:[law(items)]});
  test('one source identity list; keep source indices when partitioning; no duplicate data',()=>{
   const entries=[item('L/129AC0000000089_1','\u6c11\u6cd51\u6761',false),item('L/129AC0000000089_2','\u6c11\u6cd52\u6761',true),item('L/129AC0000000089_3','\u6c11\u6cd53\u6761',false)];
   assert.deepEqual(lawSections(entries).map(s=>[s.core,s.items.map(x=>x.index)]),[[true,[1]],[false,[0,2]]]);
   assert.deepEqual(lawSections(entries.slice(0,1)).map(s=>s.core),[false]);assert.deepEqual(lawSections(entries.slice(1,2)).map(s=>s.core),[true]);assert.deepEqual(lawSections([]),[]);
   assert.equal(caseRecord({'1':record(entries)},'1').groups[0].items.length,3);
   const matches=referenceMatcher(candidatesFor(record(entries)))('\u6c11\u6cd5\uff11\u6761\u3001\u6c11\u6cd5\uff12\u6761\u3001\u6c11\u6cd5\uff13\u6761');assert.deepEqual(matches.map(x=>x.key),['g0-0','g0-1','g0-2']);
  });
  test('different source IDs with equal display remain distinct and ambiguous',()=>{
   const r=record([item('L/one','\u6c11\u6cd51\u6761',true),item('L/two','\u6c11\u6cd51\u6761',false)]);assert.equal(caseRecord({'1':r},'1'),r);assert.deepEqual(referenceMatcher(candidatesFor(r))('\u6c11\u6cd5\uff11\u6761'),[]);
  });
  test('reject duplicate identity, missing core, old schema and repeated law group',()=>{
   const a=item('L/a','\u6c11\u6cd51\u6761',true);for(const bad of [record([a,{...a,core:false}]),record([{label:a.label,id:a.id}]),record([{label:a.label,core:false}]),{...record([a]),groups:[law([a]),law([a])]}, {...record([]),groups:[{title:'\u53c2\u7167\u6cd5\u4ee4\uff08\u62bd\u51fa\uff09',items:[{label:a.label}]}]}])assert.throws(()=>caseRecord({'1':bad},'1'));
  });
});

describe('ReflawCore labels and gzip shard decoding', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const { readFileSync } = _m2;
  const { gzipSync } = _m4;
  const support = _m3;
  const read=p=>readFileSync(new URL('../../../'+p,import.meta.url),'utf8');
  test('R043 use the exact ontology label for reflawCore throughout the UI',()=>{assert.match(read('src/viewer.ts'),/label:\s*part\.core\s*\?\s*'判断の中で参照している法令'\s*:\s*`その他の参照法令（\$\{part\.items\.length\}）`/);assert.doesNotMatch(read('extension/viewer.html'),/判断中の参照法令/);});
  test('R045 decode only ordinary JSON gzip; preserve exact record values',async()=>{
   const a='長い文字列 abcdefghijklmnopqrstuvwxyz',data={'123':{source:'https://www.courts.go.jp/assets/hanrei/hanrei-pdf-123.pdf',groups:[{title:'参照法令',items:[{id:'L/x',core:true,label:a,match:a,note:'原典の値',references:[{label:a,url:'https://ja.wikibooks.org/wiki/ABC'}]}]}]}};
   const out=await support.decodeShard(new Response(gzipSync(JSON.stringify(data))));assert.deepEqual(out,data);assert.deepEqual(support.caseRecord(out,'123'),data['123']);
   for(const invalid of [{strings:[],cases:data},[],null,123,{'abc':data['123']},{'123':false}])await assert.rejects(()=>support.decodeShard(new Response(gzipSync(JSON.stringify(invalid)))));
  });
  test('R043 source page spans retain actual cross-page offsets and skip empty strings',()=>{
   const item={kind:'paragraph',parts:[{page:7,text:'甲乙丙'},{page:7,text:'丁'},{page:8,text:''},{page:8,text:'戊己'},{page:9,text:'庚辛壬癸'}]};
   assert.deepEqual(support.itemPageSpans(item),[{page:7,start:0,end:.4},{page:8,start:.4,end:.6},{page:9,start:.6,end:1}]);
   assert.deepEqual(support.itemPageSpans({kind:'image',page:4,image:{}}),[{page:4,start:0,end:1}]);
   assert.deepEqual(support.itemPageSpans({kind:'paragraph',parts:[]}),[]);
  });
  test('R043 viewport/page mapping and absent-page selection are deterministic',()=>{
   const ranges=[{page:2,start:10,end:100},{page:3,start:100,end:170},{page:5,start:190,end:300},{page:7,start:300,end:330}];
   assert.equal(support.pageAtPosition(ranges,0),2);assert.equal(support.pageAtPosition(ranges,100),3);assert.equal(support.pageAtPosition(ranges,175),5);assert.equal(support.pageAtPosition(ranges,999),7);
   assert.equal(support.positionForPage(ranges,3),100);assert.equal(support.positionForPage(ranges,4),190);assert.equal(support.positionForPage(ranges,8),300);assert.equal(support.positionForPage([],1),null);
  });
});

describe('Category headings and label mappings', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const { readFileSync } = _m2;
  const s = _m3;
  test('R247 source heading and explicit exceptions',()=>{
   for(const [raw,label] of [['参照事件（抽出）','この判例が参照している事件'],['引用判例（照合済み）','この判例が参照している判例'],['被引用判例（照合済み）','この判例を参照している判例'],['原審判例（直接）','原審の判例'],['上訴審判例（直接）','上訴審の判例'],['同じ判例（重複掲載）','同じ判例（裁判例検索に重複掲載）'],['不服申立ての対象判例','この判例が不服申立ての対象にした判例'],['不服申立ての判例','この判例を不服申立ての対象にした判例'],['参照法令','参照している法令'],['争点・判断（機械抽出）','争点'],['参照判例集（抽出）','この判例が参照している判例集の巻号頁'],['判例変更（後の変更判例・機械抽出）','この判例を変更した判例']])assert.equal(s.groupHeading(raw).label,label,raw);
   for(const [raw,label] of [['裁判年月日','裁判年月日'],['口頭弁論終結日','口頭弁論終結日'],['原審裁判所','原審裁判所'],['裁判結果','裁判の結果'],['判決結果','判決結果'],['判例集掲載','判例集等巻・号・頁'],['高裁判例集掲載','高裁判例集登載巻・号・頁']])assert.deepEqual(s.fieldValue('事件情報',raw+': 原審裁判所: 甲'),{name:label,value:'原審裁判所: 甲'});
   assert.equal(s.referenceLabel('条文解説（Wikibooks・外部資料、存在未確認）'),'Wikibooks：条の解説');
   assert.equal(s.referenceLabel('特許公報（外部資料）'),'Google Patents：特許公報');
   const v=readFileSync('src/viewer.ts','utf8');assert.match(v,/makeSupportGroup\('判例解説・記事',\s*false\)/);assert.match(v,/isIssue\s*=\s*group\.title\s*===/);
  });
  test('R247 label-only mapping retains source values and emits hanrei_id',()=>{
   assert.deepEqual(s.issueFields('判断開始文: 根拠文: 原文\n根拠文: 結論: 甲\n関連法条: 甲法'),[{name:'その争点を判断した最初の段落の頭',value:'根拠文: 原文'},{name:'争点の結論の文',value:'結論: 甲'},{name:'論点の条',value:'甲法'}]);
   assert.deepEqual(s.similarCaseFields('裁判例 123 / 順位: 2 / 類似度（同一判例内の候補間のみ比較）: 0.9 / 算出方法: A / B / 共通引用判例: 甲'),[{name:'hanrei_id',value:'123'},{name:'順位',value:'2'},{name:'類似度',value:'0.9'},{name:'共通の参照判例',value:'甲'}]);
   assert.deepEqual(s.lawFields('現行見出し: 甲 / 現行状態: 現行'),[{name:'条見出し',value:'甲'},{name:'条の状態',value:'現行'}]);
   assert.equal(s.noteForDisplay('個別意見（機械抽出）','作成者: 甲 / 同調者: 乙'),'意見を述べた裁判官: 甲 / 同調した裁判官: 乙');
   assert.equal(s.noteForDisplay('判示事項','作成者: 甲 / 同調者: 乙'),'作成者: 甲 / 同調者: 乙');
   assert.equal(s.noteForDisplay('引用判例（照合済み）','裁判例 123'),'hanrei_id: 123');
   assert.equal(s.entryCaption('刑事・量刑（機械抽出）','判断・刑罰 1（原典の関係ノード、被告人名非収録）'),'被告人ごとの判決');
  });
  test('R247 Wikipedia/DBpedia link UI failure uses updated message',()=>{const src=readFileSync('src/support/messages.ts','utf8');assert.match(src,/nicknameRead:\s*'Wikipedia・DBpediaリンクを読み込めませんでした。/);assert.match(src,/commentaryRead:\s*'判例解説目次を読み込めませんでした。/);});

  test('R081 PDF quality labels describe what the page count measures without changing source values',()=>{
   assert.deepEqual(s.fieldValue('PDF品質（知識グラフ）','画像のみのページ数: 12'),{name:'PDFのうち画像だけのページの数',value:'12'});
   assert.deepEqual(s.fieldValue('PDF品質（知識グラフ）','OCRページ数: 7'),{name:'OCRでテキストにしたページの数',value:'7'});
   assert.deepEqual(s.fieldValue('PDF品質（知識グラフ）','原典の抽出方式: PDF.js'),{name:'原典の抽出方式',value:'PDF.js'});
   assert.equal(s.fieldValue('PDF品質（知識グラフ）','画像のみの頁数: 12'),null);
   assert.equal(s.fieldValue('PDF品質（知識グラフ）','OCR頁数: 7'),null);
  });
});

describe('Presentation font order and 63036 data projection', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const { existsSync, readFileSync } = _m2;
  const { readShard } = _m5;
  const read=p=>readFileSync(new URL('../../../'+p,import.meta.url),'utf8');
  const h=read('extension/viewer.html'), css=read('extension/viewer.css');
  const s=()=>import('../../../extension/js/support/support.js');
  test('current font order and verified families',async()=>{
   const {fonts,defaults}=await s();
   const groups=h.match(/<select id="font-family"[^>]*>[\s\S]*?<\/select>/)[0].match(/<optgroup[^>]*>[\s\S]*?<\/optgroup>/g).map(g=>[...g.matchAll(/<option value="([^"]+)"/g)].map(m=>m[1]));
   assert.deepEqual(groups,[['sans','serif'],['biz-ud','biz-udp','biz-ud-mincho','biz-mincho'],['meiryo','meiryo-ui','gothic','yu-mincho']]);
   assert.equal(defaults.fontFamily,'biz-ud');assert.ok(!('noto-serif-p' in fonts)&&!('noto-serif' in fonts));assert.ok(!('mplus' in fonts)&&!('zen' in fonts));assert.doesNotMatch(css,/data-proportional/);
  });
  test('labels and readable flat typography',()=>{
   assert.match(h,/テキスト（書式付き）/);assert.match(h,/線引き（下線）/);assert.doesNotMatch(h,/要旨（裁判書の下線）|裁判要旨欄とは必ずしも一致/);
   assert.match(css,/:root\s*\{[^}]*font-size:18px/);assert.match(css,/\.support-disclaimer\s*\{[^}]*font-size:12px/);assert.match(css,/\.support-group\s*\{[^}]*border:0/);assert.match(css,/\.support-category\s*\{[^}]*border:0/);
   assert.doesNotMatch(css,/@media\(max-width:1100px\)\s*\{\s*\.brand h1/);
  });
  test('actual 63036 data: meaningful values retained, redundant notes removed and external links renamed',async(t)=>{
   const shardUrl=new URL('../../../extension/data/36.json.gz',import.meta.url);
   if(!existsSync(shardUrl)){t.skip('requires built extension/data/');return;}
   const {presentationNotes,lawFields,referenceLabel}=await s();
   const r=readShard(readFileSync(shardUrl))['63036'];
   const item=r.groups.find(g=>g.title==='参照法令').items.find(e=>e.label==='国家賠償法1条');
   assert.deepEqual(lawFields(item.note),[{name:'条の状態',value:'現行'},{name:'法令番号',value:'昭和二十二年法律第百二十五号'},{name:'法令題名',value:'国家賠償法'},{name:'公布日',value:'1947-10-27'},{name:'最終改正の施行日',value:'1947-10-27'}]);
   assert.equal(referenceLabel(item.references[0].label),'Wikibooks：条の解説');assert.match(item.references[0].url,/ja\.wikibooks\.org/);
   assert.equal(presentationNotes('裁判所等の公表メタデータ由来（知識グラフ）'),'裁判所等の公表メタデータ由来（知識グラフ）'); // identical source literal must not be suppressed
   assert.equal(presentationNotes('裁判長裁判官'),'裁判長裁判官');
   assert.equal(presentationNotes('判断開始文: 重要な文章'),'判断開始文: 重要な文章');
   assert.equal(presentationNotes('根拠文: 確認された文章'),'根拠文: 確認された文章');
  });

  test('do not classify unlabelled statutory headings as status',async()=>{
   const {lawFields}=await s();assert.deepEqual(lawFields('定義 / 現行見出し: 定義 / 現行 / 現行状態: 現行 / 不明な原典文字列'),[{name:'条見出し',value:'定義'},{name:'条の状態',value:'現行'},{name:'補足',value:'不明な原典文字列'}]);
  });
});

describe('Settings vocabulary and group title projection', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const { readFileSync } = _m2;
  const support = _m3;
  const html=readFileSync('extension/viewer.html','utf8');
  test('new settings vocabulary, static labels, switches, default styles',()=>{assert.ok(!html.includes('試作 0.1.'));assert.ok(!html.includes('ヒラギノ'));assert.ok(html.includes('BIZ UDゴシック（既定）'));assert.ok(html.includes('本文にスタイル適用'));assert.ok(html.includes('スタイルのプリセット'));assert.ok(html.includes('下点線'));assert.match(html,/id="high-contrast"[^>]*role="switch"/);assert.match(html,/id="inline-support"[^>]*role="switch"/);assert.match(html,/<label id="label-theme"[^>]*for="theme"/);assert.deepEqual(support.highlightKinds,['underline','law','case','term']);assert.deepEqual(support.defaults.referenceStyles,{underline:'off',law:'dotted',case:'dotted',term:'dotted'});assert.equal(support.defaults.styleMode,'lines');});
  test('group headings and issue fields are presentation projections',()=>{assert.deepEqual(support.groupHeading('参照法令'),{label:'参照している法令'});assert.deepEqual(support.groupHeading('参照法条（裁判所メタデータ）'),{label:'参照法条'});assert.deepEqual(support.issueFields('争点の文: 甲\n根拠文: 乙: 丙'),[{name:'争点の節の文',value:'甲'},{name:'争点の結論の文',value:'乙: 丙'}]);});
});

describe('9-category support layout, commentaries, and about table', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const { readFileSync } = _m2;
  const { resolve } = _m6;
  const support = _m3;
  const ROOT = resolve(import.meta.dirname, '../../..');
  const read = (rel) => readFileSync(resolve(ROOT, rel), 'utf8');

  test('R247 1: 9-category order places 判例解説・記事 immediately after 事件情報', () => {
    const viewer = read('src/viewer.ts');
    const m = viewer.match(/const order\s*=\s*\[([^\]]+)\]/);
    assert.ok(m, 'order array must exist in viewer.ts');
    const order = [...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1]);
    assert.deepEqual(order, [
      '事件情報',
      '判例解説・記事',
      '争点',
      '法令',
      '判例',
      '裁判官',
      '論点・キーワード',
      '刑事・知財情報',
      'PDF品質',
    ]);
  });

  test('R247 2: updated sourceHeadings projections for 判例 category', () => {
    const cases = [
      ['同じ判例（重複掲載）', '同じ判例（裁判例検索に重複掲載）'],
      ['原審判例（直接）', '原審の判例'],
      ['上訴審判例（直接）', '上訴審の判例'],
      ['引用判例（照合済み）', 'この判例が参照している判例'],
      ['被引用判例（照合済み）', 'この判例を参照している判例'],
      ['不服申立ての対象判例', 'この判例が不服申立ての対象にした判例'],
      ['不服申立ての判例', 'この判例を不服申立ての対象にした判例'],
      ['判例変更（変更した先例・機械抽出）', 'この判例が変更した判例'],
      ['判例変更（後の変更判例・機械抽出）', 'この判例を変更した判例'],
      ['判例変更（対象事件・機械抽出）', 'この判例が変更した判例（事件番号等）'],
      ['判例変更（該当文・機械抽出）', 'この判例に記載された判例変更の文'],
      ['参照事件（抽出）', 'この判例が参照している事件'],
      ['参照判例集（抽出）', 'この判例が参照している判例集の巻号頁'],
    ];
    for (const [raw, expected] of cases) {
      assert.equal(support.groupHeading(raw).label, expected, raw);
    }
  });

  test('R247 3: new 事件情報 and 事件の分類 fields including renamed 分野 labels', () => {
    assert.deepEqual(support.fieldValue('事件情報', '口頭弁論終結日: 2003-04-14'), {
      name: '口頭弁論終結日',
      value: '2003-04-14',
    });
    assert.deepEqual(support.fieldValue('事件情報', '判決結果: 審決取消'), {
      name: '判決結果',
      value: '審決取消',
    });
    assert.deepEqual(support.fieldValue('事件の分類（機械推定を含む）', '事件の種類: 刑事上告事件（旧）'), {
      name: '事件の種類',
      value: '刑事上告事件（旧）',
    });
    assert.deepEqual(support.fieldValue('事件の分類（機械推定を含む）', '裁判の種類: 判決'), {
      name: '裁判の種類',
      value: '判決',
    });
    assert.deepEqual(support.fieldValue('事件の分類（機械推定を含む）', '裁判の結果: 変更'), {
      name: '裁判の結果',
      value: '変更',
    });
    assert.deepEqual(support.fieldValue('事件の分類（機械推定を含む）', '分野（規則）: 賃金・労働時間'), {
      name: '分野（規則的に付与）',
      value: '賃金・労働時間',
    });
    assert.deepEqual(support.fieldValue('事件の分類（機械推定を含む）', '分野（トピック）: 労使関係'), {
      name: '分野（トピックから付与）',
      value: '労使関係',
    });
  });

  test('R247 4: issueFields supports all 6 new 2026.12 issue fields without banned markers', () => {
    const note = [
      '争点の名前: 本件契約の解除',
      '争点の型: 契約の成否・解釈・効力',
      '争点の規範: 民事再生法第84条第1項は、…と解するのが相当である。',
      '争点の結論の理由: したがって解除事由に当たらない。',
      '理由の出どころ: 直前の文',
      '結論が有利な側: 被告',
    ].join('\n');
    assert.deepEqual(support.issueFields(note), [
      { name: '争点の名前', value: '本件契約の解除' },
      { name: '争点の型', value: '契約の成否・解釈・効力' },
      { name: '争点の規範', value: '民事再生法第84条第1項は、…と解するのが相当である。' },
      { name: '争点の結論の理由', value: 'したがって解除事由に当たらない。' },
      { name: '理由の出どころ', value: '直前の文' },
      { name: '結論が有利な側', value: '被告' },
    ]);
  });

  test('R247 5: all case-relation notes and similarCaseFields emit hanrei_id (zero 判例ID)', () => {
    for (const group of [
      '同じ判例（重複掲載）',
      '原審判例（直接）',
      '上訴審判例（直接）',
      '引用判例（照合済み）',
      '被引用判例（照合済み）',
      '不服申立ての対象判例',
      '不服申立ての判例',
      '判例変更（変更した先例・機械抽出）',
      '判例変更（後の変更判例・機械抽出）',
      '判例変更（対象事件・機械抽出）',
      '刑事・量刑（機械抽出）',
    ]) {
      assert.equal(support.noteForDisplay(group, '裁判例 20123'), 'hanrei_id: 20123', group);
    }
    assert.deepEqual(
      support.similarCaseFields('裁判例 85759 / 順位: 1 / 類似度（同一判例内の候補間のみ比較）: 8.3675 / 算出方法: lsa / 共通参照法令: 憲法13条 / 共通引用判例: 甲 / 共通キーワード: 乙'),
      [
        { name: 'hanrei_id', value: '85759' },
        { name: '順位', value: '1' },
        { name: '類似度', value: '8.3675' },
        { name: '共通の参照法令', value: '憲法13条' },
        { name: '共通の参照判例', value: '甲' },
        { name: '共通のキーワード', value: '乙' },
      ],
    );
    assert.doesNotMatch(read('src/viewer.ts'), /裁判例ID:/);
    assert.match(read('src/viewer.ts'), /hanrei_id:/);
  });

  test('R247 6: nicknameRecord validates names and related with strict Wikipedia/DBpedia URLs', () => {
    assert.equal(typeof support.nicknameRecord, 'function');
    const source = 'https://www.courts.go.jp/assets/hanrei/hanrei-pdf-5572.pdf';
    const wiki = 'https://ja.wikipedia.org/wiki/%E5%9C%B0%E4%B8%8B%E9%89%84%E3%82%B5%E3%83%AA%E3%83%B3%E4%BA%8B%E4%BB%B6';
    const dbp = 'http://ja.dbpedia.org/resource/%E5%9C%B0%E4%B8%8B%E9%89%84%E3%82%B5%E3%83%AA%E3%83%B3%E4%BA%8B%E4%BB%B6';
    const relWiki = 'https://ja.wikipedia.org/wiki/%E3%82%AA%E3%82%A6%E3%83%A0%E7%9C%9F%E7%90%86%E6%95%99';
    const relDbp = 'http://ja.dbpedia.org/resource/%E3%82%AA%E3%82%A6%E3%83%A0%E7%9C%9F%E7%90%86%E6%95%99';

    const both = { source, number: 'C平成7合わ141', names: [{ label: '地下鉄サリン事件', url: wiki, dbpedia: dbp }], related: [{ label: 'オウム真理教', url: relWiki, dbpedia: relDbp }] };
    assert.deepEqual(support.nicknameRecord({ '5572': both }, '5572'), both);
    const onlyNames = { source, number: 'C平成7合わ141', names: [{ label: '地下鉄サリン事件', url: wiki, dbpedia: dbp }] };
    assert.deepEqual(support.nicknameRecord({ '5572': onlyNames }, '5572'), onlyNames);
    const onlyRel = { source, number: 'C平成7合わ141', related: [{ label: 'オウム真理教', url: relWiki, dbpedia: relDbp }] };
    assert.deepEqual(support.nicknameRecord({ '5572': onlyRel }, '5572'), onlyRel);
    assert.equal(support.nicknameRecord({}, '5572'), null);

    assert.throws(() => support.nicknameRecord({ '5572': { source, number: 'C平成7合わ141' } }, '5572'));
    assert.throws(() => support.nicknameRecord({ '5572': { source, number: 'C平成7合わ141', names: [], related: [] } }, '5572'));
    assert.throws(() => support.nicknameRecord({ '5572': { source, number: 'C平成7合わ141', names: [{ label: 'x', url: 'https://evil.invalid/wiki/x' }] } }, '5572'));
    assert.throws(() => support.nicknameRecord({ '5572': { source, number: 'C平成7合わ141', related: [{ label: 'x', dbpedia: 'javascript:alert(1)' }] } }, '5572'));
    assert.throws(() => support.nicknameRecord({ '5572': { source, number: 'C平成7合わ141', names: [{ label: 'x', dbpedia: 'https://ja.dbpedia.org.evil.invalid/resource/x' }] } }, '5572'));
  });

  test('R247 7: lawLinksRecord and lawIdFromUri validate DBpedia law link entries', () => {
    assert.equal(typeof support.lawIdFromUri, 'function');
    assert.equal(typeof support.lawLinksRecord, 'function');
    assert.equal(support.lawIdFromUri('L/321CONSTITUTION_13_1'), '321CONSTITUTION');
    assert.equal(support.lawIdFromUri('L/140AC0000000045'), '140AC0000000045');
    assert.equal(support.lawIdFromUri(undefined, 'https://laws.e-gov.go.jp/law/321CONSTITUTION'), '321CONSTITUTION');
    assert.equal(support.lawIdFromUri(undefined, 'https://example.com/law/bad'), null);

    const valid = {
      '321CONSTITUTION': {
        label: '日本国憲法',
        url: 'https://ja.wikipedia.org/wiki/%E6%97%A5%E6%9C%AC%E5%9B%BD%E6%86%B2%E6%B3%95',
        dbpedia: 'http://ja.dbpedia.org/resource/%E6%97%A5%E6%9C%AC%E5%9B%BD%E6%86%B2%E6%B3%95',
      },
    };
    assert.deepEqual(support.lawLinksRecord(valid), valid);
    assert.throws(() => support.lawLinksRecord({ '../bad': valid['321CONSTITUTION'] }));
    assert.throws(() => support.lawLinksRecord({ '321CONSTITUTION': { ...valid['321CONSTITUTION'], url: 'https://evil.invalid/x' } }));
    assert.throws(() => support.lawLinksRecord({ '321CONSTITUTION': { ...valid['321CONSTITUTION'], dbpedia: 'javascript:alert(1)' } }));
  });

  test('R247 8: commentaryRecord and commentarySeriesLabel enforce NDL allowlist and series rules', () => {
    assert.equal(typeof support.commentaryRecord, 'function');
    assert.equal(typeof support.commentarySeriesLabel, 'function');
    assert.equal(support.commentarySeriesLabel('最高裁判所判例解説（法曹時報）'), '最高裁判所判例解説');
    assert.equal(support.commentarySeriesLabel('最高裁時の判例（ジュリスト）'), '最高裁時の判例');
    assert.equal(support.commentarySeriesLabel('判例百選'), '判例百選');

    const source = 'https://www.courts.go.jp/assets/hanrei/hanrei-pdf-56260.pdf';
    const rec = {
      source,
      items: [
        {
          series: '判例百選',
          pub: '民事訴訟法判例百選 第6版',
          period: '2023-09',
          no: '1',
          heading: '訴訟と非訟 : 夫婦同居の審判',
          url: 'https://ndlsearch.ndl.go.jp/books/R000000004-I033107270',
        },
        {
          series: '最高裁判所判例解説（法曹時報）',
          pub: '法曹時報 32巻6号',
          period: '1980-06',
          url: 'https://ndlsearch.ndl.go.jp/books/R000000004-I2133350',
        },
      ],
    };
    assert.deepEqual(support.commentaryRecord({ '56260': rec }, '56260'), rec);
    assert.equal(support.commentaryRecord({}, '56260'), null);

    // Reject yuhikaku.com, arbitrary host, wrong source, missing heading on 判例評釈, present heading on 調査官解説
    assert.throws(() => support.commentaryRecord({ '56260': { source: 'https://evil.invalid/56260.pdf', items: rec.items } }, '56260'));
    assert.throws(() => support.commentaryRecord({ '56260': { source, items: [{ ...rec.items[0], url: 'https://yuhikaku.com/list/lawlibrary/B0243' }] } }, '56260'));
    assert.throws(() => support.commentaryRecord({ '56260': { source, items: [{ ...rec.items[0], url: 'https://ndlsearch.ndl.go.jp/books/bad?x=1' }] } }, '56260'));
    assert.throws(() => support.commentaryRecord({ '56260': { source, items: [{ ...rec.items[0], heading: undefined }] } }, '56260'));
    assert.throws(() => support.commentaryRecord({ '56260': { source, items: [{ ...rec.items[1], heading: '重複見出し' }] } }, '56260'));
    assert.throws(() => support.commentaryRecord({ '56260': { source, items: [{ ...rec.items[0], series: '未知シリーズ' }] } }, '56260'));
  });

  test('R247 9: #about-rights 5-row table, license links, and commentary status element', () => {
    const html = read('extension/viewer.html');
    assert.match(html, /id="commentary-status"[^>]*role="status"|role="status"[^>]*id="commentary-status"/);
    const about = html.match(/<details id="about-rights"[\s\S]*?<\/details>/)?.[0] ?? '';
    assert.equal([...about.matchAll(/<th scope="row">/g)].length, 5);
    assert.ok(about.includes('https://github.com/JurisInformaticsCenter/KGraphNavi/releases/tag/caselaw-data-2026.12'));
    assert.ok(about.includes('2026年12月版'));
    assert.ok(about.includes('Wikipedia・DBpediaへのリンクについては、'));
    assert.ok(about.includes('https://github.com/piccoripico/hanrei-publications-toc-list/releases/tag/v3.0.0'));
    assert.ok(about.includes('v3.0.0'));
    assert.ok(about.includes('https://www.ndl.go.jp/sitepolicy/terms'));
    assert.ok(about.includes('PDL 1.0'));
    assert.ok(about.includes('piccoripico'));
    assert.ok(!about.includes('有斐閣Online'));
    assert.ok(!about.includes('caselaw-data-2026-11-09'));
    assert.ok(!about.includes('2026年11月版'));
  });
});

describe('Side-panel links, reference formatting, and narrow-pitch indent', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const { readFileSync } = _m2;
  const { resolve } = _m6;
  const core = _m7;
  const regions = _m8;
  const support = _m3;
  const ROOT = resolve(import.meta.dirname, '../../..');
  const read = (rel) => readFileSync(resolve(ROOT, rel), 'utf8');

  function buildPage(number, specs, { width = 595.22, height = 842, issues = [] } = {}) {
    const raws = [];
    const lines = [];
    for (let i = 0; i < specs.length; i++) {
      const s = specs[i];
      const h = s.height ?? 12;
      const x0 = s.x0;
      let parts;
      if (s.parts) {
        parts = s.parts.map((p) => {
          const rawIdx = raws.length;
          const pw = p.width ?? p.x1 - p.x0;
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
          if (p.origin === 'glyph') {
            return {
              text: p.text,
              underline: false,
              page: number,
              line: i + 1,
              origin: 'glyph',
              item: rawIdx,
              operator: 0,
              glyphStart: 0,
              glyphEnd: p.text.length,
              x0: p.x0,
              x1: p.x1,
            };
          }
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
        const w = s.width ?? s.x1 - x0;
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
      const lineText = parts.map((pt) => pt.text).join('');
      lines.push({
        x0,
        x1: s.x1 ?? parts.at(-1).x1 ?? x0 + (s.width ?? lineText.length * h),
        y: s.y,
        height: h,
        kind: s.kind ?? 'body',
        parts,
        bands: [],
      });
    }
    return { number, width, height, raw: raws, paths: [], lines, issues: [...issues] };
  }

  test('R248 1: side-panel removes external ↗ arrows while header #source retains aria-hidden ↗', () => {
    const viewer = read('src/viewer.ts');
    const html = read('extension/viewer.html');
    assert.ok(!viewer.includes('↗'), 'src/viewer.ts must not emit ↗');
    assert.match(viewer, /function appendReference\(parent: HTMLElement, label: string, url\?: string\)/);
    assert.match(viewer, /import\s*\{[^}]*\breferencePresentation\b[^}]*\}\s*from\s*'\.\/support\/support\.js'/);
    assert.ok(html.includes('<a id="source" class="toolbar-link" target="_blank" rel="noopener noreferrer">裁判所Web <span aria-hidden="true">↗</span></a>'));
  });

  test('R248 2: #about-rights overview 案A, privacy notice 案1, and 5-row table with PDL 1.0 準拠', () => {
    const html = read('extension/viewer.html');
    const about = html.match(/<details id="about-rights"[^>]*>[\s\S]*?<\/details>/)?.[0] ?? '';
    const paragraphs = [...about.matchAll(/<p>([\s\S]*?)<\/p>/g)].map((m) => m[1]);
    assert.equal(
      paragraphs[0],
      '裁判所ウェブサイト「裁判例検索」に掲載されているPDFの閲覧・読解を支援するビューアです。PDFのテキスト化、画面表示の調整、事件に関する情報の表示などの機能を備えています。',
    );
    assert.match(paragraphs[1], /MIT ライセンス/);
    assert.equal(paragraphs[2], 'このアプリは、利用者のデータを収集・送信しません。');
    assert.equal([...about.matchAll(/<th scope="row">/g)].length, 5);
    assert.ok(about.includes('PDL 1.0</a> 準拠'));
  });

  test('R248 3: referencePresentation and referenceLabel format Wikibooks and Google Patents links', () => {
    assert.equal(typeof support.referencePresentation, 'function');
    assert.deepEqual(support.referencePresentation('条文解説（Wikibooks・外部資料、存在未確認）'), {
      prefix: 'Wikibooks：',
      text: '条の解説',
    });
    assert.equal(support.referenceLabel('条文解説（Wikibooks・外部資料、存在未確認）'), 'Wikibooks：条の解説');
    assert.deepEqual(support.referencePresentation('特許公報（外部資料）'), {
      prefix: 'Google Patents：',
      text: '特許公報',
    });
    assert.equal(support.referenceLabel('特許公報（外部資料）'), 'Google Patents：特許公報');
    assert.deepEqual(support.referencePresentation('その他の外部資料'), { text: 'その他の外部資料' });
    assert.equal(support.referenceLabel('その他の外部資料'), 'その他の外部資料');

    // Canonical http:// DBpedia URI validation preserved
    const validDbp = 'http://ja.dbpedia.org/resource/%E6%97%A5%E6%9C%AC%E5%9B%BD%E6%86%B2%E6%B3%95';
    const validWiki = 'https://ja.wikipedia.org/wiki/%E6%97%A5%E6%9C%AC%E5%9B%BD%E6%86%B2%E6%B3%95';
    assert.deepEqual(
      support.lawLinksRecord({ '321CONSTITUTION': { label: '日本国憲法', url: validWiki, dbpedia: validDbp } }),
      { '321CONSTITUTION': { label: '日本国憲法', url: validWiki, dbpedia: validDbp } },
    );
    assert.throws(() =>
      support.lawLinksRecord({ '321CONSTITUTION': { label: '日本国憲法', url: validWiki, dbpedia: validDbp.replace('http://', 'https://') } }),
    );
  });

  test('R248 4: narrow-pitch font indentEm restores 2-halfwidth-space indents and separates merged headings (100 pattern)', () => {
    const fontWidths = new Map([['f_narrow', 664]]); // 664 * 12 / 1000 = 7.968pt
    const page = buildPage(1, [
      { kind: 'body', y: 70, x0: 72, x1: 535.85, height: 10.98, fontName: 'f_narrow', text: '（原審・東京地方裁判所平成１１年(ワ)第２７６７７号損害賠償請求事件）' },
      { kind: 'heading', y: 100, x0: 111.84, x1: 183.65, fontName: 'f_narrow', text: '主　　　　　　文' },
      { kind: 'body', y: 120, x0: 72, x1: 241.74, fontName: 'f_narrow', text: '１　原判決を次のとおり変更する。' },
      { kind: 'heading', y: 150, x0: 111.84, x1: 183.36, fontName: 'f_narrow', text: '事実及び理由' },
      { kind: 'body', y: 170, x0: 72, x1: 217.14, fontName: 'f_narrow', text: '第１  控訴人らの控訴の趣旨' },
      { kind: 'body', y: 190, x0: 72, x1: 183.49, fontName: 'f_narrow', text: '第２  本件事案の概要' },
      { kind: 'body', y: 210, x0: 72, x1: 196.16, fontName: 'f_narrow', text: '１　原判決の記載の引用' },
      { kind: 'body', y: 230, x0: 79.296, x1: 538.14, fontName: 'f_narrow', text: '控訴人らの本訴請求の趣旨は，上記第１の控訴人らの控訴の趣旨の２項のとおりであり，ま' },
      { kind: 'body', y: 250, x0: 72, x1: 232.92, fontName: 'f_narrow', text: 'あるから，この記載を引用する。' },
      { kind: 'body', y: 270, x0: 79.296, x1: 550.92, fontName: 'f_narrow', text: 'すなわち，被控訴人は，早稲田大学（以下「本件大学」という。）などを設置する学校法人である' },
      { kind: 'body', y: 290, x0: 72, x1: 317.77, fontName: 'f_narrow', text: 'することなく，この本件名簿を警視庁に提出した。' },
    ]);
    const sl = new Map([
      [
        1,
        new Map([
          [8, { x0: 72, x1: 79.296, advances: [3.648, 3.648] }],
          [10, { x0: 72, x1: 79.296, advances: [3.648, 3.648] }],
        ]),
      ],
    ]);

    const blocks = core.documentBlocks([page], fontWidths, core.defaultRestoration, sl);
    const texts = blocks.map((b) => b.parts.map((p) => p.text).join(''));
    assert.ok(texts.includes('１　原判決の記載の引用'), `short heading must stay separate: ${JSON.stringify(texts)}`);
    assert.equal(
      texts.find((t) => t.includes('控訴人らの本訴請求の趣旨は')),
      '  控訴人らの本訴請求の趣旨は，上記第１の控訴人らの控訴の趣旨の２項のとおりであり，まあるから，この記載を引用する。',
    );
    assert.equal(
      texts.find((t) => t.includes('すなわち，被控訴人は')),
      '  すなわち，被控訴人は，早稲田大学（以下「本件大学」という。）などを設置する学校法人であるすることなく，この本件名簿を警視庁に提出した。',
    );

    // Negative controls:
    // (a) Degenerate narrow spaceUnit < 0.5 * em must NOT lower indentEm
    const numbered = () => false;
    const degLine = buildPage(1, [
      { kind: 'body', y: 100, x0: 72, x1: 540, text: '前の段落である。' },
      { kind: 'body', y: 120, x0: 76.8, x1: 540, text: '狭い間隔の行である。' },
    ]).lines;
    const degRes = regions.paragraphLayout(degLine[1], degLine[0], undefined, 72, 540, 'ordinary', 5.0, numbered, false);
    assert.equal(degRes.paragraphStart, false, 'spaceUnit < 0.5 * em must not lower threshold');
    assert.equal(degRes.indentText, null);

    // (b) Normal spaceUnit = 12 keeps dx = 6 unindented
    const normLine = buildPage(1, [
      { kind: 'body', y: 100, x0: 72, x1: 540, text: '前の段落である。' },
      { kind: 'body', y: 120, x0: 78, x1: 540, text: '半角相当の間隔である。' },
    ]).lines;
    const normRes = regions.paragraphLayout(normLine[1], normLine[0], undefined, 72, 540, 'ordinary', 12, numbered, false);
    assert.equal(normRes.paragraphStart, false, 'normal spaceUnit = 12 must keep dx = 6 unindented');
    assert.equal(normRes.indentText, null);
  });

  test('R248 5: post-title front-matter restores glyph-gap party rows and sourceLeading indents (9300 pattern)', () => {
    const fontWidths = new Map([['f1', 1000]]);
    const makePartyPage = () =>
      buildPage(1, [
        { kind: 'body', y: 82.32, x0: 72, x1: 318, text: '平成17年(行ケ)第10148号　審決取消請求事件' },
        { kind: 'body', y: 94.26, x0: 72, x1: 342, text: '（旧事件番号　東京高裁 平成17年(行ケ)第58号）' },
        { kind: 'body', y: 106.26, x0: 72, x1: 276, text: '口頭弁論終結の日　平成17年10月11日' },
        { kind: 'body', y: 118.26, x0: 216, x1: 336, text: '判　　　　　　　　決' },
        {
          kind: 'body', y: 142.26, x0: 120, x1: 312,
          parts: [
            { origin: 'extracted', text: '原告', x0: 120, x1: 144 },
            { origin: 'glyph', text: '　　　　　　　　', x0: 144, x1: 240 },
            { origin: 'extracted', text: '株式会社陽和', x0: 240, x1: 312 },
          ],
        },
        { kind: 'body', y: 154.26, x0: 120, x1: 216, text: '代表者代表取締役' },
        { kind: 'body', y: 166.26, x0: 120, x1: 324, text: '訴訟代理人弁護士　　鈴木正勇' },
        { kind: 'body', y: 178.26, x0: 120, x1: 324, text: '訴訟代理人弁理士　　榎本一郎' },
        {
          kind: 'body', y: 202.26, x0: 120, x1: 300,
          parts: [
            { origin: 'extracted', text: '被告', x0: 120, x1: 144 },
            { origin: 'glyph', text: '　　　　　　　　', x0: 144, x1: 240 },
            { origin: 'extracted', text: '特許庁長官', x0: 240, x1: 300 },
          ],
        },
        { kind: 'body', y: 214.26, x0: 240, x1: 324, text: '中  嶋    　誠' },
        {
          kind: 'body', y: 226.26, x0: 120, x1: 324,
          parts: [
            { origin: 'extracted', text: '指定代理人', x0: 120, x1: 180 },
            { origin: 'glyph', text: '　　　　　', x0: 180, x1: 240 },
            { origin: 'extracted', text: '鈴木由紀夫', x0: 240, x1: 324 },
          ],
        },
        {
          kind: 'body', y: 238.26, x0: 120, x1: 324,
          parts: [
            { origin: 'extracted', text: '同', x0: 120, x1: 132 },
            { origin: 'glyph', text: '　　　　　　　　　', x0: 132, x1: 240 },
            { origin: 'extracted', text: '川端康之', x0: 240, x1: 324 },
          ],
        },
        { kind: 'heading', y: 274.26, x0: 216, x1: 336, text: '主　　　　　　　　文' },
        { kind: 'body', y: 286.32, x0: 132, x1: 288, text: '１　原告の請求を棄却する。' },
      ]);

    // (a) frontMatterRows works even WITHOUT sourceLeading
    const pNoSl = makePartyPage();
    const fmRows = regions.frontMatterRows(pNoSl, 12, 72);
    assert.equal(fmRows.length, 8, `expected 8 front-matter rows via glyph gaps + 代表者/指定代理人, got ${fmRows.length}`);
    const blocksNoSl = core.documentBlocks([pNoSl], fontWidths, core.defaultRestoration);
    assert.equal(blocksNoSl[3].kind, 'heading');
    assert.ok(!blocksNoSl[3].parts[0].text.startsWith('　'), 'centered title 判決 must never be indented');
    assert.ok(blocksNoSl[4].parts.map((p) => p.text).join('').startsWith('　　　　原告'));
    assert.ok(blocksNoSl[5].parts.map((p) => p.text).join('').startsWith('　　　　代表者代表取締役'));
    assert.ok(blocksNoSl[9].parts.map((p) => p.text).join('').startsWith('　'.repeat(14) + '中  嶋'));
    assert.ok(blocksNoSl[10].parts.map((p) => p.text).join('').startsWith('　　　　指定代理人'));

    // (b) frontSourceIndent restores literal sourceLeading on non-title body rows, never on 判決
    const pWithSl = makePartyPage();
    const sl = new Map([
      [
        1,
        new Map([
          [4, { x0: 72, x1: 216, advances: Array(12).fill(12) }],
          [5, { x0: 72, x1: 120, advances: [12, 12, 12, 12] }],
          [6, { x0: 72, x1: 120, advances: [12, 12, 12, 12] }],
          [10, { x0: 72, x1: 240, advances: Array(14).fill(12) }],
          [11, { x0: 72, x1: 120, advances: [12, 12, 12, 12] }],
        ]),
      ],
    ]);
    const blocksSl = core.documentBlocks([pWithSl], fontWidths, core.defaultRestoration, sl);
    assert.equal(blocksSl[3].kind, 'heading');
    assert.ok(!blocksSl[3].parts[0].text.startsWith('　'), 'centered title 判決 must never be indented even with sourceLeading');
    assert.ok(blocksSl[4].parts.map((p) => p.text).join('').startsWith('　　　　原告'));
    assert.ok(blocksSl[9].parts.map((p) => p.text).join('').startsWith('　'.repeat(14) + '中  嶋'));

    // (c) Negative control: no centered title (titleIndex <= 0, e.g. 97100 framed header) must NOT trigger frontSourceIndent
    const pNoTitle = buildPage(1, [
      { kind: 'body', y: 80, x0: 110.28, x1: 525.5, text: '令和５年（行コ）第７０号 生活保護変更決定処分取消等' },
      { kind: 'body', y: 100, x0: 110.28, x1: 412.09, text: '令和８年７月３０日 大阪高等裁判所第４民事部判決' },
      { kind: 'heading', y: 130, x0: 216, x1: 336, text: '主　文' },
      { kind: 'body', y: 150, x0: 85.08, x1: 300, text: '１　本件控訴を棄却する。' },
    ]);
    const slNoTitle = new Map([
      [
        1,
        new Map([
          [1, { x0: 85.08, x1: 110.28, advances: [12.6, 12.6] }],
          [2, { x0: 85.08, x1: 110.28, advances: [12.6, 12.6] }],
        ]),
      ],
    ]);
    const blocksNoTitle = core.documentBlocks([pNoTitle], fontWidths, core.defaultRestoration, slNoTitle);
    assert.ok(!blocksNoTitle[0].parts.map((p) => p.text).join('').startsWith('　'), 'no-title page must not trigger frontSourceIndent');
  });
});

describe('Similar-case fields, detail segment routing, and about privacy notice', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const { readFileSync } = _m2;
  const { resolve } = _m6;
  const { runInNewContext } = _m9;
  const core = _m7;
  const support = _m3;
  const ROOT = resolve(import.meta.dirname, '../../..');
  const read = (rel) => readFileSync(resolve(ROOT, rel), 'utf8');

  function routeDetail(page, heading, links, { index = 0, event = {}, target = '_blank', nested = false, click = true } = {}) {
    let handler;
    let scans = 0;
    let prevented = false;
    const opened = [];
    const anchors = links.map((x) => ({ href: x.href, textContent: x.label, target, closest: () => null }));
    const dl = {
      localName: 'dl',
      querySelector: (s) => {
        scans++;
        return s === ':scope > dt' ? { textContent: heading } : null;
      },
      querySelectorAll: (s) => {
        scans++;
        return s === ':scope > dd a[href]' ? anchors : [];
      },
    };
    const dd = { parentElement: dl, closest: (s) => (s === 'dl' ? dl : null) };
    for (const a of anchors) {
      a.closest = (s) => (s === 'a[href]' ? a : s === 'dd' ? dd : null);
    }
    const loc = new URL(page);
    loc.assign = (url) => opened.push([url, '_self']);
    const doc = {
      querySelectorAll: () => {
        scans++;
        return [dl];
      },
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
    const before = { hrefs: anchors.map((a) => a.href), scans, registered: !!handler };
    if (click && handler && anchors[index]) {
      const el = nested ? Object.assign(new Element(), { closest: (s) => (s === 'a[href]' ? anchors[index] : null) }) : anchors[index];
      handler({
        target: el,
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
    return { before, hrefs: anchors.map((a) => a.href), opened, prevented };
  }

  test('R249 1: similarCaseFields and index builders omit 算出方法 / 類似度の求め方 / similarityMethod', () => {
    assert.deepEqual(
      support.similarCaseFields('裁判例 85759 / 順位: 1 / 類似度（同一判例内の候補間のみ比較）: 8.3675 / 共通参照法令: 憲法13条 / 共通引用判例: 甲 / 共通キーワード: 乙'),
      [
        { name: 'hanrei_id', value: '85759' },
        { name: '順位', value: '1' },
        { name: '類似度', value: '8.3675' },
        { name: '共通の参照法令', value: '憲法13条' },
        { name: '共通の参照判例', value: '甲' },
        { name: '共通のキーワード', value: '乙' },
      ],
    );
    // Defensive filtering if legacy/synthetic note contains 算出方法
    assert.deepEqual(
      support.similarCaseFields('裁判例 123 / 順位: 2 / 類似度（同一判例内の候補間のみ比較）: 0.812 / 算出方法: summary|body:lsa256+body|summary:lsa256 / 共通参照法令: 甲 / 乙 / 共通引用判例: 丙 / 共通キーワード: 丁'),
      [
        { name: 'hanrei_id', value: '123' },
        { name: '順位', value: '2' },
        { name: '類似度', value: '0.812' },
        { name: '共通の参照法令', value: '甲 / 乙' },
        { name: '共通の参照判例', value: '丙' },
        { name: '共通のキーワード', value: '丁' },
      ],
    );
    assert.deepEqual(
      support.similarCaseFields('裁判例 123 / 順位: 2 / 類似度（同一判例内の候補間のみ比較）: 0.9 / 算出方法: A / B / 共通引用判例: 甲'),
      [
        { name: 'hanrei_id', value: '123' },
        { name: '順位', value: '2' },
        { name: '類似度', value: '0.9' },
        { name: '共通の参照判例', value: '甲' },
      ],
    );
    const supportTs = read('src/support/support.ts');
    assert.ok(!supportTs.includes('類似度の求め方'), 'src/support/support.ts must not map 類似度の求め方');
    const projectPy = read('scripts/data/project_rdf.py');
    assert.ok(!projectPy.includes('similarityMethod'), 'scripts/data/project_rdf.py must not project similarityMethod');
    assert.ok(projectPy.includes("'caselawcategory'"), 'scripts/data/project_rdf.py must project caselawcategory');
    const expandPy = read('scripts/data/expand_support.py');
    assert.ok(!expandPy.includes('similarityMethod'), 'scripts/data/expand_support.py must not read similarityMethod');
    assert.ok(!expandPy.includes("'算出方法'"), 'scripts/data/expand_support.py must not emit 算出方法');
  });

  test('R249 2: core.detailPageUrl and core.courtDocument validate optional detail segment', () => {
    assert.equal(typeof core.detailPageUrl, 'function');
    assert.equal(core.detailPageUrl('95223'), 'https://www.courts.go.jp/hanrei/95223/detail2/index.html');
    assert.equal(core.detailPageUrl('100', 'detail4'), 'https://www.courts.go.jp/hanrei/100/detail4/index.html');
    assert.equal(core.detailPageUrl('9300', 'detail8'), 'https://www.courts.go.jp/hanrei/9300/detail8/index.html');
    assert.equal(core.detailPageUrl('94080', 'detail12'), 'https://www.courts.go.jp/hanrei/94080/detail12/index.html');

    for (const bad of ['', 'detail', 'detail2x', 'detail_2', '../detail2', 'detail2/foo', 'DETAIL2']) {
      assert.throws(() => core.detailPageUrl('95223', bad), bad);
      assert.throws(() => core.courtDocument(new URLSearchParams({ id: '95223', detail: bad })), bad);
    }
    assert.throws(() => core.detailPageUrl('abc', 'detail2'));

    const withoutDetail = core.courtDocument(new URLSearchParams({ id: '95223' }));
    assert.equal(withoutDetail.detail, undefined);
    const withDetail = core.courtDocument(new URLSearchParams({ id: '94080', detail: 'detail7' }));
    assert.equal(withDetail.detail, 'detail7');
    assert.equal(withDetail.support, true);

    const attUrl = 'https://www.courts.go.jp/osaka/vc-files/osaka/attachmentfile/attachmentfile-file-205662.pdf';
    const attWithDetail = core.courtDocument(new URLSearchParams({ id: '94080', attachment: attUrl, detail: 'detail4' }));
    assert.equal(attWithDetail.detail, 'detail4');
    assert.equal(attWithDetail.support, false);
    assert.equal(core.courtDocument(new URLSearchParams({ id: '94080', attachment: attUrl })).detail, undefined);

    assert.throws(() => core.courtDocument(new URLSearchParams('id=94080&detail=detail2&detail=detail4')));
  });

  test('R249 3: detail.ts passes detailN on trusted plain left-clicks for both 全文 and 添付文書*', () => {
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

    // Zero pre-click DOM scans & zero href mutations
    const idle = routeDetail('https://www.courts.go.jp/hanrei/94080/detail4/index.html', '全文', links94080, { click: false });
    assert.deepEqual(idle.before, { hrefs: links94080.map((l) => l.href), scans: 0, registered: true });
    assert.deepEqual(idle.opened, []);

    for (const d of ['detail2', 'detail3', 'detail4', 'detail5', 'detail6', 'detail7', 'detail8', 'detail12']) {
      for (const [page, id, links] of [
        [`https://www.courts.go.jp/hanrei/94080/${d}/index.html`, '94080', links94080],
        [`https://www.courts.go.jp/hanrei/97248/${d}/index.html?from=search`, '97248', links97248],
      ]) {
        const mainRes = routeDetail(page, '全文', links, { index: 0, nested: true });
        assert.equal(mainRes.prevented, true, `main prevented on ${page}`);
        assert.deepEqual(mainRes.hrefs, links.map((l) => l.href));
        assert.equal(mainRes.opened[0][0], `chrome-extension://example/viewer.html?id=${id}&detail=${d}`);
        assert.deepEqual(mainRes.opened[0].slice(1), ['_blank', 'noopener']);

        const attRes = routeDetail(page, '全文', links, { index: 1, nested: true, target: '' });
        assert.equal(attRes.prevented, true, `att prevented on ${page}`);
        assert.deepEqual(attRes.hrefs, links.map((l) => l.href));
        assert.equal(attRes.opened[0][0], `chrome-extension://example/viewer.html?id=${id}&attachment=${encodeURIComponent(links[1].href)}&detail=${d}`);
        assert.equal(attRes.opened[0][1], '_self');
      }
    }

    // Negative controls (modifier keys, non-left button, untrusted, named frame, invalid path, wrong dt, mismatched ID, wrong label/URL)
    const unchanged = (r, label) => {
      assert.equal(r.prevented, false, `must not prevent default: ${label}`);
      assert.equal(r.opened.length, 0, `must not open viewer: ${label}`);
    };
    const validPage = 'https://www.courts.go.jp/hanrei/97248/detail4/index.html';
    for (const ev of [{ ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { altKey: true }, { button: 1 }, { button: 2 }, { isTrusted: false }, { defaultPrevented: true }]) {
      unchanged(routeDetail(validPage, '全文', links97248, { index: 0, event: ev }), `main ${JSON.stringify(ev)}`);
      unchanged(routeDetail(validPage, '全文', links97248, { index: 1, event: ev }), `att ${JSON.stringify(ev)}`);
    }
    unchanged(routeDetail(validPage, '全文', links97248, { index: 0, target: 'named-frame' }), 'named-frame');
    unchanged(routeDetail(validPage, 'その他', links97248, { index: 0 }), 'wrong dt');
    unchanged(routeDetail(validPage, '全文', [{ label: '全文', href: links94080[0].href }, links97248[1]], { index: 0 }), 'mismatched main id');
    unchanged(routeDetail(validPage, '全文', [{ label: '資料', href: links97248[0].href }, links97248[1]], { index: 0 }), 'wrong main label');
    unchanged(routeDetail(validPage, '全文', [{ label: '全文', href: 'https://evil.test/hanrei-pdf-97248.pdf' }], { index: 0 }), 'wrong main origin');
    unchanged(routeDetail(validPage, '全文', [links97248[0], { label: '添付文書1', href: 'https://www.courts.go.jp/other.pdf' }], { index: 1 }), 'wrong att url');
    for (const badPage of [
      'https://www.courts.go.jp/hanrei/94080/detail/index.html',
      'https://www.courts.go.jp/hanrei/94080/detail2x/index.html',
      'https://www.courts.go.jp/hanrei/94080/detail_2/index.html',
    ]) {
      unchanged(routeDetail(badPage, '全文', links94080, { index: 0 }), badPage + ' main');
      unchanged(routeDetail(badPage, '全文', links94080, { index: 1 }), badPage + ' att');
    }
  });

  test('R249 4: support.caseRecord validates optional detail integer 2..8 and viewer prefers explicitDetail > record.detail > detail2', () => {
    const source = 'https://www.courts.go.jp/assets/hanrei/hanrei-pdf-100.pdf';
    assert.deepEqual(support.caseRecord({ '100': { source, groups: [] } }, '100'), { source, groups: [] });
    for (const d of [2, 3, 4, 5, 6, 7, 8]) {
      assert.deepEqual(support.caseRecord({ '100': { source, detail: d, groups: [] } }, '100'), { source, detail: d, groups: [] });
    }
    for (const bad of [1, 9, 0, -2, 2.5, 'detail2', null, true, '2']) {
      assert.throws(() => support.caseRecord({ '100': { source, detail: bad, groups: [] } }, '100'), String(bad));
    }
    assert.throws(
      () => support.caseRecord({ '100': { source: 'https://www.courts.go.jp/assets/hanrei/hanrei-pdf-101.pdf', detail: 4, groups: [] } }, '100'),
      /判例索引とPDFのIDが一致しません/,
    );

    const viewerTs = read('src/viewer.ts');
    assert.match(viewerTs, /\bdetailPageUrl\b/);
    assert.match(viewerTs, /\bexplicitDetail:\s*string\s*\|\s*undefined\b/);
    assert.match(viewerTs, /if\s*\(!explicitDetail\s*&&\s*record\?\.detail\s*!==\s*undefined\)\s*updateSourceLink\(`detail\$\{record\.detail\}`\);/);
    assert.ok(!viewerTs.includes('↗'), 'src/viewer.ts must not emit ↗');
    assert.ok(!viewerTs.includes('頁'), 'src/viewer.ts must not contain 頁');
  });

  test('R249 5: #about-rights places privacy notice as 3rd paragraph after MIT/GitHub', () => {
    const html = read('extension/viewer.html');
    const about = html.match(/<details id="about-rights"[^>]*>[\s\S]*?<\/details>/)?.[0] ?? '';
    const paragraphs = [...about.matchAll(/<p>([\s\S]*?)<\/p>/g)].map((m) => m[1]);
    assert.equal(
      paragraphs[0],
      '裁判所ウェブサイト「裁判例検索」に掲載されているPDFの閲覧・読解を支援するビューアです。PDFのテキスト化、画面表示の調整、事件に関する情報の表示などの機能を備えています。',
    );
    assert.match(paragraphs[1], /MIT ライセンス/);
    assert.match(paragraphs[1], /GitHub/);
    assert.equal(paragraphs[2], 'このアプリは、利用者のデータを収集・送信しません。');
    assert.equal([...about.matchAll(/<th scope="row">/g)].length, 5);
    assert.ok(about.includes('PDL 1.0</a> 準拠'));
  });

  test('Point (要旨) PDF URL helpers, courtDocument validation, detail.ts routing, and background.ts DNR rule', () => {
    assert.equal(core.pointPdfUrl('97715'), 'https://www.courts.go.jp/assets/hanrei/hanrei-point_pdf-97715.pdf');
    assert.equal(core.pointPdfId('https://www.courts.go.jp/assets/hanrei/hanrei-point_pdf-97715.pdf'), '97715');
    assert.equal(core.pointPdfId('https://www.courts.go.jp/assets/hanrei/hanrei-point_pdf-10483.pdf?v=1#p=2'), '10483');
    assert.equal(core.pointPdfId('https://www.courts.go.jp/assets/hanrei/hanrei-pdf-97715.pdf'), null);
    assert.equal(core.pointPdfId('https://evil.test/assets/hanrei/hanrei-point_pdf-97715.pdf'), null);
    assert.throws(() => core.pointPdfUrl('abc'));

    const pt = core.courtDocument(new URLSearchParams({ id: '97715', kind: 'point' }));
    assert.equal(pt.id, '97715');
    assert.equal(pt.source, 'https://www.courts.go.jp/assets/hanrei/hanrei-point_pdf-97715.pdf');
    assert.equal(pt.filename, 'hanrei-point-97715');
    assert.equal(pt.title, '裁判例 97715 要旨');
    assert.equal(pt.support, true);
    assert.equal(pt.detail, undefined);
    assert.equal(pt.defaultDetail, 'detail8');

    const ptDetail = core.courtDocument(new URLSearchParams({ id: '97715', kind: 'point', detail: 'detail8' }));
    assert.equal(ptDetail.detail, 'detail8');
    assert.equal(ptDetail.support, true);

    assert.equal(core.courtDocument(new URLSearchParams({ id: '97715' })).defaultDetail, 'detail2');
    for (const bad of ['', 'summary', 'main', 'POINT']) {
      assert.throws(() => core.courtDocument(new URLSearchParams({ id: '97715', kind: bad })), bad);
    }
    assert.throws(() => core.courtDocument(new URLSearchParams('id=97715&kind=point&kind=point')));
    assert.throws(() =>
      core.courtDocument(
        new URLSearchParams({
          id: '97715',
          kind: 'point',
          attachment: 'https://www.courts.go.jp/osaka/vc-files/osaka/attachmentfile/attachmentfile-file-205662.pdf',
        }),
      ),
    );

    // detail.ts click-only routing for 要旨 row
    const pointLinks = [{ label: '要旨', href: 'https://www.courts.go.jp/assets/hanrei/hanrei-point_pdf-97715.pdf' }];
    const detail8Page = 'https://www.courts.go.jp/hanrei/97715/detail8/index.html';
    const ok = routeDetail(detail8Page, '要旨', pointLinks, { index: 0, nested: true });
    assert.equal(ok.prevented, true);
    assert.deepEqual(ok.hrefs, [pointLinks[0].href]);
    assert.equal(ok.opened[0][0], 'chrome-extension://example/viewer.html?id=97715&kind=point&detail=detail8');
    assert.deepEqual(ok.opened[0].slice(1), ['_blank', 'noopener']);

    const selfOk = routeDetail(detail8Page, '要旨', pointLinks, { index: 0, target: '' });
    assert.equal(selfOk.prevented, true);
    assert.equal(selfOk.opened[0][1], '_self');

    const unchanged = (r, label) => {
      assert.equal(r.prevented, false, `must not intercept: ${label}`);
      assert.equal(r.opened.length, 0, `must not open: ${label}`);
    };
    for (const ev of [{ ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { altKey: true }, { button: 1 }, { button: 2 }, { isTrusted: false }, { defaultPrevented: true }]) {
      unchanged(routeDetail(detail8Page, '要旨', pointLinks, { index: 0, event: ev }), JSON.stringify(ev));
    }
    unchanged(routeDetail(detail8Page, '全文', pointLinks, { index: 0 }), 'wrong dt 全文 for 要旨');
    unchanged(routeDetail(detail8Page, '要旨', [{ label: '全文', href: pointLinks[0].href }], { index: 0 }), 'wrong label');
    unchanged(routeDetail(detail8Page, '要旨', [{ label: '要旨', href: 'https://www.courts.go.jp/assets/hanrei/hanrei-point_pdf-10483.pdf' }], { index: 0 }), 'mismatched id');
    unchanged(routeDetail(detail8Page, '要旨', pointLinks, { index: 0, target: 'named-frame' }), 'named frame');

    // background.ts registers both Rule 1 (full text) and Rule 2 (point summary)
    const bgSrc = read('src/background.ts');
    assert.match(bgSrc, /POINT_PDF_URL_PATTERN/);
    assert.match(bgSrc, /removeRuleIds:\s*\[1,\s*2\]/);
    assert.match(bgSrc, /id:\s*2/);
    assert.match(bgSrc, /\?id=\\\\1&kind=point/);
  });
});
