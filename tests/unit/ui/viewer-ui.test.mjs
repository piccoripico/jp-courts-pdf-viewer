import { describe } from 'node:test';
import * as _m0 from '../../../extension/js/support/support.js';
import * as _m1 from 'node:test';
import * as _m2 from 'node:assert/strict';
import * as _m3 from 'node:fs';
import * as _m4 from '../../../extension/js/tables/table-series.js';

describe('Viewer shell, inline matching, and settings validation', () => {
  const { defaults : exportSettings } = _m0;
  const test = _m1.default;
  const assert = _m2.default;
  const { readFileSync, existsSync } = _m3;
  const read=p=>readFileSync(new URL('../../../'+p,import.meta.url),'utf8');
  const manifest=JSON.parse(read('extension/manifest.json'));
  test('compact viewer shell and settings',()=>{
   const h=read('extension/viewer.html');
   for(const id of ['settings','settings-panel','theme','font-family','font-size','inline-support','support','support-panel','save-menu','operation-status'])assert.match(h,new RegExp(`id="${id}"`));
   assert.ok(manifest.icons['128']);assert.ok(existsSync(new URL('../../../extension/'+manifest.icons['128'],import.meta.url)));
   assert.match(read('extension/viewer.css'),/prefers-color-scheme:\s*dark/);
  });
  const support=()=>import('../../../extension/js/support/support.js');
  const output=()=>import('../../../extension/js/export/output.js');
  test('case index exact ID + source and missing/invalid data',async()=>{
   const {caseRecord,shardName}=await support();
   const row={source:'https://www.courts.go.jp/assets/hanrei/hanrei-pdf-95223.pdf',groups:[]};
   assert.equal(shardName('95223'),'23.json.gz');assert.equal(caseRecord({'95223':row},'95223'),row);
   assert.equal(caseRecord({},'95223'),null);
   assert.throws(()=>caseRecord({'95223':{...row,source:'https://example.com/95223.pdf'}},'95223'));
   assert.throws(()=>shardName('../23'));assert.throws(()=>caseRecord(null,'95223'));
  });
  test('inline matching preserves source ranges, width normalization, longest and ambiguity',async()=>{
   const {referenceMatcher}=await support();
   const entries=[{label:'刑訴法',key:'a'},{label:'刑訴法３２３条',key:'b'},{label:'被害者',key:'x'},{label:'被害者',key:'y'}];
   assert.deepEqual(referenceMatcher(entries)('刑訴法323条と被害者。刑訴法'),[{start:0,end:7,key:'b'},{start:12,end:15,key:'a'}]);
  });
  test('normalization never alters original text and rejects unsafe width expansion',async()=>{
   const {referenceMatcher}=await support();
   assert.deepEqual(referenceMatcher([{label:'平成',key:'x'},{label:'ABC',key:'y'}])('㍻とＡＢＣ。'),[{start:2,end:5,key:'y'}]);
  });
  test('exports preserve HTML underline, escaped metadata, and distinguish lossy text',async()=>{
   const {exportsFor}=await output();
   const x=exportsFor({settings:exportSettings,id:'95223',source:'https://www.courts.go.jp/assets/hanrei/hanrei-pdf-95223.pdf',html:'<p>甲<u>乙</u></p>',markdown:'甲<u>乙</u>\n',plain:'甲乙',json:'{}',pdf:new Uint8Array([1,2,3])});
   assert.deepEqual(Object.keys(x),['markdown','html','plain','json','pdf']);
   assert.match(x.html.data,/<u>乙<\/u>/);assert.doesNotMatch(x.html.data,/未照合/);assert.doesNotMatch(x.html.data,/https:\/\/www.courts.go.jp/);assert.equal(x.markdown.data,'甲<u>乙</u>\n');assert.equal(x.plain.data,'甲乙');assert.deepEqual(x.pdf.data,new Uint8Array([1,2,3]));
   assert.match(x.plain.label,/下線なし/);
  });
  test('settings validate font family, size and other values',async()=>{
   const {settingsFrom,defaults}=await support();assert.equal(defaults.fontFamily,'biz-ud');assert.equal(defaults.theme,'auto');assert.equal(defaults.fontSize,18);assert.equal(defaults.panelSide,'right');assert.equal(defaults.panelWidth,440);assert.equal(defaults.lineHeight,1.9);assert.equal(defaults.letterSpacing,0);assert.equal(defaults.paragraphSpacing,.9);assert.equal(defaults.readingWidth,'full');assert.equal(defaults.highContrast,false);assert.equal(defaults.inlineSupport,true);assert.deepEqual(defaults.referenceStyles,{underline:'off',law:'dotted',case:'dotted',term:'dotted'});assert.equal(defaults.readingMode,'normal');assert.equal(defaults.styleMode,'lines');
   assert.deepEqual(settingsFrom({theme:'dark',fontFamily:'serif',fontSize:20,inlineSupport:false}),{...defaults,theme:'dark',fontFamily:'serif',fontSize:20,inlineSupport:false,readingMode:'custom'});
   assert.deepEqual(settingsFrom({theme:'bad',fontFamily:'bad',fontSize:100,inlineSupport:1}),defaults);
   for(const fontFamily of ['sans','meiryo','gothic','serif'])assert.equal(settingsFrom({fontFamily}).fontFamily,fontFamily);
  });

  test('gzip shard decoder handles actual bytes and rejects corrupt data',async()=>{
   const {decodeShard}=await support();const {gzipSync}=await import('node:zlib');
   const data={'95223':{source:'https://www.courts.go.jp/assets/hanrei/hanrei-pdf-95223.pdf',groups:[]}};
   assert.deepEqual(await decodeShard(new Response(gzipSync(JSON.stringify(data)))),data);
   await assert.rejects(()=>decodeShard(new Response('invalid gzip')));
   await assert.rejects(()=>decodeShard(new Response(null)));
  });

  test('two display views only; source and settings direct; export formats retained',()=>{
   const h=read('extension/viewer.html');
   assert.deepEqual([...h.matchAll(/data-view="([^"]+)"/g)].map(m=>m[1]),['text','pdf']);
   assert.match(h,/data-view="text"[^>]*>テキスト<\/button>/);
   assert.ok(!h.includes('id="markdown"')&&!h.includes('id="raw"')&&!h.includes('document-meta'));
   assert.ok(!h.includes('id="more-menu"'));assert.match(h,/<a id="source"[^>]*>/);assert.match(h,/<button id="settings"[^>]*>/);
   for(const kind of ['copy','save'])for(const format of ['markdown','plain'])assert.ok(h.includes(`data-${kind}="${format}"`));
   assert.ok(h.includes('id="status"')&&h.includes('id="load-error"'));
  });
});

describe('Theme labels, font explanation, and about caveats', () => {
  const test = _m1.default;
  const assert = _m2.default;
  const { readFileSync } = _m3;
  const { fonts, defaults, fieldValue, entryCaption } = _m0;
  const read = name => readFileSync(new URL('../../../'+name, import.meta.url), 'utf8');
  const h = read('extension/viewer.html'), css = read('extension/viewer.css'), v = read('src/viewer.ts');
  const block = (selector) => [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(m => m[1].trim()===selector).map(m=>m[2]);
  const about = h.match(/<details id="about-rights"[^>]*>[\s\S]*?<\/details>/)[0];
  const tooltip = h.match(/id="font-fallback-help" role="tooltip">([^<]+)<\/span>/)[1];

  test('UI review: automatic theme is clear; unitless line height and em spacing remain distinct',()=>{
   assert.match(h,/<option value="auto">システム設定<\/option>/);
   assert.match(h,/id="label-line-height"[^>]*>行間<\/label>/);
   assert.match(h,/id="label-letter-spacing"[^>]*>字間 \(em\)<\/label>/);
   assert.match(h,/id="label-paragraph-spacing"[^>]*>段落間隔 \(em\)<\/label>/);
   assert.match(v,/bodyPresentation\(settings\)/);assert.match(read('src/export/presentation.ts'),/'--body-line':\s*String\(s\.lineHeight\)/);
   assert.equal(defaults.theme,'auto');assert.equal(defaults.lineHeight,1.9);
  });

  test('UI review: font explanation states both actual first-priority bundled fallbacks',()=>{
   assert.equal(tooltip,'ブラウザ既定はブラウザのフォント設定に従います。個別指定のフォントが使えない場合は、ゴシック系は BIZ UDゴシック、明朝系は BIZ UD明朝を優先して表示します。');
   assert.match(h,/aria-describedby="font-fallback-help"/);assert.match(css,/\.font-help:focus-within/);
   const serif=['biz-mincho','biz-ud-mincho','yu-mincho','serif'];
   for(const [id,stack] of Object.entries(fonts)){
    if(id==='sans'||id==='serif'){assert.equal(stack,id==='sans'?'sans-serif':'serif');continue;}
    const preferred=serif.includes(id)?'"BIZ UDMincho"':'"BIZ UDGothic"';
    const expectedIndex=(id==='biz-ud'||id==='biz-ud-mincho')?0:1;
    assert.equal(stack.split(',').indexOf(preferred),expectedIndex,id);
   }
   assert.equal(defaults.fontFamily,'biz-ud');
  });

  test('UI review: both color headers left-aligned, no changes to color inputs',()=>{
   assert.match(css,/\.style-column-labels \.style-values span:not\(:first-child\)\s*\{[^}]*text-align:left/);
   assert.doesNotMatch(css,/\.style-column-labels[^{}]*\{[^}]*text-align:right/);
   assert.equal([...h.matchAll(/id="color-(?:underline|law|case|term)-(?:light|dark)"/g)].length,8);
  });

  test('UI review: underline and support disclaimer exact wording',()=>{
   assert.match(h,/id="label-style-underline"[^>]*>線引き（下線）<\/label>/);
   assert.doesNotMatch(h,/線引き（裁判書の下線）/);
   assert.match(h,/<p class="support-disclaimer">（機械的な処理のため元のPDFの内容と異なる場合があります。）<\/p>/);
  });

  test('UI review: about has source and caution sections without mixing caveats into source rows',()=>{
   assert.deepEqual([...about.matchAll(/<h4>([^<]+)<\/h4>/g)].map(m=>m[1]),['出典','利用上の注意']);
   const [sources,cautions] = about.split('<h4>利用上の注意</h4>');assert.ok(cautions);
   for(const url of ['https://github.com/piccoripico/jp-courts-pdf-viewer','https://github.com/piccoripico/jp-courts-pdf-viewer/blob/main/LICENSE','https://www.courts.go.jp/hanrei/search1/index.html','https://github.com/JurisInformaticsCenter/KGraphNavi/releases/tag/caselaw-data-2026.12','https://github.com/piccoripico/hanrei-publications-toc-list/releases/tag/v3.0.0','https://www.ndl.go.jp/sitepolicy/terms','https://creativecommons.org/licenses/by/4.0/','https://creativecommons.org/licenses/by-sa/4.0/','https://www.apache.org/licenses/LICENSE-2.0','https://openfontlicense.org/open-font-license-official-text/'])assert.ok(sources.includes(`href="${url}"`),url);
   for(const text of ['2026年12月版','v3.0.0','PDL 1.0','MIT ライセンス','Apache License 2.0','CC BY 4.0','CC BY-SA 4.0','SIL Open Font License 1.1','6.5.438'])assert.ok(sources.includes(text),text);
   assert.match(sources,/>GitHub<\/a>/);assert.equal([...sources.matchAll(/<th scope="row">/g)].length,5);assert.doesNotMatch(sources,/notice\.html/);
   assert.ok(!sources.includes('情報の正確性については、'));assert.match(cautions,/^\s*<p>情報の正確性については、必要に応じて元のPDFや出典をご確認ください。<\/p>\s*<\/details>$/);
  });

  test('UI review: same selected marker for all tabs, independent of hover and focus',()=>{
   const b=block('.support-tab[aria-expanded="true"]::after');assert.equal(b.length,1);
   assert.match(b[0],/content:""/);assert.match(b[0],/position:absolute/);assert.match(b[0],/border:3px solid currentColor/);assert.match(b[0],/inset:2px/);assert.match(b[0],/pointer-events:none/);
   assert.match(css,/\.support-tab\s*\{[^}]*position:relative/);
   assert.match(css,/#support\s*\{[^}]*background:var\(--accent\)/);assert.match(css,/#notice\s*\{[^}]*background:var\(--warn-bg\)/);
   assert.doesNotMatch(css,/#(?:support|notice)[^{}]*aria-expanded=true/);assert.doesNotMatch(css,/:hover[^{}]*,\s*\.support-tab\[aria-expanded/);
   assert.match(css,/button:focus-visible[^{}]*\{[^}]*outline:2px solid var\(--accent\)/);assert.match(css,/\.support-tab\[aria-expanded="true"\]::after\s*\{border-color:Highlight\}/);
   assert.match(v,/button\.setAttribute\('aria-expanded',\s*String\(key\s*===\s*panel\)\)/);
  });

  test('existing source linebreaks remain literal; no inference from enumerators',()=>{
   for(const title of ['判示事項','裁判要旨','判示事項の要旨','主な争点（裁判所メタデータ）','参照法条（裁判所メタデータ）']){
    for(const text of ['一 甲 二 乙 三 丙','一 甲\n二 乙\n三 丙','例：一 二 三','第1条 第2条']){assert.equal(fieldValue(title,text),null);assert.equal(entryCaption(title,text),text);}
   }
   assert.match(css,/\.field-value\.narrative\s*\{[^}]*white-space:pre-wrap/);
   assert.match(v,/parent\.append\(document\.createTextNode\(label\)\)/);
  });

  test('UI review: approved caution is exactly one sentence',()=>{
   const paragraphs=[...about.split('<h4>利用上の注意</h4>')[1].matchAll(/<p>([^<]+)<\/p>/g)].map(m=>m[1]);
   assert.deepEqual(paragraphs,['情報の正確性については、必要に応じて元のPDFや出典をご確認ください。']);
  });

  test('UI review: bundled font group label uses the approved term',()=>{
   const select=h.match(/<select id="font-family"[^>]*>[\s\S]*?<\/select>/)[0];
   assert.deepEqual([...select.matchAll(/<optgroup label="([^"]+)">/g)].map(m=>m[1]),['ブラウザ設定','UDフォント（同梱）','一般']);
  });
});

describe('Default UD font family and terminology consistency', () => {
  const test = _m1.default;
  const assert = _m2.default;
  const { readFileSync,existsSync } = _m3;
  const { defaults,settingsFrom,fonts } = _m0;
  const read=p=>readFileSync(new URL('../../../'+p,import.meta.url),'utf8');
  const html=read('extension/viewer.html'),css=read('extension/viewer.css'),viewer=read('src/viewer.ts');
  const pdf='\u5143\u306ePDF';
  test('R057 default family is fixed-width UD; explicit choices and fallback retained',()=>{
   assert.equal(defaults.fontFamily,'biz-ud');assert.equal(settingsFrom({}).fontFamily,'biz-ud');assert.equal(settingsFrom({fontFamily:'biz-udp'}).fontFamily,'biz-udp');
   assert.match(html,/<optgroup label="UD\u30d5\u30a9\u30f3\u30c8\uff08\u540c\u68b1\uff09">/);assert.match(html,/<option value="biz-ud">BIZ UD\u30b4\u30b7\u30c3\u30af\uff08\u65e2\u5b9a\uff09<\/option>/);
   assert.match(css,/--body-font:"BIZ UDGothic","Meiryo",/);assert.match(fonts.meiryo,/^"Meiryo","BIZ UDGothic",/);
  });
  test('R247 categories place 判例解説・記事 second',()=>{
   const expected=['\u4e8b\u4ef6\u60c5\u5831','\u5224\u4f8b\u89e3\u8aac\u30fb\u8a18\u4e8b','\u4e89\u70b9','\u6cd5\u4ee4','\u5224\u4f8b','\u88c1\u5224\u5b98','\u8ad6\u70b9\u30fb\u30ad\u30fc\u30ef\u30fc\u30c9','\u5211\u4e8b\u30fb\u77e5\u8ca1\u60c5\u5831','PDF\u54c1\u8cea'];
   assert.deepEqual([...viewer.match(/const order\s*=\s*\[([^\]]+)\]/)[1].matchAll(/'([^']+)'/g)].map(m=>m[1]),expected);
  });
  test('R057 header preset retains native accessible keyboard control',()=>{
   const h=html.match(/<header class="toolbar">[\s\S]*?<\/header>/)[0];
   assert.match(h,/<select id="quick-reading-mode" aria-label="\u753b\u9762\u8868\u793a\u306e\u30d7\u30ea\u30bb\u30c3\u30c8"[^>]*>/);assert.ok(h.indexOf('data-view="pdf"')<h.indexOf('id="quick-reading-mode"')&&h.indexOf('id="quick-reading-mode"')<h.indexOf('id="save-menu"'));assert.doesNotMatch(h,/autofocus|tabindex="[1-9]/);assert.match(css,/select:focus-visible/);
  });
  test('R248 source table and links, no notice pages',()=>{
   const a=html.match(/<details id="about-rights"[\s\S]*?<\/details>/)[0];
   assert.equal([...a.matchAll(/<th scope="row">/g)].length,5);assert.match(a,/https:\/\/www\.courts\.go\.jp\/hanrei\/search1\/index\.html/);assert.match(a,/\/blob\/main\/LICENSE/);assert.match(a,/>GitHub<\/a>/);assert.match(a,/PDFのテキスト化、画面表示の調整、事件に関する情報の表示/);assert.match(a,/このアプリは、利用者のデータを収集・送信しません。/);assert.match(a,/PDF\u3092\u30c0\u30a6\u30f3\u30ed\u30fc\u30c9\u3057\u3001\u7aef\u672b\u5185\u3067\u51e6\u7406\u3057\u3066\u3044\u307e\u3059\u3002/);
   assert.doesNotMatch(a,/notice\.html|\u516c\u958b\u4e88\u5b9a|\u30ec\u30dd\u30b8\u30c8\u30ea|<thead/);assert.match(css,/\.about-table th\s*\{width:40%\}/);
   for(const p of ['data/notices/notice.html','data/notices/names/notice.html'])assert.ok(!existsSync(new URL('../../../'+p,import.meta.url)),p);
  });
  test('R057 user-facing PDF name is consistent; output data is not modified',()=>{
   for(const f of ['extension/viewer.html','src/support/messages.ts','src/viewer.ts','src/layout/core.ts','src/export/output.ts','src/support/support.ts'])assert.doesNotMatch(read(f),/\u539f\u672cPDF|\u539f\u6587PDF|PDF\u539f\u672c/);
   assert.ok(html.includes(pdf));assert.ok(read('src/export/output.ts').includes(pdf));
  });
});

describe('Reading controls, font range, and reference classes', () => {
  const test = _m1.default;
  const assert = _m2.default;
  const { readFileSync } = _m3;
  const h=readFileSync(new URL('../../../extension/viewer.html',import.meta.url),'utf8');
  const css=readFileSync(new URL('../../../extension/viewer.css',import.meta.url),'utf8');
  const s=()=>import('../../../extension/js/support/support.js');
  test('reading controls, local UD font options, 6-64px and panel settings',async()=>{
   const {settingsFrom,fonts,defaults}=await s();
   assert.equal(defaults.panelSide,'right');assert.equal(settingsFrom({panelSide:'left'}).panelSide,'left');assert.equal(settingsFrom({panelSide:'invalid'}).panelSide,'right');
   assert.equal(settingsFrom({fontSize:64}).fontSize,64);assert.equal(settingsFrom({fontSize:65}).fontSize,18);assert.equal(settingsFrom({fontSize:6}).fontSize,6);
   assert.ok(!Object.hasOwn(fonts,'ud-kyokasho-np'));
   for(const id of ['reading-mode','line-height','letter-spacing','paragraph-spacing','reading-width','high-contrast','panel-side','style-law','style-case','style-term'])assert.match(h,new RegExp('id="'+id+'"'));
   assert.equal(settingsFrom({lineHeight:2.4,letterSpacing:0.1,paragraphSpacing:1.5,readingWidth:'narrow',highContrast:true}).lineHeight,2.4);
   assert.equal(settingsFrom({referenceStyles:{law:'background',case:'off',term:'outline'}}).referenceStyles.case,'off');
   assert.match(h,/class="skip-link"/);assert.match(css,/forced-colors:\s*active/);assert.match(css,/prefers-reduced-motion/);
  });
  test('one header, internal edge support tab and no footer',()=>{
   assert.doesNotMatch(h,/<footer/);assert.match(h,/<button id="support"[^>]*class="support-tab"/);assert.match(h,/class="main-region"/);
   assert.doesNotMatch(css,/grid-row\s*:\s*[23]/);assert.match(css,/writing-mode:\s*vertical-rl/);assert.match(css,/scrollbar-gutter:\s*auto/);
   assert.match(h,/id="about-rights"/);assert.doesNotMatch(h,/href="data\/(?:names\/)?NOTICE\.txt"/);
  });
  test('reference classes, explicit statute alias, no factual terms or unsupported longer suffix',async()=>{
   const {candidatesFor,referenceMatcher}=await s();
   const source='https://www.courts.go.jp/assets/hanrei/hanrei-pdf-95223.pdf';
   const record={source,groups:[{title:'\u53c2\u7167\u6cd5\u4ee4',items:[{id:'L/323AC0000000131_405',core:true,label:'\u5211\u4e8b\u8a34\u8a1f\u6cd5405\u6761',match:'\u5211\u4e8b\u8a34\u8a1f\u6cd5405\u6761',url:'https://laws.e-gov.go.jp/law/323AC0000000131'}]},{title:'\u8ad6\u70b9\u30ad\u30fc\u30ef\u30fc\u30c9',items:[{label:'\u4f1d\u805e\u8a3c\u62e0',match:'\u4f1d\u805e\u8a3c\u62e0'},{label:'\u88ab\u5bb3\u8005',match:'\u88ab\u5bb3\u8005'}]},{title:'\u4e8b\u6848\u30ad\u30fc\u30ef\u30fc\u30c9',items:[{label:'\u75c5\u9662',match:'\u75c5\u9662'}]},{title:'\u5f15\u7528\u5224\u4f8b\uff08\u7167\u5408\u6e08\u307f\uff09',items:[{label:'\u4ee4\u548c5(\u3042)237',match:'\u4ee4\u548c5(\u3042)237',url:source}]}]};
   const cs=candidatesFor(record);assert.ok(cs.some(x=>x.label==='\u5211\u8a34\u6cd5405\u6761'&&x.kind==='law'));
   assert.ok(cs.some(x=>x.label==='\u4f1d\u805e\u8a3c\u62e0'&&x.kind==='term'));assert.ok(cs.some(x=>x.kind==='case'));
   assert.ok(!cs.some(x=>['\u88ab\u5bb3\u8005','\u75c5\u9662'].includes(x.label)));
   assert.equal(referenceMatcher(cs)('\u5211\u8a34\u6cd5\uff14\uff10\uff15\u6761')[0]?.key,'g0-0');assert.equal(referenceMatcher(cs)('\u5211\u8a34\u6cd5405\u6761\u306e2').length,0);
  });
  test('no relative-only law candidate, official metadata supports exact explicit references',async()=>{
   const {candidatesFor,referenceMatcher}=await s();const record={source:'https://www.courts.go.jp/assets/hanrei/hanrei-pdf-95223.pdf',groups:[{title:'\u53c2\u7167\u6cd5\u6761\uff08\u88c1\u5224\u6240\u30e1\u30bf\u30c7\u30fc\u30bf\uff09',items:[{label:'\u5211\u8a34\u6cd5323\u67612\u53f7\u3001\u540c\u6cd5405\u6761'}]}]};const cs=candidatesFor(record);
   assert.equal(referenceMatcher(cs)('\u5211\u8a34\u6cd5\uff13\uff12\uff13\u6761\uff12\u53f7').length,1);assert.equal(referenceMatcher(cs)('\u540c\u6cd5405\u6761').length,0);
  });
});

describe('Header symmetry, non-modal support, and fixed notifications', () => {
  const test = _m1.default;
  const assert = _m2.default;
  const { readFileSync } = _m3;
  const read=p=>readFileSync(new URL('../../../'+p,import.meta.url),'utf8');
  const h=read('extension/viewer.html'),css=read('extension/viewer.css');
  test('local typefaces and six pixel range',async()=>{
   const {fonts,settingsFrom}=await import('../../../extension/js/support/support.js');
   for(const f of ['biz-udp','biz-ud','meiryo-ui','meiryo','gothic','yu-mincho','biz-mincho','biz-ud-mincho'])assert.ok(Object.hasOwn(fonts,f),f);
   assert.equal(fonts.sans,'sans-serif');assert.match(fonts['meiryo-ui'],/^"Meiryo UI"/);
   assert.equal(settingsFrom({fontSize:6}).fontSize,6);assert.equal(settingsFrom({fontSize:5}).fontSize,18);assert.equal(settingsFrom({fontSize:26}).fontSize,26);
   assert.match(h,/id="font-size"[^>]*min="6"/);assert.match(h,/value="auto">システム設定/);
  });
  test('direct settings and source; symmetric header and non-modal support',()=>{
   assert.doesNotMatch(h,/id="more-menu"/);assert.match(h,/<a id="source"[^>]*>/);assert.match(h,/<button id="settings"[^>]*aria-label="設定"/);
   assert.match(h,/<aside id="side-panel"[^>]*hidden/);assert.doesNotMatch(h,/<dialog id="support-dialog"/);assert.match(css,/grid-template-columns:\s*minmax\(0,1fr\) auto minmax\(0,1fr\)/);
   assert.doesNotMatch(read('src/viewer.ts'),/supportDialog\.showModal|supportDialog\.close/);
  });
  test('all notifications are outside the scrolling document and fixed',()=>{
   const notifications=h.match(/<div id="notifications"[\s\S]*?<\/section>/)?.[0];assert.ok(notifications);
   for(const id of ['status','operation-status'])assert.match(notifications,new RegExp(`id="${id}"`));
   assert.doesNotMatch(notifications,/id="(?:warnings|support-alert)"/);
   assert.match(css,/\.notifications\s*\{[^}]*position:\s*fixed/);
  });
});

describe('Sidebar bounds, presets, and export menu ordering', () => {
  const { defaults : exportSettings } = _m0;
  const test = _m1.default;
  const assert = _m2.default;
  const { readFileSync } = _m3;
  const read=p=>readFileSync(new URL('../../../'+p,import.meta.url),'utf8');
  const h=read('extension/viewer.html'),css=read('extension/viewer.css');
  const support=()=>import('../../../extension/js/support/support.js');
  test('explicit approved PNG favicon and header order, same modes',()=>{
   for(const n of [16,32,48])assert.match(h,new RegExp(`rel="icon"[^>]*sizes="${n}x${n}"[^>]*href="icons/icon-${n}.png"`));
   assert.ok(h.indexOf('id="quick-reading-mode"')>0&&h.indexOf('id="quick-reading-mode"')<h.indexOf('id="save-menu"')&&h.indexOf('id="save-menu"')<h.indexOf('id="source"'));
   for(const id of ['quick-reading-mode','reading-mode']){const select=h.match(new RegExp(`<select[^>]*id="${id}"[\\s\\S]*?<\\/select>`))[0];assert.match(select,/拡大表示/);assert.match(select,/ゆったり表示/);assert.doesNotMatch(select,/弱視支援|読みやすさ支援/);}
  });
  test('sidebar uses internal edge, width bounds, separator, no redundant header',async()=>{
   assert.match(h,/id="panel-resizer"[^>]*role="separator"/);assert.doesNotMatch(h,/id="support-close"|id="support-title"/);
   assert.match(css,/right:var\(--scrollbar-width/);assert.match(css,/\.panel-tabs\s*\{[^}]*position:absolute/);
   const {settingsFrom,defaults,panelBounds,effectivePanelWidth}=await support();assert.equal(defaults.panelWidth,440);assert.equal(settingsFrom({panelWidth:319}).panelWidth,440);assert.equal(settingsFrom({panelWidth:760}).panelWidth,760);
   assert.deepEqual(panelBounds(1440),{min:320,max:760});assert.deepEqual(panelBounds(800),{min:320,max:432});assert.equal(effectivePanelWidth(760,800),432);assert.equal(effectivePanelWidth(440,1440),440);
  });
  test('mode derives from all preset parameters, unrelated settings do not change it',async()=>{
   const {readingPreset,currentReadingMode,defaults}=await support();assert.equal(currentReadingMode(defaults),'normal');const a=readingPreset('low-vision',{...defaults,theme:'dark',panelWidth:600});assert.equal(currentReadingMode(a),'low-vision');assert.equal(a.panelWidth,600);assert.equal(currentReadingMode({...a,fontSize:33}),'custom');assert.equal(currentReadingMode(readingPreset('reading',a)),'reading');
  });
  test('ELR-like field rows and provenance do not erase semantic qualifiers',async()=>{
   const {groupHeading,fieldValue}=await support();assert.deepEqual(groupHeading('参照法令'),{label:'参照している法令'});assert.deepEqual(groupHeading('判例変更（変更した先例・機械抽出）'),{label:'この判例が変更した判例'});assert.deepEqual(groupHeading('事件の分類（機械推定を含む）'),{label:'事件の分類'});assert.deepEqual(groupHeading('判示事項'),{label:'判示事項'});
   assert.deepEqual(fieldValue('事件情報','事件番号: 令和5年'),{name:'事件番号',value:'令和5年'});assert.deepEqual(fieldValue('事件情報','掲載誌: A: B'),{name:'掲載誌',value:'A: B'});assert.equal(fieldValue('判示事項','例: 本文'),null);
   assert.match(css,/\.field-table/);assert.doesNotMatch(css,/\.provenance-badge/);
  });
  test('approved export order and removed raw-only export, settings rows',async()=>{
   assert.deepEqual([...h.matchAll(/class="export-row"><span>([^<]+)/g)].map(x=>x[1]),['テキスト（書式付き）','テキスト（書式・下線なし）','Markdown','HTML','JSON','元のPDF']);assert.doesNotMatch(h,/data-(?:copy|save)="raw"/);
   const {exportsFor}=await import('../../../extension/js/export/output.js');assert.deepEqual(Object.keys(exportsFor({settings:exportSettings,id:'1',source:'https://example.test/',html:'',markdown:'',plain:'',json:'',pdf:new Uint8Array()})),['markdown','html','plain','json','pdf']);
   assert.match(h,/<h3>画面表示<\/h3>/);assert.match(h,/class="settings-row"/);assert.doesNotMatch(h,/UD書体が未導入の場合/);assert.match(h,/<details id="about-rights"[^>]*>[\s\S]*<h4>利用上の注意<\/h4>\s*<p>情報の正確性については、必要に応じて元のPDFや出典をご確認ください。<\/p>\s*<\/details>/);
  });

  test('R082 spacious reading centers the document container and retains inline page images',()=>{
   assert.match(css,/\.document \{margin:0 auto;/);
   assert.doesNotMatch(css,/\.page-images\s*\{/);
   assert.doesNotMatch(h,/id="page-images"/);
   assert.doesNotMatch(css,/\.document[^}]*text-align:\s*center/u);
  });
});

describe('Font groups, custom presets, and theme contrast', () => {
  const test = _m1.default;
  const assert = _m2.default;
  const { readFileSync } = _m3;
  const read=p=>readFileSync(new URL('../../../'+p,import.meta.url),'utf8');
  const h=read('extension/viewer.html'), css=read('extension/viewer.css');
  const s=()=>import('../../../extension/js/support/support.js');
  test('Approved three font groups; default and local family choices',async()=>{
   const {defaults,fonts}=await s();assert.equal(defaults.fontFamily,'biz-ud');
   const select=h.match(/<select id="font-family"[^>]*>[\s\S]*?<\/select>/)[0];
   const groups=select.match(/<optgroup[^>]*>[\s\S]*?<\/optgroup>/g).map(x=>[...x.matchAll(/<option value="([^"]+)"/g)].map(m=>m[1]));
   assert.deepEqual(groups,[['sans','serif'],['biz-ud','biz-udp','biz-ud-mincho','biz-mincho'],['meiryo','meiryo-ui','gothic','yu-mincho']]);assert.ok(groups.flat().every(k=>Object.hasOwn(fonts,k)));assert.ok(!Object.keys(fonts).some(k=>k.startsWith('ud-kyokasho')));
  });
  test('reading presets persist explicit custom even if values match a preset',async()=>{
   const {defaults,readingPreset,currentReadingMode,settingsFrom,manualSettings}=await s();
   const a=manualSettings(defaults,{...defaults,fontSize:19});assert.equal(currentReadingMode(a),'custom');const b=manualSettings(a,{...a,fontSize:18});assert.equal(currentReadingMode(b),'custom');assert.equal(currentReadingMode(settingsFrom(JSON.parse(JSON.stringify(b)))),'custom');assert.equal(currentReadingMode(readingPreset('normal',b)),'normal');assert.equal(currentReadingMode(manualSettings(defaults,{...defaults,theme:'dark'})),'normal');
  });
  test('style preset colors and original underline, custom state and validation',async()=>{
   const {defaults,settingsFrom,stylePreset,currentStyleMode,manualSettings}=await s();assert.equal(defaults.referenceStyles.underline,'off');assert.equal(defaults.referenceStyles.term,'dotted');assert.equal(currentStyleMode(defaults),'lines');
   const changed=manualSettings(defaults,{...defaults,referenceColors:{...defaults.referenceColors,law:{light:'#123456',dark:'#abcdef'}}});assert.equal(currentStyleMode(changed),'custom');assert.equal(currentStyleMode(settingsFrom({...changed,referenceColors:defaults.referenceColors})),'custom');assert.equal(currentStyleMode(stylePreset('color',changed)),'color');assert.equal(stylePreset('color',changed).referenceStyles.term,'color');assert.equal(settingsFrom({referenceColors:{law:{light:'red',dark:'#123456'}}}).referenceColors.law.light,defaults.referenceColors.law.light);
   for(const kind of ['law','case','term','underline']){const m=h.match(new RegExp(`<select id="style-${kind}"[^>]*>[\\s\\S]*?<\\/select>`))[0];assert.deepEqual([...m.matchAll(/<option value="[^"]+">([^<]+)/g)].map(x=>x[1]),kind==='underline'?['下線＋文字色','下線＋マーカー','下線＋枠線','下線のみ']:['文字色','下点線','マーカー','枠線','無効']);for(const theme of ['light','dark'])assert.match(h,new RegExp(`id="color-${kind}-${theme}"[^>]*type="color"`));}
   assert.match(h,/線引き（下線）/);assert.match(h,/id="style-preset"/);assert.match(h,/ライト/);assert.match(h,/ダーク/);
  });
  test('consistent UI font, more readable size and no visible header preset label',()=>{
   assert.match(h,/id="quick-reading-mode" aria-label="画面表示のプリセット"/);assert.doesNotMatch(h,/<label for="quick-reading-mode">/);assert.match(h,/<label id="label-reading-mode"[^>]*>画面表示のプリセット/);assert.match(css,/font-family:var\(--body-font\)/);assert.match(css,/font-size:18px/);assert.match(css,/data-underline-style=color/);assert.match(css,/\.reference\[data-style=color\]/);
  });
  // Compute WCAG luminance independently of CSS rendering. Check shipped defaults, not arbitrary user colors.
  test('default text, marks and control boundaries have sufficient contrast in both themes',async()=>{
   const {defaults}=await s();const lum=x=>[1,3,5].map(i=>parseInt(x.slice(i,i+2),16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((a,v,i)=>a+v*[.2126,.7152,.0722][i],0);
   const ratio=(a,b)=>(Math.max(lum(a),lum(b))+.05)/(Math.min(lum(a),lum(b))+.05);
   const readVars=block=>Object.fromEntries([...block.matchAll(/--([a-z-]+):#([0-9a-f]{3}|[0-9a-f]{6})(?=;)/gi)].map(m=>[m[1], '#'+(m[2].length===3?m[2].split('').map(x=>x+x).join(''):m[2])]));
   const blocks=[css.match(/^:root\s*\{([^}]+)\}/)[1],css.match(/:root\[data-theme=dark\]\s*\{([^}]+)\}/)[1]];
   for(const [i,t] of ['light','dark'].entries()){
    const {bg,fg,sub,line,panel,accent}=readVars(blocks[i]);for(const color of [fg,sub,accent])for(const background of [bg,panel])assert.ok(ratio(color,background)>=4.5,`${t} ${color}/${background}`);
    for(const b of [bg,panel])assert.ok(ratio(line,b)>=3);
    for(const [kind,colors] of Object.entries(defaults.referenceColors)){
     const c=colors[t];assert.ok(ratio(c,bg)>=4.5,`${kind}/${t}`);const marker='#'+[1,3,5].map(j=>Math.round(.32*parseInt(c.slice(j,j+2),16)+.68*parseInt(bg.slice(j,j+2),16)).toString(16).padStart(2,'0')).join('');assert.ok(ratio(fg,marker)>=4.5,`${kind}/${t} marker`);
    }
   }
  });
});

describe('Font grouping, support columns, and table placement', () => {
  const test = _m1.default;
  const assert = _m2.default;
  const { readFileSync } = _m3;
  const support = _m0;
  const tableSeries = _m4;
  const read=p=>readFileSync(new URL('../../../'+p,import.meta.url),'utf8');const h=read('extension/viewer.html'),css=read('extension/viewer.css'),v=read('src/viewer.ts');
  test('R042 font grouping is explicit and quiet fallback explanation is accessible',()=>{
   const select=h.match(/<select id="font-family"[^>]*>[\s\S]*?<\/select>/)[0];assert.equal([...select.matchAll(/<optgroup label="[^"]+">/g)].length,3);assert.doesNotMatch(select,/<hr>/);assert.match(h,/aria-describedby="font-fallback-help"/);assert.match(h,/id="font-fallback-help" role="tooltip"/);assert.match(css,/\.font-help:focus-within/);
  });
  test('R042 distinct support tab and style columns have separate alignment and wrap',()=>{
   assert.match(css,/#support\s*\{[^}]*background:var\(--accent\)/);assert.match(css,/\.style-column-labels \.style-values span:not\(:first-child\)[^}]*text-align:left/);
  });
  test('R247 commentary/article category heading and concise about panel preserve license boundaries',()=>{
   assert.match(v,/makeSupportGroup\('判例解説・記事',\s*false\)/);assert.doesNotMatch(v,/makeSupportGroup\('事件通称（外部資料）'\)/);assert.match(h,/<details id="about-rights"[^>]*><summary>このアプリについて<\/summary>/);assert.match(h,/<table class="field-table about-table"/);assert.match(h,/https:\/\/github\.com\/piccoripico\/jp-courts-pdf-viewer/);for(const text of ['MIT ライセンス','CC BY 4.0','CC BY-SA 4.0','PDL 1.0','Apache License 2.0','SIL Open Font License 1.1'])assert.ok(h.includes(text),text);
  });
  test('R247 similar-case details retain all values including slashes and emit hanrei_id',()=>{
   assert.deepEqual(support.similarCaseFields('裁判例 123 / 順位: 2 / 類似度（同一判例内の候補間のみ比較）: 0.812 / 算出方法: cosine / vector / 共通参照法令: 甲 / 乙 / 共通引用判例: 丙 / 共通キーワード: 丁'),[{name:'hanrei_id',value:'123'},{name:'順位',value:'2'},{name:'類似度',value:'0.812'},{name:'共通の参照法令',value:'甲 / 乙'},{name:'共通の参照判例',value:'丙'},{name:'共通のキーワード',value:'丁'}]);
   assert.deepEqual(support.similarCaseFields('未確認の補足 / 順位: 3'),[{name:'補足',value:'未確認の補足'},{name:'順位',value:'3'}]);assert.deepEqual(support.similarCaseFields(''),[]);assert.match(v,/similarCaseFields\(note\)/);
  });
  const block=(...pages)=>({kind:'paragraph',parts:pages.map(page=>({page,text:'甲'}))});
  const page=(n)=>({number:n,width:100,height:100,lines:[],raw:[],issues:[],physicalTables:[{xs:[0,1],ys:[0,1],rows:[[[[]]]]}]});
  test('R042 table placement after actual page items, without splitting cross-page blocks or omitting table-only pages',()=>{
   const pages=[1,2,3,4,5,6,7].map(page);const items=[block(2),block(2,3),{kind:'image',page:3,image:{}},block(5,6),block(5),block(7)];const before=JSON.stringify({items,pages});const actual=tableSeries.tablePagePlacements(items,pages);
   assert.deepEqual(actual.map(x=>[x.page,x.before,x.tables.length]),[[1,0,1],[2,2,1],[3,3,1],[4,3,1],[5,5,1],[6,5,1],[7,6,1]]);assert.equal(JSON.stringify({items,pages}),before);assert.match(css,/\.page-table-disclosure>summary\s*\{[^}]*font-size:inherit/);assert.doesNotMatch(h,/id="physical-tables"/);
  });
});

describe('Reading support field width and padding', () => {
  const test = _m1.default;
  const assert = _m2.default;
  const { readFileSync } = _m3;
  const css=readFileSync(new URL('../../../extension/viewer.css',import.meta.url),'utf8');
  const html=readFileSync(new URL('../../../extension/viewer.html',import.meta.url),'utf8');
  const view=readFileSync(new URL('../../../src/viewer.ts',import.meta.url),'utf8');
  test('R074 reading support uses fixed nine-em content even for spanning first rows',()=>{
   assert.match(css,/#support-content\s+\.field-table col:first-child\s*\{\s*width:9\.25em\s*;?\s*\}/);
   assert.match(css,/#support-content\s+\.field-table th\s*\{\s*width:auto\s*;?\s*\}/);
   assert.doesNotMatch(css,/\.(?:law|issue|similar)-fields\s+th\s*\{[^}]*width:/);
   assert.match(view,/function makeSupportTable\(/);
   assert.match(view,/createElement\('colgroup'\)/);
   for(const kind of ['law','issue','similar']) assert.match(view,new RegExp("makeSupportTable\\([^;]*'"+kind+"-fields'"));
   assert.match(html,/id="support-content"/);
  });
  test('R062 table padding, wrapping and non-reading-support widths remain',()=>{
   assert.match(css,/\.field-table th,\.field-table td\s*\{[^}]*padding:\.32em \.25em;[^}]*white-space:pre-wrap/);
   assert.match(css,/\.field-table th\s*\{width:7em;[^}]*padding-left:0/);
   assert.match(css,/\.about-table th\s*\{width:40%\}/);
   assert.match(css,/\.field-table\s*\{[^}]*table-layout:fixed;[^}]*overflow-wrap:anywhere/);
   assert.match(html,/class="field-table about-table"/);
   assert.match(html,/class="field-table" aria-label="変換時の警告"/);
  });
});

describe('Source link URLs and notice file consistency', () => {
  const test = _m1.default;
  const assert = _m2.default;
  const { readFileSync } = _m3;
  const read = p => readFileSync(new URL('../../../' + p, import.meta.url), 'utf8');
  const html = read('extension/viewer.html');
  const release = 'https://github.com/JurisInformaticsCenter/KGraphNavi/releases/tag/caselaw-data-2026.12';
  const tocRelease = 'https://github.com/piccoripico/hanrei-publications-toc-list/releases/tag/v3.0.0';
  const courtSearch = 'https://www.courts.go.jp/hanrei/search1/index.html';

  test('exact approved overview and privacy notice in viewer.html', () => {
    assert.ok(html.includes('<p>裁判所ウェブサイト「裁判例検索」に掲載されているPDFの閲覧・読解を支援するビューアです。PDFのテキスト化、画面表示の調整、事件に関する情報の表示などの機能を備えています。</p>'));
    assert.ok(html.includes('<p>このアプリは、利用者のデータを収集・送信しません。</p>'));
  });

  test('public graph and commentary links and zero private Drive links', () => {
    assert.ok(html.includes(`<a href="${release}" target="_blank" rel="noopener noreferrer">判例の知識グラフ</a>（2026年12月版）`));
    assert.ok(html.includes(`<a href="${tocRelease}" target="_blank" rel="noopener noreferrer">判例解説刊行物目次リスト</a>（v3.0.0）`));
    assert.ok(!html.includes(['drive', 'google', 'com'].join('.')));
  });

  for (const path of ['data/notices/NOTICE.txt', 'data/notices/names/NOTICE.txt']) {
    test('source notice links: ' + path, () => {
      const s = read(path);
      assert.ok(s.split(/\r?\n/).some(line => line.endsWith(release)));
      assert.ok(!s.includes(['drive', 'google', 'com'].join('.')));
    });
  }

  test('main notice uses bilingual KGraphNavi attribution and excludes obsolete URL', () => {
    const s = read('data/notices/NOTICE.txt');
    assert.ok(s.includes(release));
    assert.ok(s.includes('https://creativecommons.org/licenses/by/4.0/'));
    assert.ok(!s.includes('hanrei_jp/search1'));
    assert.ok(!s.includes('裁判例原典'));
  });

  test('commentary notice release link and exclusion of publisher URL', () => {
    const s = read('data/notices/commentaries/NOTICE.txt');
    assert.ok(s.split(/\r?\n/).some(line => line.endsWith(tocRelease)));
    assert.ok(s.includes('https://ndlsearch.ndl.go.jp/'));
    assert.ok(s.includes('https://www.ndl.go.jp/sitepolicy/terms'));
    assert.ok(!s.includes('有斐閣Online'));
    assert.ok(!s.includes('yuhikaku.com'));
  });
});

describe('Reset settings control and confirmation contract', () => {
  const test = _m1.default;
  const assert = _m2.default;
  const { readFileSync } = _m3;
  const read = p => readFileSync(new URL('../../../' + p, import.meta.url), 'utf8');

  test('reset button sits in its own section after 原文復元 with danger styling', () => {
    const html = read('extension/viewer.html');
    const css = read('extension/viewer.css');
    const restorePos = html.indexOf('<h3>原文復元</h3>');
    const resetHeadingPos = html.indexOf('<h3>設定のリセット</h3>');
    const resetBtnPos = html.indexOf('id="reset-settings"');
    const aboutPos = html.indexOf('id="about-rights"');
    assert.ok(restorePos > 0 && restorePos < resetHeadingPos && resetHeadingPos < resetBtnPos && resetBtnPos < aboutPos);
    assert.match(html, /<button id="reset-settings" type="button" class="danger-button">初期設定に戻す<\/button>/);
    assert.match(css, /\.settings-actions\s*\{[^}]*justify-content:flex-end/);
    assert.match(css, /\.danger-button\s*\{[^}]*color:var\(--error\)[^}]*background:var\(--error-bg\)[^}]*border:1px solid var\(--error\)/);
    assert.match(css, /\.danger-button:hover:not\(:disabled\)\s*\{[^}]*color:var\(--error-bg\)[^}]*background:var\(--error\)/);
  });

  test('reset handler confirms, restores defaults, saves, and notifies on success', async () => {
    const viewerTs = read('src/viewer.ts');
    const { messages } = await import('../../../extension/js/support/messages.js');
    const { defaults, settingsFrom } = await import('../../../extension/js/support/support.js');
    assert.equal(messages.settingsReset, '設定を初期設定に戻しました。');
    assert.match(viewerTs, /el<HTMLButtonElement>\('reset-settings'\)\.addEventListener\('click'/);
    assert.match(viewerTs, /window\.confirm\('現在の設定をすべて初期設定に戻しますか？'\)/);
    assert.match(viewerTs, /settings = settingsFrom\(\{\}\);\s*if \(saveSettings\(previous\)\) notify\(messages\.settingsReset\);/);
    assert.deepEqual(settingsFrom({}), defaults);
  });
});

describe('DOM-only rendering parity without innerHTML', () => {
  const test = _m1.default;
  const assert = _m2.default;
  const { renderSupported } = _m0;
  test('renderSupported builds headings, paragraphs, images, and tables via DOM API', () => {
    class FakeNode { constructor() { this.childNodes = []; } get lastChild() { return this.childNodes.at(-1) ?? null; } append(...nodes) { for (const n of nodes) { if (n?.isFragment) this.childNodes.push(...n.childNodes); else this.childNodes.push(n); } } }
    class FakeText extends FakeNode { constructor(text) { super(); this.nodeType = 3; this.text = text; } }
    class FakeElement extends FakeNode {
      constructor(tag) { super(); this.nodeType = 1; this.tagName = tag.toUpperCase(); this.className = ''; this.dataset = {}; this.attrs = {}; }
      setAttribute(k, v) { this.attrs[k] = String(v); }
      getAttribute(k) { return this.attrs[k] ?? null; }
      addEventListener() {}
      set textContent(v) { this.childNodes = [new FakeText(String(v))]; }
      get textContent() { return this.childNodes.map((c) => (c.nodeType === 3 ? c.text : c.textContent)).join(''); }
      set innerHTML(_) { throw new Error('innerHTML assignment is forbidden'); }
    }
    const prevDoc = globalThis.document;
    const prevEl = globalThis.HTMLElement;
    globalThis.HTMLElement = FakeElement;
    globalThis.document = {
      createDocumentFragment: () => Object.assign(new FakeNode(), { isFragment: true }),
      createElement: (tag) => new FakeElement(tag),
      createTextNode: (t) => new FakeText(t),
    };
    try {
      const items = [
        { kind: 'heading', parts: [{ text: '主文', underline: false, page: 1, line: 1, origin: 'extracted', item: 0, start: 0, end: 2 }] },
        { kind: 'paragraph', centered: true, parts: [{ text: '甲', underline: true, script: 'sup', page: 1, line: 2, origin: 'extracted', item: 0, start: 0, end: 1 }] },
        { kind: 'image', page: 2, cropped: true, image: { width: 100, height: 50, dataUrl: 'data:image/png;base64,AA==' } },
        { kind: 'image', page: 3, cropped: false, image: { width: 200, height: 100, dataUrl: 'data:image/png;base64,BB==' } },
        {
          kind: 'table', page: 4, reference: true, series: [4, 5],
          rows: [[{ rowspan: 2, colspan: 1, parts: [{ text: 'セル', underline: false, page: 4, line: 1, origin: 'extracted', item: 0, start: 0, end: 2 }] }, null]],
        },
      ];
      const frag = renderSupported(items, [], () => {});
      assert.equal(frag.childNodes.length, 5);
      assert.equal(frag.childNodes[0].tagName, 'H2');
      assert.equal(frag.childNodes[0].textContent, '主文');
      assert.equal(frag.childNodes[1].tagName, 'P');
      assert.equal(frag.childNodes[1].className, 'centered');
      assert.equal(frag.childNodes[1].childNodes[0].tagName, 'U');
      assert.equal(frag.childNodes[1].childNodes[0].childNodes[0].tagName, 'SUP');
      const cropped = frag.childNodes[2];
      assert.equal(cropped.className, 'cropped-image');
      assert.equal(cropped.getAttribute('data-page'), '2');
      assert.equal(cropped.childNodes[0].alt, '［画像］');
      const full = frag.childNodes[3];
      assert.equal(full.className, 'page-image');
      assert.equal(full.getAttribute('data-page'), '3');
      assert.equal(full.childNodes[0].alt, 'PDF 3ページ（画像あり）');
      const wrap = frag.childNodes[4];
      assert.equal(wrap.className, 'physical-table-scroll body-table');
      assert.equal(wrap.getAttribute('data-page'), '4');
      const table = wrap.childNodes[0];
      assert.equal(table.getAttribute('aria-label'), 'PDF 4 ページ（参考表）（連続ページの表 4〜5 ページ）');
      const tr = table.childNodes[0].childNodes[0];
      assert.equal(tr.childNodes.length, 1);
      const td = tr.childNodes[0];
      assert.equal(td.getAttribute('data-cell'), '0:0');
      assert.equal(td.getAttribute('rowspan'), '2');
      assert.equal(td.getAttribute('colspan'), '1');
      assert.equal(td.textContent, 'セル');
    } finally {
      globalThis.document = prevDoc;
      globalThis.HTMLElement = prevEl;
    }
  });
});
