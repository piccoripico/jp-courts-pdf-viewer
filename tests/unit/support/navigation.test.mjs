import { describe } from 'node:test';
import * as _m0 from 'node:test';
import * as _m1 from 'node:assert/strict';
import * as _m2 from 'node:fs';
import * as _m3 from '../../../extension/js/support/support.js';
import * as _m4 from '../../../extension/js/layout/core.js';
import * as _m5 from '../../../extension/js/support/navigation.js';

describe('Typed anchors and exact UTF-16 Find binding', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const { readFileSync } = _m2;
  const { caseRecord } = _m3;
  const source='https://www.courts.go.jp/assets/hanrei/hanrei-pdf-1.pdf';
  const typed=(property,text)=>({property,text});
  const record=anchor=>({'1':{source,groups:[{title:'source',items:[{label:'source',anchor}]}]}});
  const nav=()=>import('../../../extension/js/support/navigation.js');
  const part=(text,item,line=1,page=1,start=0)=>({text,origin:'extracted',item,line,page,start,end:start+text.length,underline:false});
  const block=(...parts)=>({kind:'paragraph',parts});
  const line=(...parts)=>({kind:'body',parts,bands:[],x0:10,x1:100,y:20,height:12});
  const page=(number,raw,lines,extra={})=>({number,raw:raw.map(text=>({text})),lines,issues:[],width:595,height:842,paths:[],...extra});
  const literal=text=>typed('statement',text);
  const locate=async(items,pages,anchor)=>{const {buildNavigation,searchNavigation}=await nav();return searchNavigation(buildNavigation(items,pages),anchor);};

  test('R070 accepts only exact typed anchor with RDF property identity',()=>{
   for(const property of ['judgmentStart','issueOutcomeText','statement','precedentChange','rdfs:label','defectExample']){
    const row=record(typed(property,'理由'));assert.equal(caseRecord(row,'1'),row['1']);
   }
   for(const a of ['理由',1,{},typed('unknown','理由'),typed('statement','　'),{property:'statement',text:'a',extra:true}])assert.throws(()=>caseRecord(record(a),'1'));
  });
  test('R070 rejects previous wire format (no compatibility path)',()=>assert.throws(()=>caseRecord(record('旧文字列'),'1')));
  test('R070 producer selects original property at each branch, removes opinion minimum length',()=>{
   const src=readFileSync(new URL('../../../scripts/data/expand_support.py',import.meta.url),'utf8');const opinion=readFileSync(new URL('../../../scripts/data/link_support.py',import.meta.url),'utf8');
   for(const p of ['judgmentStart','issueOutcomeText','statement','precedentChange','defectExample'])assert.match(src,new RegExp("'anchor'[^\\n]*'property':\\s*'"+p+"'|\\['anchor'\\][^\\n]*'property':\\s*'"+p+"'"));
   assert.match(opinion,/'anchor'[^\n]*'property':\s*'rdfs:label'/);assert.doesNotMatch(opinion,/len\(options\[0\]\)\s*>=\s*8/);
  });
  test('short literal unique, exact UTF16 source and display address',async()=>{
   const p=part('甲　Ａ乙',0);const result=await locate([block(p)],[page(1,[p.text],[line(p)])],literal('A'));
   assert.equal(result.mode,'direct');assert.equal(result.hits.length,1);assert.deepEqual(result.hits[0].addresses,[[1,1,0,2]]);assert.deepEqual(result.hits[0].spans,[{item:0,start:2,end:3}]);
  });
  test('overlapping matches in same item all counted, Find not direct',async()=>{
   const p=part('aaaa',0);const result=await locate([block(p)],[page(1,[p.text],[line(p)])],literal('aa'));
   assert.equal(result.mode,'find');assert.deepEqual(result.hits.map(h=>h.spans),[ [{item:0,start:0,end:2}], [{item:0,start:1,end:3}], [{item:0,start:2,end:4}] ]);
  });
  test('exact literal across adjacent ordinary physical rows with preserved offsets',async()=>{
   const a=part('甲 ',0),b=part('乙',1,2);const p=page(1,[a.text,b.text],[line(a),line(b)]);
   const joined=await locate([block(a,b)],[p],literal('甲乙')),split=await locate([block(a),block(b)],[p],literal('甲乙'));
   assert.equal(joined.mode,'direct');assert.equal(split.mode,'direct');assert.deepEqual(joined.hits[0].addresses,[[1,1,0,0],[1,2,1,0]]);assert.deepEqual(joined.hits[0].spans,[{item:0,start:0,end:3}]);assert.deepEqual(split.hits[0].spans,[{item:0,start:0,end:1},{item:1,start:0,end:1}]);assert.equal(joined.hits[0].key,split.hits[0].key);
  });
  test('direct requires full accounted raw coverage even with one hit',async()=>{
   const p=part('甲',0);assert.equal((await locate([block(p)],[page(1,['甲','甲'],[line(p)])],literal('甲'))).mode,'find');
  });
  test('source ordering must agree with the physical body, not just character multiset',async()=>{
   const a=part('甲',0),b=part('乙',1,2);assert.equal((await locate([block(b),block(a)],[page(1,['甲','乙'],[line(a),line(b)])],literal('乙'))).mode,'find');
  });
  test('accounted footer and margin line number do not create direct body matches',async()=>{
   const a=part('甲',0),f=part('1',1,2);const p=page(1,['甲','1','5'],[line(a),{...line(f),kind:'footer'}],{marginLineNumbers:[2]});
   assert.equal((await locate([block(a)],[p],literal('甲'))).mode,'direct');assert.equal((await locate([block(a)],[p],literal('1'))).mode,'none');
  });
  test('judgmentStart unknown even if text is unique or first on line',async()=>{
   const a=part('理由',0);assert.equal((await locate([block(a)],[page(1,['理由'],[line(a)])],typed('judgmentStart','理由'))).mode,'find');
  });
  test('no match and empty query -> none',async()=>{
   const p=part('甲',0);for(const q of ['乙','　'])assert.equal((await locate([block(p)],[page(1,['甲'],[line(p)])],literal(q))).mode,'none');
  });
  test('no image/unknown geometry/nonadjacent row crossing',async()=>{
   const a=part('甲',0),b=part('乙',1,2),p=page(1,['甲','乙'],[line(a),line(b)]);
   for(const items of [[block(a),{kind:'image',page:1,image:{}},block(b)],[block(a,{text:'不',origin:'geometry',page:1,line:1},b)],[block(a,{...b,line:3})]])assert.equal((await locate(items,[p],literal('甲乙'))).hits.length,0);
  });
  test('complex or uncertain order blocks cross-row search and direct',async()=>{
   const a=part('甲',0),b=part('乙',1,2);for(const extra of [{tablePreview:true},{issues:['複数段・表の可能性: 読み順未解決']}]){
   const p=page(1,['甲','乙'],[line(a),line(b)],extra);assert.equal((await locate([block(a,b)],[p],literal('甲乙'))).hits.length,0);assert.equal((await locate([block(a,b)],[p],literal('乙'))).mode,'find');}
  });
  test('same-page search cannot silently claim uniqueness across page barriers',async()=>{
   const a=part('甲乙甲',0),b=part('乙',0,1,2),pages=[page(1,[a.text],[line(a)]),page(2,[b.text],[line(b)])];const r=await locate([block(a,b)],pages,literal('甲乙'));
   assert.equal(r.hits.length,1);assert.equal(r.mode,'find');
  });
  test('IVS and supplementary grapheme are never split',async()=>{
   const a=part('茨󠄀𠮷',0),p=page(1,[a.text],[line(a)]);for(const q of ['茨','\ud842'])assert.equal((await locate([block(a)],[p],literal(q))).hits.length,0);
   for(const q of ['茨󠄀','𠮷'])assert.equal((await locate([block(a)],[p],literal(q))).hits.length,1);
  });
  test('raw mismatch not bound and cannot be used as candidate',async()=>{
   const a=part('甲',0);assert.equal((await locate([block(a)],[page(1,['乙'],[line(a)])],literal('甲'))).hits.length,0);
  });
  test('different raw address same row and same string remain distinct',async()=>{
   const a=part('甲',0),b=part('甲',1);const r=await locate([block(a,b)],[page(1,['甲','甲'],[line(a,b)])],literal('甲'));
   assert.equal(r.hits.length,2);assert.notEqual(r.hits[0].key,r.hits[1].key);
  });
  test('explicit previous/next and selection identity, no implicit first hit',async()=>{
   const {moveHit,selectedHit}=await nav();const hits=[{key:'a'},{key:'b'},{key:'c'}];assert.equal(selectedHit(hits,undefined),-1);assert.equal(selectedHit(hits,'missing'),-1);assert.equal(selectedHit(hits,'b'),1);
   assert.equal(moveHit(hits,undefined,1),'a');assert.equal(moveHit(hits,undefined,-1),'c');assert.equal(moveHit(hits,'c',1),'a');assert.equal(moveHit(hits,'a',-1),'c');assert.equal(moveHit([],undefined,1),undefined);
  });
  test('interrupted original IVS cluster cannot be searched as a base alone',async()=>{
   const a=part('茨',0),b=part('󠄀',0,1,1,1),p=page(1,['茨󠄀'],[line(a,b)]);
   assert.equal((await locate([block(a)],[p],literal('茨'))).hits.length,0);
  });
  test('displayed combining mark without source binding cannot make a split hit',async()=>{
   const a=part('e',0),p=page(1,['e'],[line(a)]);
   assert.equal((await locate([block(a,{text:'\u0301',origin:'geometry',page:1,line:1})],[p],literal('e'))).hits.length,0);
  });
  test('duplicate original address is not an exact unambiguous display binding',async()=>{
   const a=part('甲',0),p=page(1,['甲'],[line(a)]);assert.equal((await locate([block(a),block(a)],[p],literal('甲'))).hits.length,0);
  });
});

