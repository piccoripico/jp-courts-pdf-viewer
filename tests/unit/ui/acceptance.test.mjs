import { describe } from 'node:test';
import * as _m0 from 'node:test';
import * as _m1 from 'node:assert/strict';
import * as _m2 from 'node:fs';
import * as _m3 from '../../../extension/js/layout/core.js';
import * as _m4 from '../../../extension/js/support/support.js';
import * as _m5 from '../../../extension/js/export/output.js';
import * as _m6 from '../../../extension/js/tables/table-layout.js';
import * as _m7 from 'node:vm';

describe('Core acceptance contracts and restoration independence', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const { readFileSync } = _m2;
  const core = _m3;
  const support = _m4;
  const markup=readFileSync(new URL('../../../extension/viewer.html',import.meta.url),'utf8');
  const r=(text,x,y,width=10)=>({text,x,y,width,height:10,dir:'ltr',hasEOL:false,transform:[10,0,0,10,x,y]});
  const raster={data:new Uint8ClampedArray(600*600*4).fill(255),width:600,height:600,scale:3};
  const page=raw=>core.makePage(1,200,200,raw,raster,[]);
  const texts=blocks=>blocks.map(b=>b.parts.map(p=>p.text).join(''));
  const restoration={leading:true,internal:true,paragraph:true};
  test('approved URL scope allows query and fragment, never a suffix path or other origin',()=>{
   const url='https://www.courts.go.jp/assets/hanrei/hanrei-pdf-9006.pdf';
   for(const suffix of ['', '?utm_source=chatgpt.com','?x=a/b#page=2','#page=2'])assert.equal(core.pdfId(url+suffix),'9006');
   for(const invalid of [url+'/x',url+'x','https://www.courts.go.jp.evil.test/assets/hanrei/hanrei-pdf-9006.pdf','https://www.courts.go.jp/assets/hanrei/hanrei-pdf-a.pdf?x=1'])assert.equal(core.pdfId(invalid),null);
  });
  test('warning is not a text export gate; no generated text is not success',()=>{
   const p=page([r('甲',10,20)]);p.issues.push('画像描画を含むページ');assert.equal(core.canExportText([p]),true);assert.equal(core.canExportText([page([])]),false);
  });
  test('font theme and restoration do not participate in either preset',()=>{
   assert.deepEqual(support.defaults.restoration,restoration);
   const changed={...support.defaults,theme:'dark',fontFamily:'serif',restoration:{leading:false,internal:true,paragraph:false}};
   assert.equal(support.currentReadingMode(support.manualSettings(support.defaults,changed)),'normal');
   assert.equal(support.currentReadingMode(support.settingsFrom(changed)),'normal');
   for(const p of [support.readingPreset('reading',changed),support.stylePreset('color',changed)]){assert.equal(p.fontFamily,'serif');assert.equal(p.theme,'dark');assert.deepEqual(p.restoration,changed.restoration);}
   assert.deepEqual(support.settingsFrom(JSON.parse(JSON.stringify(changed))).restoration,changed.restoration);
   assert.deepEqual(support.settingsFrom({restoration:{leading:0,internal:null,paragraph:false}}).restoration,{leading:true,internal:true,paragraph:false});
   assert.equal(support.settingsFrom({referenceStyles:{underline:'dotted'}}).referenceStyles.underline,'off');
  });
  test('all eight restoration combinations use the same source and preserve explicit characters',()=>{
   // Independent expected output: indentation is a geometric prefix, isolated ASCII
   // space is a wide source item, a physical wrap continues at the body margin.
   const p=page([r('前文。',10,20,30),r('甲',20,40),r(' ',30,40,10),r('乙丙丁戊己庚辛壬癸',40,40,90),r('続き。',10,60,30)]);
   const baseline=JSON.stringify(p);
   for(const leading of [false,true])for(const internal of [false,true])for(const paragraph of [false,true]){
    const options={leading,internal,paragraph};const got=texts(core.documentBlocks([structuredClone(p)],new Map(),options));
    const row=(leading?'　':'')+'甲'+(internal?'　':' ')+'乙丙丁戊己庚辛壬癸';
    assert.deepEqual(got,paragraph?['前文。',row+'続き。']:['前文。',row,'続き。'],JSON.stringify(options));
   }
   assert.equal(JSON.stringify(p),baseline);
   const explicit=page([r('甲　乙',10,20,30)]);assert.deepEqual(texts(core.documentBlocks([explicit],new Map(),{leading:false,internal:false,paragraph:false})),['甲　乙']);
  });
  test('parenthesized judge names preserve physical rows',()=>{
   const p=page([r('判断する。',10,20,50),r('(裁判長裁判官　甲',10,40,80),r('裁判官　乙)',10,60,50)]);
   assert.deepEqual(texts(core.documentBlocks([structuredClone(p)],new Map(),restoration)),['判断する。','(裁判長裁判官　甲\n裁判官　乙)']);
   assert.deepEqual(texts(core.documentBlocks([structuredClone(p)],new Map(),{...restoration,paragraph:false})),['判断する。','(裁判長裁判官　甲','裁判官　乙)']);
  });
  test('settings and warning placement follows approved UI contract',()=>{
   assert.ok(markup.indexOf('id="theme"')<markup.indexOf('id="font-family"')&&markup.indexOf('id="font-family"')<markup.indexOf('<h3>画面表示</h3>'));
   assert.ok(markup.includes('画面表示のプリセット'));assert.ok(markup.includes('線引き（下線）'));
   const select=markup.match(/<select id="style-underline"[^>]*>(.*?)<\/select>/s)[1];assert.deepEqual([...select.matchAll(/<option[^>]*>(.*?)<\/option>/g)].map(m=>m[1]),['下線＋文字色','下線＋マーカー','下線＋枠線','下線のみ']);
   for(const id of ['restore-leading','restore-internal','restore-paragraph'])assert.match(markup,new RegExp(`id="${id}"[^>]*role="switch"`));
   assert.ok(markup.includes('id="text"')&&!markup.includes('id="physical-tables"'));
   assert.ok(markup.indexOf('id="notice-panel"')<markup.indexOf('id="warning-list"')&&markup.indexOf('id="warning-list"')<markup.indexOf('</aside>'));
   assert.ok(!markup.includes('id="support-alert"'));
  });
  test('document title uses centered structural heading evidence but leaves front matter independent',()=>{
   const p=page([r('事件番号',10,20,40),r('判　決',85,40,30),r('当事者',40,60,30),r('主　文',85,80,30),r('甲。',10,100,20),r('判決',10,120,20)]);
   const b=core.documentBlocks([p],new Map());assert.deepEqual(b.map(x=>[x.kind,x.parts.map(t=>t.text).join('')]),[['paragraph','事件番号'],['heading','判　決'],['paragraph','当事者'],['heading','主　文'],['paragraph','甲。判決']]);
  });
  test('parenthesized naming wrap preserves physical newline and continuation indent',()=>{
   const p=page([r('判断する。',10,20,50),r('(裁判長裁判官　甲　裁判官',10,40,110),r('乙)',15,60,20)]);
   assert.deepEqual(texts(core.documentBlocks([p],new Map())),['判断する。','(裁判長裁判官　甲　裁判官\n 乙)']);
  });

  test('restoration choices never suppress layout diagnostics',()=>{
   const p=page([r('前文。',10,20,30),{...r('本文。',22.5,40,50),fontName:'bad'},r('後文。',10,60,50)]);
   for(const leading of [true,false]){const v=structuredClone(p);core.documentBlocks([v],new Map([['bad',null]]),{leading,internal:true,paragraph:true});assert.ok(v.issues.some(s=>s.includes('字下げの空白量が未解決')),JSON.stringify(v.issues));}
  });
});