describe('Cross-page Find and judgment section entry', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const { documentBlocks,documentItems } = _m4;
  const { buildNavigation,searchNavigation } = _m5;
  const row=(text,x0,y,x1,kind='body')=>({x0,x1,y,height:10,kind,bands:[],parts:[{text,underline:false,origin:'extracted',item:0,start:0,end:text.length,page:0,line:0}]});
  const page=(number,rows,extra={})=>({number,width:400,height:500,raw:rows.map(r=>({text:r.parts[0].text})),paths:[],issues:[],lines:rows.map((r,i)=>({...r,parts:r.parts.map(p=>({...p,page:number,line:i+1,item:i}))})),...extra});
  const heading=(s,y=20)=>row(s,190,y,210,'heading');
  const unfinished='前の行は原本の右端まで本文を記載している';
  const following='後の記載は本文の続きを記載する。';
  const first=(s=unfinished,kind='理由')=>page(1,[heading(kind),row(s,40,430,350),row('- 1 -',185,480,215,'footer')]);
  const second=(s=following,n=2,extra={})=>page(n,[row(s,40,40,240),row('- 2 -',185,480,215,'footer')],extra);
  const section=()=>page(1,[heading('主文'),row('上告を棄却する。',100,40,260),heading('理由',60),row('裁判所は次のとおり判断する。',50,80,350),row('その他の事情である。',40,100,330)]);
  const settings=Array.from({length:8},(_,i)=>({leading:!!(i&1),internal:!!(i&2),paragraph:!!(i&4)}));
  function search(pages,property,text,opt,alter){
   const p=structuredClone(pages),evidence={pageWraps:new Map(),localWraps:new Set(),judgmentStarts:new Set()};
   const blocks=documentBlocks(p,new Map(),opt,new Map(),new Map(),new Map(),evidence),items=documentItems(blocks,p);
   if(alter)alter(items);
   return searchNavigation(buildNavigation(items,p,evidence),{property,text});
  }
  const all=(pages,property,text,mode,count)=>{let key;for(const opt of settings){const r=search(pages,property,text,opt);assert.equal(r.mode,mode,JSON.stringify(opt));assert.equal(r.hits.length,count);if(count){key??=r.hits[0].key;assert.equal(r.hits[0].key,key);}}};
  test('proved ordinary page wrap supports exact cross-page Find/direct address in all settings',()=>{
   const pages=[first(),second()],target='している後の記載';all(pages,'statement',target,'direct',1);
   const r=search(pages,'statement',target,settings[0]);assert.deepEqual(r.hits[0].addresses.map(a=>a.slice(0,2)),[[1,2],[1,2],[1,2],[1,2],[2,1],[2,1],[2,1],[2,1]]);assert.equal(r.hits[0].spans.length,2);
  });
  test('original section entry, not display block, proves a unique judgment start',()=>all([section()],'judgmentStart','裁判所は次のとおり','direct',1));
  test('section heading itself remains Find, and arbitrary line starts never suffice',()=>{all([section()],'judgmentStart','理由','find',1);all([section()],'judgmentStart','その他の事情','find',1);});
  test('a second potential judgment occurrence prevents direct jump',()=>{const p=section();p.lines[4].parts[0].text='裁判所は次のとおり';p.lines[4].parts[0].end=p.lines[4].parts[0].text.length;p.raw[4].text=p.lines[4].parts[0].text;all([p],'judgmentStart','裁判所は次のとおり','find',2);});
  test('misaligned headings do not establish section entry',()=>{const p=section();p.lines[2].x0+=25;p.lines[2].x1+=25;all([p],'judgmentStart','裁判所は次のとおり','find',1);});
  test('missing disposition body cannot establish section entry',()=>{const p=page(1,[heading('主文'),heading('理由',60),row('裁判所は次のとおり判断する。',50,80,350)]);all([p],'judgmentStart','裁判所は次のとおり','find',1);});
  for(const [name,pages,target] of [
   ['terminal sentence',[first(unfinished+'。'),second()],'している。後の記載'],
   ['disposition',[first(unfinished,'主文'),second()],'している後の記載'],
   ['missing page',[first(),second(following,3)],'している後の記載'],
   ['blank interruption',[first(),page(2,[],{blank:true}),second(following,3)],'している後の記載'],
   ['complex successor',[first(),second(following,2,{physicalTables:[{}]})],'している後の記載'],
   ['Latin boundary',[first(unfinished+'A'),second('B'+following)],'AB後の記載'],
   ['unresolved table successor',[first(),second(following,2,{issues:['罫線付きの表・格子構造: 行列関係未解決']})],'している後の記載'],
  ])test('unproved cross-page search stays barrier: '+name,()=>all(pages,'statement',target,'none',0));
  test('missing visible source offset cannot be bridged by proved page edge',()=>{
   const r=search([first(),second()],'statement','している後の記載',settings[0],items=>{const b=items.find(b=>b.parts?.some(p=>p.page===2&&p.line===1));const part=b.parts.find(p=>p.page===2&&p.line===1);part.text=part.text.slice(1);part.start++;});assert.equal(r.mode,'none');
  });
  test('a row-specific unresolved order warning cannot yield a cross-page evidence edge',()=>{
   const p=[first(),second(following,2,{issues:['行1: 文字項目の重複・読み順未解決']})],evidence={pageWraps:new Map(),localWraps:new Set(),judgmentStarts:new Set()};
   documentBlocks(p,new Map(),settings[7],new Map(),new Map(),new Map(),evidence);
   assert.equal(evidence.pageWraps.size,0);
  });
});