describe('Non-modal tabs, standalone HTML, and error messages', () => {
  const { defaults : exportSettings } = _m4;
  const test = _m0.default;
  const assert = _m1.default;
  const { readFileSync } = _m2;
  const support = _m4;
  const core = _m3;
  const { exportsFor } = _m5;
  const h=readFileSync(new URL('../../../extension/viewer.html',import.meta.url),'utf8'),css=readFileSync(new URL('../../../extension/viewer.css',import.meta.url),'utf8');
  test('R012 tabs share a non-modal panel, overlay without reserved padding',()=>{
   assert.match(h,/id="settings"[^>]*aria-controls="settings-panel"/);assert.match(h,/id="side-panel"/);assert.match(h,/id="settings-panel"/);assert.doesNotMatch(h,/<dialog|settings-dialog/);assert.match(css,/\.support-tab\s*\{[^}]*font-size:16px/);assert.doesNotMatch(css,/max\(76px/);
   assert.match(h,/（機械的な処理のため元のPDFの内容と異なる場合があります。）/);assert.match(css,/\.support-disclaimer\s*\{[^}]*font-size:12px[^}]*text-align:right/);assert.doesNotMatch(h,/本文・主文・当事者欄・記名等の空白と印刷上の折返しを復元します/);assert.match(h,/<option value="lines">下線<\/option>/);assert.equal(support.defaults.referenceStyles.term,'dotted');
  });
  test('R012 remove generated qualifiers not content or meaning',()=>{
   assert.deepEqual(support.groupHeading('争点・判断（機械抽出）'),{label:'争点'});
   assert.deepEqual(support.groupHeading('罰条（罪名から推定）'),{label:'罰条（罪名から補ったもの）'});
   assert.deepEqual(support.issueFields('対応判示事項（機械対応）: 損害の額の推定\n判断箇所あり（機械推定）\n結論（機械推定・正確性未確認）: 棄却\n根拠文: 候補者について推定した。'),[{name:'争点の判示事項',value:'損害の額の推定'},{name:'その争点を判断したか',value:'あり'},{name:'争点の結論',value:'棄却'},{name:'争点の結論の文',value:'候補者について推定した。'}]);
  });
  test('R012 standalone HTML contains original body without generated header',()=>{
   const o=exportsFor({settings:exportSettings,id:'1',source:'https://example.invalid',html:'<p>甲<u>乙</u></p>',plain:'甲乙',markdown:'甲<u>乙</u>',json:'{}',pdf:new Uint8Array()});assert.match(o.html.data,/<main><p>甲<u>乙<\/u><\/p><\/main>/);assert.doesNotMatch(o.html.data,/<header|自動変換・未照合|example.invalid/);
  });
  const r=(text,x,y,width=10)=>({text,x,y,width,height:10,dir:'ltr',hasEOL:false,transform:[10,0,0,10,x,y]});
  const make=raw=>core.makePage(1,240,240,raw,{data:new Uint8ClampedArray(720*720*4).fill(255),width:720,height:720,scale:3},[]);
  const text=blocks=>blocks.map(b=>b.parts.map(p=>p.text).join(''));
  test('R012 front matter wrapped bracketed title and negative controls',()=>{
   const first='事件表示（原審　裁判所平';const second='成３０年（ワ）第１号）';
   const mk=(x=10,y=40,last=second)=>make([r('判決言渡',10,0,40),r(first,10,20,200),r(last,x,y,100),r('口頭弁論終結日',10,60,70),r('主文',100,80,20),r('本文',10,100,200)]);
   const p=mk();assert.deepEqual(text(core.documentBlocks([structuredClone(p)],new Map())).slice(0,3),['判決言渡',first+second,'口頭弁論終結日']);
   for(const a of [mk(30),mk(10,55),mk(10,40,'未閉鎖')])assert.equal(text(core.documentBlocks([a],new Map()))[1],first);
   assert.equal(text(core.documentBlocks([p],new Map(),{leading:true,internal:true,paragraph:false}))[1],first);
  });
  test('R012 approved user-facing error and warning messages',async()=>{
   const m=await import('../../../extension/js/support/messages.js');
   assert.equal(m.httpFailure(404),'pdf-not-found');assert.equal(m.httpFailure(410),'pdf-not-found');assert.equal(m.httpFailure(403),'pdf-denied');assert.equal(m.httpFailure(503),'pdf-server');assert.equal(m.httpFailure(429),'pdf-server');assert.equal(m.httpFailure(401),'pdf-http');
   assert.match(m.failureMessage('vendor-missing'),/必要なファイルが不足/);assert.match(m.failureMessage('pdf-page',3),/原本の3ページ/);
   assert.deepEqual(m.warningGroups([{number:2,issues:['行1: 文字間の空白量が未解決','行2: 抽出空白の幅が未解決']},{number:3,issues:['抽出テキストなし: 画像PDF/OCR対象外の可能性','画像描画を含むページ: 画像内文字・図表は未復元']},{number:5,issues:['unknown']}],[],new Set()).map(x=>[x.kind,x.pages]),[['画像',[3]],['文字抽出なし',[3]],['空白・字下げ',[2]],['その他の描画・配置',[5]]]);
  });
});

describe('Tab size, display presets, and reversible table joins', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const { readFileSync } = _m2;
  const { tableCellText } = _m6;
  const h=readFileSync(new URL('../../../extension/viewer.html',import.meta.url),'utf8'),css=readFileSync(new URL('../../../extension/viewer.css',import.meta.url),'utf8');
  test('R013 tab size, display presets and toolbar ordering',()=>{
   assert.match(css,/\.support-tab\s*\{[^}]*font-size:16px/);
   for(const id of ['quick-reading-mode','reading-mode']){const group=h.match(new RegExp(`<select id="${id}"[^>]*>[\\s\\S]*?<\\/select>`))[0];assert.match(group,/<option value="normal">標準表示<\/option>/);assert.match(group,/<option value="custom">カスタム表示<\/option>/);}
   assert.ok(h.indexOf('id="save-menu"')<h.indexOf('id="source"'));
  });
  const meta={id:'1',source:'https://www.courts.go.jp/assets/hanrei/hanrei-pdf-1.pdf',sha256:'a'.repeat(64),pdfjsVersion:'6.5.438'};
  function fixture(a='位置情報とユーザを誘導するためのコ',b='ンテンツとを関連付けて保持し、',opts={}){
   const raw=[{text:a,x:10,y:20,width:160,height:10,dir:'ltr',hasEOL:true,transform:[10,0,0,10,10,20]}, {text:b,x:10,y:46,width:140,height:10,dir:'ltr',hasEOL:true,transform:[10,0,0,10,10,46]}];
   Object.assign(raw[0],opts.a);Object.assign(raw[1],opts.b);
   const table={xs:[5,180],ys:[5,80],rows:[[[[0],[1]]]],boundarySpaces:[],marksResolved:true,literalRows:[[[{y:raw[0].y,rawLine:0,text:a,runs:[{operator:1,start:0,end:Array.from(a).length}]},{y:raw[1].y,rawLine:1,text:b,runs:[{operator:2,start:0,end:Array.from(b).length}]}]]]};
   const page={number:1,width:200,height:100,raw,paths:[],lines:[],issues:[],physicalTables:[table]};return {page,table};
  }
  test('R013 table projected line joining is reversible and physical proof unchanged',()=>{
   const {page,table}=fixture(),before=JSON.stringify(page),physical=table.literalRows[0][0].map(x=>x.text).join('\n'),logical=physical.replace('\n','');
   assert.equal(tableCellText(page,table,0,0,false),physical);
   assert.equal(tableCellText(page,table,0,0,true),logical);
   assert.equal(JSON.stringify(page),before);
  });
  test('R013 table meaningful or ambiguous boundaries are retained',()=>{
   for(const {page,table} of [fixture('前の行がここで終わります。'),fixture(undefined,'（２）　別項'),fixture(undefined,'　字下げ'),fixture('末尾に明示空白 '),fixture('abcdefghijk','lmnop'),fixture(undefined,undefined,{a:{width:50}}),fixture(undefined,undefined,{b:{x:21}}),fixture(undefined,undefined,{b:{y:60}}),fixture(undefined,undefined,{b:{height:12}}),fixture(undefined,undefined,{b:{dir:'ttb'}})]){
    const expected=table.literalRows[0][0].map(x=>x.text).join('\n');assert.equal(tableCellText(page,table,0,0,true),expected);
   }
   const {page,table}=fixture();delete table.marksResolved;assert.equal(tableCellText(page,table,0,0,true),table.literalRows[0][0].map(x=>x.text).join('\n'));
  });
});