describe('Locally proved numbered-body cross-page navigation', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const { readFileSync } = _m2;
  const { documentBlocks,documentItems } = _m4;
  const { buildNavigation,searchNavigation } = _m5;
  const fixture=JSON.parse(readFileSync(new URL('../../fixtures/wrap-079.json',import.meta.url),'utf8'))['94080'];
  const target='認容することとして',anchor={property:'statement',text:target};
  const warning='複数段・表の可能性: 読み順未解決';
  function replay(mask,edit=()=>{},alter=()=>{}){
   const {pages,maps}=structuredClone(fixture);edit(pages);
   const settings={leading:!!(mask&1),internal:!!(mask&2),paragraph:!!(mask&4)};
   const map=(key,nested=false)=>new Map(nested?maps[key].map(([p,r])=>[p,new Map(r)]):maps[key]);
   const evidence={pageWraps:new Map(),localWraps:new Set(),judgmentStarts:new Set()};
   const blocks=documentBlocks(pages,map('CPV_SOURCE_FONT_WIDTHS'),settings,map('CPV_SOURCE_LEADING',true),map('CPV_IMAGE_BANDS'),map('CPV_LABEL_COLUMNS',true),evidence);
   const items=documentItems(blocks,pages,settings.paragraph);alter(items,pages,evidence);
   const index=buildNavigation(items,pages,evidence);return {index,pages,items};
  }
  const result=(mask,edit,alter,query=anchor)=>{const {index}=replay(mask,edit,alter);return searchNavigation(index,query);};
  const addresses=[[2,3,8,33],[2,3,8,34],...[0,1,2,3,4,5,6].map(n=>[2,4,9,n])]; // exact raw UTF-16 addresses of 認容 + することとして
  for(let mask=0;mask<8;mask++)test(`locally proved numbered-body edge is Find in mask ${mask}`,()=>{
   const {index,pages}=replay(mask),hit=searchNavigation(index,anchor);
   assert.equal(hit.mode,'find');assert.equal(hit.hits.length,1);assert.deepEqual(hit.hits[0].addresses,addresses);
   assert.equal(index.complete,false);assert.ok(pages[1].issues.includes(warning));assert.ok(pages[1].issues.includes('行2: 文字項目の重複・読み順未解決'));
  });
  for(const [name,edit] of [
   ['missing page-wide warning',p=>p[1].issues=p[1].issues.filter(x=>x!==warning)],
   ['warning on prior row',p=>p[1].issues.push('行3: 文字項目の重複・読み順未解決')],
   ['warning on successor',p=>p[1].issues.push('行4: 文字項目の重複・読み順未解決')],
   ['unknown warning address',p=>p[1].issues.push('行999: 文字項目の重複・読み順未解決')],
   ['unaddressed warning',p=>p[1].issues.push('文字項目の重複・読み順未解決')],
   ['non-horizontal',p=>p[1].issues.push('非横書き')],
   ['image',p=>p[1].image={width:1,height:1,dataUrl:'data:image/png;base64,AA=='}],
   ['table preview',p=>p[1].tablePreview=true],
   ['physical table',p=>p[1].physicalTables=[{xs:[],ys:[],rows:[],boundarySpaces:[]}]],
   ['reference table',p=>p[1].referenceTables=[{xs:[],ys:[],rows:[],boundarySpaces:[]}]],
   ['drawing',p=>p[1].paths.push({x0:0,x1:1,y0:0,y1:1})],
   ['different column',p=>p[1].lines[3].x0+=50],
   ['reversed rows',p=>p[1].lines[3].y=p[1].lines[2].y-10],
   ])test(`unproved or blocked edge remains no hit: ${name}`,()=>{for(let mask=0;mask<8;mask++)assert.equal(result(mask,edit).mode,'none');});
  test('unproved neighboring row is still a barrier',()=>{for(let mask=0;mask<8;mask++)assert.equal(result(mask,undefined,undefined,{property:'statement',text:'判決する。大阪地方裁判所'}).mode,'none');});
  test('missing displayed raw character cannot be crossed',()=>{
   const alter=items=>{const p=items.flatMap(b=>b.parts??[]).find(p=>p.origin==='extracted'&&p.page===2&&p.line===4&&p.item===9);p.start++;p.text=p.text.slice(1);};
   for(let mask=0;mask<8;mask++)assert.equal(result(mask,undefined,alter).mode,'none');
  });
  test('image item interrupts even a proved edge',()=>{
   // Insert a display barrier between the split physical rows (paragraph OFF).
   const alter=items=>{const i=items.findIndex(b=>b.parts?.some(p=>p.page===2&&p.line===4));items.splice(i,0,{kind:'image',page:2,image:{}});};
   for(let mask=0;mask<4;mask++)assert.equal(result(mask,undefined,alter).mode,'none');
  });
});