describe('Notification tab and bundled font family catalog', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const { readFileSync } = _m2;
  const s = _m4;
  const markup=readFileSync(new URL('../../../extension/viewer.html',import.meta.url),'utf8');
  test('notification is a hidden third tab with its own warning table, not support or settings',()=>{
   assert.match(markup,/<button id="notice"[^>]*aria-controls="notice-panel"[^>]*hidden/);
   assert.match(markup,/<section id="notice-panel"[^>]*hidden>[\s\S]*?id="warning-list"[\s\S]*?<\/section>/);
   for(const id of ['support-panel','settings-panel'])assert.doesNotMatch(markup.match(new RegExp(`<section id="${id}"[\\s\\S]*?<\\/section>`))[0],/warning-list/);
  });
  test('new package family shares font selection and persistence without hardcoded family name',()=>{
   const entry={id:'bundled-example',family:'Example Mincho',label:'Example',kind:'serif'};
   try {
    assert.deepEqual(s.registerBundledFonts([entry]),[{id:entry.id,label:entry.label}]);
    assert.match(s.fonts[entry.id],/^"Example Mincho",/);assert.match(s.fonts[entry.id],/,serif$/);assert.doesNotMatch(s.fonts[entry.id],/system-ui|sans-serif/);
    assert.equal(s.settingsFrom({fontFamily:entry.id}).fontFamily,entry.id);
    assert.equal(s.readingPreset('reading',s.settingsFrom({fontFamily:entry.id})).fontFamily,entry.id);
   } finally {
    delete s.fonts[entry.id];
   }
  });
  test('built-in serif selections keep their family kind and invalid catalog is rejected atomically',()=>{
   for(const k of ['biz-mincho','biz-ud-mincho','yu-mincho']){assert.match(s.fonts[k],/,serif$/);assert.doesNotMatch(s.fonts[k],/sans-serif|system-ui/);}
   assert.equal(s.fonts.serif,'serif');
   const good={id:'bundled-other',family:'Other',label:'Other',kind:'sans'};
   assert.throws(()=>s.registerBundledFonts([good,{...good,id:'biz-udp'}]));assert.equal(Object.hasOwn(s.fonts,good.id),false);
  });
  test('font preparation accepts a caller-specified pinned manifest',()=>{
   const script=readFileSync(new URL('../../../scripts/assets/prepare_fonts.py',import.meta.url),'utf8');
   assert.match(script,/--manifest/);assert.match(script,/bundled-fonts/);assert.match(script,/families/);
  });
});