describe('Find control states and layout', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const { readFileSync } = _m2;
  const view=readFileSync(new URL('../../../src/viewer.ts',import.meta.url),'utf8');
  const css=readFileSync(new URL('../../../extension/viewer.css',import.meta.url),'utf8');
  test('R074 Find controls have zero, one and multiple hit layouts without automatic movement',()=>{
   const body=view.slice(view.indexOf('function appendAnchor('),view.indexOf('function renderBody('));
   assert.match(body,/result\.hits\.length\s*===\s*1/);
   assert.match(body,/検索結果へ移動/);
   assert.match(body,/result\.hits\.length\s*>\s*1/);
   assert.match(body,/controls\.append\(\s*button\('検索結果へ移動',\s*[\s\S]*?\),\s*' ',\s*label,?\s*\)/);
   assert.match(body,/controls\.append\(previous,\s*' ',\s*label,\s*' ',\s*next\)/);
   assert.match(body,/className\s*=\s*'jump'/);
   assert.match(css,/\.anchor-find\.multiple\s*\{[^}]*text-align:center/);
   assert.match(css,/\.anchor-find\s*\{[^}]*display:block/);
   assert.doesNotMatch(css,/\.anchor-find[^}]*grid-template-columns/);
   assert.doesNotMatch(css,/\.anchor-find button\s*\{/);
   assert.match(view,/\$\{i\s*\+\s*1\}\/\$\{hits\.length\}件/);
  });
});