describe('Approved font choices, source identity, and click routing', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const { readFileSync } = _m2;
  const { runInNewContext } = _m7;
  const core = _m3;
  const { defaults,fonts,settingsFrom } = _m4;
  const { exportsFor } = _m5;
  const read=p=>readFileSync(new URL('../../../'+p,import.meta.url),'utf8');
  const sample=JSON.parse(read('tests/fixtures/detail-94080.json'));
  const manifest=JSON.parse(read('extension/manifest.json'));
  const expected=[['ブラウザ設定',['sans','serif']],['UDフォント（同梱）',['biz-ud','biz-udp','biz-ud-mincho','biz-mincho']],['一般',['meiryo','meiryo-ui','gothic','yu-mincho']]];
  test('F: exact ten font choices and groups; all other choices removed',()=>{
   const groups=[...read('extension/viewer.html').match(/<select id="font-family"[^>]*>[\s\S]*?<\/select>/)[0].matchAll(/<optgroup label="([^"]+)">([\s\S]*?)<\/optgroup>/g)].map(m=>[m[1],[...m[2].matchAll(/<option value="([^"]+)"/g)].map(n=>n[1])]);
   assert.deepEqual(groups,expected);assert.deepEqual(Object.keys(fonts).sort(),expected.flatMap(x=>x[1]).sort());assert.equal(defaults.fontFamily,'biz-ud');
   for(const id of expected.flatMap(x=>x[1]))assert.equal(settingsFrom({fontFamily:id}).fontFamily,id);
   for(const id of ['noto-serif-p','noto','ipa','yu-ui'])assert.equal(settingsFrom({fontFamily:id}).fontFamily,'biz-ud');
   assert.equal(fonts.sans,'sans-serif');assert.equal(fonts.serif,'serif');assert.doesNotMatch(read('src/export/presentation.ts')+read('src/viewer.ts')+read('extension/viewer.css')+read('src/export/output.ts'),/data-proportional|noto-serif-p|\.proportional/);
  });
  test('G: original source identity, same case and distinct document, full-only support',()=>{
   const main=core.courtDocument(new URLSearchParams({id:'94080'}));assert.equal(main.source,sample.links[0].href);assert.equal(main.support,true);assert.equal(main.filename,'hanrei-94080');
   for(const [i,l] of sample.links.slice(1).entries()){
    const d=core.courtDocument(new URLSearchParams({id:'94080',attachment:l.href}));assert.equal(d.source,l.href);assert.equal(d.support,false);assert.equal(d.filename,'attachmentfile-file-'+(205662+i));assert.match(d.title,/94080/);assert.match(d.title,new RegExp(String(205662+i)));
    const out=exportsFor({id:'94080',source:d.source,html:'<p>甲<u>乙</u></p>',markdown:'甲<u>乙</u>',plain:'甲乙',json:'{}',pdf:new Uint8Array([3]),settings:defaults});assert.match(out.html.data,new RegExp(String(205662+i)));assert.deepEqual(Object.keys(out),['markdown','html','plain','json','pdf']);assert.deepEqual(out.pdf.data,new Uint8Array([3]));
   }
   for(const url of ['',sample.links[1].href+'?x=1',sample.links[1].href.replace('www.courts.go.jp','evil.test'),sample.links[1].href.replace('vc-files/osaka','vc-files/tokyo'),sample.links[0].href,'https://www.courts.go.jp/other.pdf'])assert.throws(()=>core.courtDocument(new URLSearchParams({id:'94080',attachment:url})));
   assert.throws(()=>core.courtDocument(new URLSearchParams({id:'x',attachment:sample.links[1].href})));
  });
  test('G: query validation is shared by the viewer; missing and duplicate identities rejected',()=>{
   assert.throws(()=>core.courtDocument(new URLSearchParams()));
   assert.throws(()=>core.courtDocument(new URLSearchParams('id=94080&id=94080')));
   const p=new URLSearchParams({id:'94080',attachment:sample.links[1].href});p.append('attachment',sample.links[2].href);assert.throws(()=>core.courtDocument(p));
   assert.equal(core.courtDocument(new URLSearchParams({id:'94080'})).id,'94080');
   assert.match(read('src/viewer.ts'),/courtDocument\(new URLSearchParams\(location.search\)\)/);
  });
  function route(page,heading,links,{index=1,event={},target='_blank',nested=false,click=true}={}){
   let handler,scans=0,prevented=false;const opened=[];
   const anchors=links.map(x=>({href:x.href,textContent:x.label,target,closest:s=>s==='a[href]'?null:dd}));
   const dl={localName:'dl',querySelector:s=>{scans++;return s===':scope > dt'?{textContent:heading}:null;},querySelectorAll:s=>{scans++;return s===':scope > dd a[href]'?anchors:[];}};
   const dd={parentElement:dl,closest:s=>s==='dl'?dl:null};
   for(const a of anchors)a.closest=s=>s==='a[href]'?a:s==='dd'?dd:null;
   const loc=new URL(page);loc.assign=url=>opened.push([url,'_self']);
   const doc={querySelectorAll:()=>{scans++;return [dl];},addEventListener:(type,fn)=>{assert.equal(type,'click');handler=fn;}};
   const w={open:(url,name,features)=>opened.push([url,name,features])};
   const Element=class{};for(const a of anchors)Object.setPrototypeOf(a,Element.prototype);
   runInNewContext(read('extension/js/detail.js'),{URL,URLSearchParams,location:loc,document:doc,Element,window:w,chrome:{runtime:{getURL:p=>'chrome-extension://example/'+p}}});
   const before={hrefs:anchors.map(a=>a.href),scans,registered:!!handler};
   if(click&&handler&&anchors[index]){const el=nested?Object.assign(new Element(),{closest:s=>s==='a[href]'?anchors[index]:null}):anchors[index];handler({target:el,isTrusted:true,button:0,defaultPrevented:false,ctrlKey:false,metaKey:false,altKey:false,shiftKey:false,preventDefault:()=>{prevented=true;},...event});}
   return {before,hrefs:anchors.map(a=>a.href),opened,prevented};
  }
  test('G revised A: no scan or href mutation before click; click opens only the selected original',()=>{
   const hrefs=sample.links.map(x=>x.href);
   const idle=route(sample.page,sample.heading,sample.links,{click:false});assert.deepEqual(idle.before,{hrefs,scans:0,registered:true});assert.deepEqual(idle.hrefs,hrefs);assert.deepEqual(idle.opened,[]);
   for(let i=1;i<4;i++){const r=route(sample.page,sample.heading,sample.links,{index:i,nested:true});assert.deepEqual(r.hrefs,hrefs);assert.equal(r.prevented,true);assert.equal(r.opened.length,1);const u=new URL(r.opened[0][0]);assert.equal(u.protocol,'chrome-extension:');assert.equal(u.pathname,'/viewer.html');assert.equal(u.searchParams.get('id'),'94080');assert.equal(u.searchParams.get('attachment'),hrefs[i]);assert.equal(u.searchParams.get('detail'),'detail2');assert.deepEqual(r.opened[0].slice(1),['_blank','noopener']);}
   const self=route(sample.page,sample.heading,sample.links,{target:''});assert.equal(self.prevented,true);assert.equal(self.opened[0][1],'_self');
  });
  test('G revised A: preserve ordinary links and all excluded operations',()=>{
   const unchanged=(r,links)=>{assert.deepEqual(r.hrefs,links.map(x=>x.href));assert.deepEqual(r.opened,[]);assert.equal(r.prevented,false);};
   for(const event of [{ctrlKey:true},{metaKey:true},{shiftKey:true},{altKey:true},{button:1},{button:2},{isTrusted:false},{defaultPrevented:true}])unchanged(route(sample.page,sample.heading,sample.links,{event}),sample.links);
   const mainClick=route(sample.page,sample.heading,sample.links,{index:0});assert.deepEqual(mainClick.hrefs,sample.links.map(x=>x.href));assert.equal(mainClick.prevented,true);assert.equal(mainClick.opened[0][0],'chrome-extension://example/viewer.html?id=94080&detail=detail2');
   for(const event of [{ctrlKey:true},{metaKey:true},{shiftKey:true},{altKey:true},{button:1},{button:2},{isTrusted:false},{defaultPrevented:true}])unchanged(route(sample.page,sample.heading,sample.links,{index:0,event}),sample.links);
   unchanged(route(sample.page,sample.heading,sample.links,{target:'named-frame'}),sample.links);
   for(const [page,heading,links] of [[sample.page,'その他',sample.links],[sample.page.replace('94080','1'),sample.heading,sample.links],[sample.page.replace('www.courts.go.jp','evil.test'),sample.heading,sample.links],[sample.links[1].href,sample.heading,sample.links],[sample.page,sample.heading,sample.links.slice(1)]])unchanged(route(page,heading,links),links);
   const controls=[...sample.links.slice(0,1),{label:'資料',href:sample.links[1].href},{label:'添付文書4',href:'https://evil.test/attachmentfile-file-205662.pdf'},{label:'添付文書5',href:'https://www.courts.go.jp/other.pdf'}];for(let i=1;i<controls.length;i++)unchanged(route(sample.page,sample.heading,controls,{index:i}),controls);
   assert.deepEqual(manifest.permissions,['declarativeNetRequestWithHostAccess','clipboardWrite']);assert.deepEqual(manifest.content_scripts,[{matches:['https://www.courts.go.jp/hanrei/*/detail*/index.html','https://www.courts.go.jp/hanrei/*/detail*/index.html?*'],js:['js/detail.js'],run_at:'document_idle'}]);
   assert.match(read('src/viewer.ts'),/supportButton\.hidden\s*=\s*!documentInfo\.support/);assert.match(read('src/viewer.ts'),/if\s*\(documentInfo\.support\)\s*void loadSupport\(id\)/);
  });
});
