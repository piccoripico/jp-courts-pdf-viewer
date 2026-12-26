import { describe } from 'node:test';
import * as _m0 from 'node:test';
import * as _m1 from 'node:assert/strict';
import * as _m2 from '../../../extension/js/layout/core.js';
import * as _m3 from '../../../extension/js/pdf/source-glyphs.js';

describe('Paragraph layout and list hierarchy', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const { documentBlocks } = _m2;
  const sp='\u3000';
  const line=(text,x0,y,x1=x0+text.length*10,height=10,kind='body')=>({x0,x1,y,height,kind,bands:[],parts:[{text,underline:false,origin:'extracted',item:0,start:0,end:text.length,page:1,line:0}]});
  const page=(lines,issues=[])=>({number:1,width:400,height:500,lines:lines.map((l,i)=>({...l,parts:l.parts.map(p=>({...p,line:i+1,item:i}))})),raw:[],paths:[],issues});
  const text=p=>documentBlocks([p],new Map()).map(b=>b.parts.map(t=>t.text).join(''));
  const root=line('第１　事案',20,20);
  const long='根拠となる事実を検討しその事情に照らして';
  const following='判断するにあたって必要な事実を考慮して';
  const end='結論に至る。';
  test('a paragraph at an independently established local margin recovers its indent and rejoins its wraps',()=>{
   const p=page([root,line(long,60,40,320),line(end,60,60,110),line(following,70,80,320),line(long,60,100,320),line(end,60,120,110)]);
   assert.deepEqual(text(p),['第１　事案',long+end,sp+following+long+end]);
   assert.deepEqual(p.issues,[]);
  });
  test('deep and rounded list hierarchy is not constrained by the ordinary paragraph indent limit',()=>{
   const p=page([root,line('(ｲ) 対比',50.2,40),line('ａ 検討',60.3,60),line('ｂ 結論',60.3,80),line('ア　理由',50.2,100)]);
   assert.deepEqual(text(p),['第１　事案',sp.repeat(3)+'(ｲ) 対比',sp.repeat(4)+'ａ 検討',sp.repeat(4)+'ｂ 結論',sp.repeat(3)+'ア　理由']);
  });
  test('regular long rows with a common inset margin are not independent paragraphs',()=>{
   const p=page([root,line(long,60,40,320),line(following,60,60,320),line(end,60,80,110)]);
   assert.deepEqual(text(p),['第１　事案',long+following+end]);
  });
  test('explicit labels at an established margin remain separate even following a long row',()=>{
   const p=page([root,line('１　'+long,50,40,320),line('２　'+following,50,60,320),line('３　'+end,50,80,130)]);
   assert.deepEqual(text(p),['第１　事案',sp.repeat(3)+'１　'+long,sp.repeat(3)+'２　'+following,sp.repeat(3)+'３　'+end]);
  });
  test('a gap, short row, or explicit leading whitespace is not swallowed by the continuation rule',()=>{
   for(const rows of [[line(long,60,40,320),line(following,60,80,320)],[line('短い文',60,40,90),line(following,60,60,320)],[line(long,60,40,320),line(sp+following,60,60,320)]]){
    assert.equal(text(page([root,...rows])).length,3);
   }
  });
  test('half-em offsets quantize via Option 1 while unresolved columns do not generate deep hierarchy whitespace',()=>{
   assert.deepEqual(text(page([root,line('ア　理由',62.5,40)])),['第１　事案',sp.repeat(4)+' ア　理由']);
   assert.deepEqual(text(page([root,line('ア　理由',60,40)],['複数段・表の可能性: 読み順未解決'])),['第１　事案','ア　理由']);
  });
  test('an inline enumeration at the page margin following a full nonterminal row is a wrap, not a list boundary',()=>{
   const p=page([line(long,20,20,320),line('（１）条件と（２）根拠を検討する。',20,40,270)]);
   assert.deepEqual(text(p),[long+'（１）条件と（２）根拠を検討する。']);
  });
  test('a completed inset row does not prove that the next inset row is its continuation',()=>{
   const p=page([root,line(long+'。',60,40,320),line(following+'。',60,60,320)]);
   assert.equal(text(p).length,3);
  });
  test('a single last wrap returning left from an indented full row stays in the same paragraph',()=>{
   const p=page([root,line(long,60,40,320),line(end,50,60,100),line('第２　判断',20,80)]);
   assert.deepEqual(text(p),['第１　事案',long+end,'第２　判断']);
  });
  test('a hanging final wrap between aligned numbered entries belongs to its preceding entry',()=>{
   const p=page([root,line('ア　'+long,60,40,320),line(end,70,60,120),line('イ　結論',60,80)]);
   assert.deepEqual(text(p),['第１　事案',sp.repeat(4)+'ア　'+long+end,sp.repeat(4)+'イ　結論']);
  });
  test('aligned peer numbered rows use a common indent even immediately after an independent heading',()=>{
   const p=page([line('主文',140,20,160,10,'heading'),line('１　請求を認める。',45,40,250),line('２　その余を棄却する。',45.1,60,260),line('事実及び理由',120,80,180,10,'heading'),line('第１　事案',20,100,120)]);
   assert.deepEqual(text(p),['主文',sp.repeat(2)+' １　請求を認める。',sp.repeat(2)+' ２　その余を棄却する。','事実及び理由','第１　事案']);
   assert.deepEqual(p.issues,[]);
  });
  test('isolated or differently aligned headings and numbered rows do not establish peer indentation',()=>{
   const heading=line('主文',140,20,160,10,'heading'),first=line('１　請求を認める。',45,40,250),end=line('第１　事案',20,100,120),nextHeading=line('事実及び理由',120,80,180,10,'heading');
   for(const rows of [[heading,first,nextHeading,end],[heading,first,line('２　その余を棄却する。',55,60,260),nextHeading,end],[heading,first,nextHeading,line('２　その他',45,100,150),line('第１　事案',20,120,120)]]){
    assert.equal(text(page(rows))[1],'１　請求を認める。');
   }
   assert.equal(text(page([heading,first,line('２　その余を棄却する。',45,60,260),nextHeading,end],['複数段・表の可能性: 読み順未解決']))[1],'１　請求を認める。');
  });
  test('shared numbering does not reclassify a deep independent placement immediately after a heading',()=>{
   const p=page([line('事実及び理由',140,20,200,10,'heading'),line('１　事案',60,40),line('２　理由',60,60),line('第１　結論',20,80)]);
   assert.equal(text(p)[1],'１　事案');
  });
  const mainHeading=line('主文',140,20,160,10,'heading');
  const reasonHeading=line('理由',140,180,160,10,'heading');
  const reasonBody=line('本文。',20,200,60);
  const firstEntry=line('１　'+long,50,40,320);
  const nextEntry=line('２　結論。',50,80,150);
  const mainPage=rows=>page([mainHeading,...rows,reasonHeading,reasonBody]);
  test('numbered disposition joins a hanging printed wrap without a generated indent',()=>{
   const p=mainPage([firstEntry,line(end,60,60,110),nextEntry]);
   const blocks=documentBlocks([p],new Map());
   assert.deepEqual(blocks.map(b=>b.parts.map(t=>t.text).join('')),['主文',sp.repeat(3)+'１　'+long+end,sp.repeat(3)+'２　結論。','理由','本文。']);
   assert.deepEqual(blocks[1].parts.slice(1),[...p.lines[1].parts,...p.lines[2].parts]);
   assert.deepEqual(p.issues,[]);
  });
  test('a numbered disposition joins multiple printed wraps using the existing layout evidence',()=>{
   const p=mainPage([firstEntry,line(following,60,60,320),line(long,60,80,320),line(end,60,100,110),line('２　結論。',50,120,150)]);
   assert.deepEqual(text(p),['主文',sp.repeat(3)+'１　'+long+following+long+end,sp.repeat(3)+'２　結論。','理由','本文。']);
  });
  test('same-left and returning-left numbered disposition wraps use the same rule',()=>{
   for(const x of [50,40]){
    const p=mainPage([firstEntry,line(end,x,60,x+50),nextEntry]);
    assert.deepEqual(text(p),['主文',sp.repeat(3)+'１　'+long+end,sp.repeat(3)+'２　結論。','理由','本文。']);
   }
  });
  test('independent or uncertain disposition rows do not gain a continuation',()=>{
   const scenarios=[
   [line('１　短い文',50,40,100),line(end,60,60,110),nextEntry],
   [line('１　'+long+'。',50,40,320),line(end,60,60,110),nextEntry],
   [firstEntry,line('２　'+following,50,60,320),line('３　結論。',50,80,150)],
   [firstEntry,line(sp+end,60,60,110),nextEntry],
   [firstEntry,line(end,60,75,110),line('２　結論。',50,95,150)],
   [firstEntry,line(end,60,60,110,11),nextEntry],
   [firstEntry,line(end,60,60,110),line('２　結論。',80,80,150)],
   [line(long,50,40,320),line(end,60,60,110),nextEntry]
   ];
   for(const rows of scenarios){const p=mainPage(rows);assert.equal(text(p).length,6,rows);}
  });
  test('unsupported page layouts do not acquire numbered disposition continuation',()=>{
   for(const issues of ['複数段・表の可能性: 読み順未解決','画像描画','非横書き']){
    const p=mainPage([firstEntry,line(end,60,60,110),nextEntry]);p.issues=[issues];assert.equal(text(p).length,6);
   }
  });
  test('numbered disposition continuation does not cross a page boundary',()=>{
   const first=page([mainHeading,firstEntry,line('２　'+following,50,60,320)]);
   const second=page([line(end,60,20,110),line('３　結論。',50,40,150),reasonHeading,reasonBody]);second.number=2;
   const b=documentBlocks([first,second],new Map());
   assert.ok(b.some(v=>v.parts.map(t=>t.text).join('').trim()===end));
  });
  test('a new numbered disposition item at the page margin is still independent',()=>{
   const p=mainPage([line('１　'+long,20,40,320),line('２　結論。',20,60,150)]);
   assert.deepEqual(text(p),['主文','１　'+long,'２　結論。','理由','本文。']);
  });
});

describe('Cross-page body continuity', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const { documentBlocks,defaultRestoration } = _m2;
  const long='長い文章の続きを確認するために本文を記載している';
  const item=(text,x0,y,x1=360,height=10,kind='body')=>({x0,x1,y,height,kind,bands:[],parts:[{text,underline:false,origin:'extracted',item:0,start:0,end:text.length,page:0,line:0}]});
  const page=(number,lines,extra={})=>({number,width:400,height:500,raw:[],paths:[],issues:[],lines:lines.map((l,i)=>({...l,parts:l.parts.map(p=>({...p,page:number,line:i+1,item:i}))})),...extra});
  const texts=(pages,opts=defaultRestoration)=>documentBlocks(pages,new Map(),opts).map(b=>b.parts.map(p=>p.text).join(''));
  const root=()=>item('第１　事案',40,390,140);
  const start=(text='イ　'+long)=>item(text,60,420);
  const wrap=(text=long)=>item(text,70,440);
  const footer=n=>item('- '+n+' -',180,480,220,10,'footer');
  const next=(text='続きの本文である。',x=70,y=40,height=10)=>item(text,x,y,360,height);
  const end=()=>item('第２　判断',40,60,140);
  const p1=(line=wrap(),tail=[footer(1)],first=start())=>page(1,[root(),first,line,...tail]);
  const p2=(line=next(),extra={})=>page(2,[line,end()],extra);
  const merged=pages=>{const rows=documentBlocks(pages,new Map());const a=pages[0].lines.find(l=>l.parts[0].text.startsWith('イ　'));const b=pages[0].lines[pages[0].lines.indexOf(a)+1];return rows.some(block=>block.parts.some(p=>p.page===a.parts[0].page&&p.line===a.parts[0].line&&p.origin==='extracted')&&block.parts.some(p=>p.page===b.parts[0].page&&p.line===b.parts[0].line&&p.origin==='extracted'));};
  for(const [name,tail] of [['printed footer',[footer(1)]],['no footer',[]]])test('R035: hanging wrap at page end with '+name,()=>{
   const a=p1(wrap(),tail),b=p2(); const old=structuredClone([a,b]);
   assert.deepEqual(texts([a,b]),['第１　事案','　　イ　'+long+long+'続きの本文である。','第２　判断']);
   assert.deepEqual([a,b],old);assert.deepEqual(texts([a,b],{leading:false,internal:false,paragraph:false}),['第１　事案','イ　'+long,long,'続きの本文である。','第２　判断']);
  });
  test('R035: true independent numbered subitem at the end of the page',()=>{const a=p1(wrap('ア　独立した項である。')),b=p2(item('イ　次の項',70,40,120));assert.equal(texts([a,b]).length,5);});
  const cases=[
   ['new numbered successor',()=>[p1(),p2(next('ア　次項'))]],
   ['explicit leading whitespace',()=>[p1(),p2(next('　次の段落'))]],
   ['different successor margin',()=>[p1(),p2(next(undefined,80))]],
   ['different successor font',()=>[p1(),p2(next(undefined,70,40,12))]],
   ['successor outside upper edge',()=>[p1(),p2(next(undefined,70,120))]],
   ['nonconsecutive page',()=>[p1(),page(3,[next(),end()])]],
   ['different page dimensions',()=>[p1(),p2(next(),{width:402})]],
   ['empty intervening page',()=>[p1(),page(2,[],{blank:true}),page(3,[next(),end()])]],
   ['unresolved column successor',()=>[p1(),p2(next(),{issues:['複数段・表の可能性: 読み順未解決']})]],
   ['table successor',()=>[p1(),p2(next(),{physicalTables:[{}]})]],
   ['image successor',()=>[p1(),p2(next(),{image:{},issues:['画像描画']})]],
   ['intervening heading',()=>[p1(),page(2,[item('理由',180,20,200,10,'heading'),next(),end()])]],
   ['intervening blank line',()=>[p1(),page(2,[item(' ',70,20,80),next(),end()])]],
   ['intervening non-footer row',()=>[p1(wrap(),[item('別の記載',120,460,170),footer(1)]),p2()]],
   ['completed current row',()=>[p1(wrap(long+'。')),p2()]],
   ['short current row',()=>[p1(item(long,70,440,160)),p2()]],
   ['completed preceding label',()=>[p1(wrap(),[footer(1)],start('イ　'+long+'。')),p2()]],
   ['large preceding gap',()=>[p1(wrap(),[footer(1)],item('イ　'+long,60,400)),p2()]],
   ['preceding row outside lower edge',()=>[page(1,[item('第１　事案',40,20,140),item('イ　'+long,60,360),item(long,70,380),footer(1)]),p2()]],
   ['main disposition remains same-page only',()=>[page(1,[item('主文',180,390,200,10,'heading'),start(),wrap(),footer(1)]),p2()]],
  ];
  for(const [name,make] of cases)test('R035 control: '+name,()=>{assert.equal(merged(make()),false);});
});

describe('Distinct main regions and omission notices', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const { makePage,documentBlocks,defaultRestoration } = _m2;
  const W='\u3000',r=(text,x,y,width=Array.from(text).length*10,height=10)=>({text,x,y,width,height,dir:'ltr',hasEOL:false,transform:[height,0,0,height,x,y],fontName:'body'});
  const raster={data:new Uint8ClampedArray(1200*1500*4).fill(255),width:1200,height:1500,scale:3};
  const page=(n,raw)=>makePage(n,400,500,raw,raster,[]);
  const long='長い文章の続きを確認するために本文を記載している';
  const texts=(pages,opts=defaultRestoration)=>documentBlocks(pages,new Map(),opts).map(b=>b.parts.map(p=>p.text).join(''));
  const title=[r('事件番号',20,20),r('言渡日',20,40),r('判　決',185,60,30)];
  const heading=r('主　文',185,180,30),reason=r('理由',190,340,20);
  const mainRows=[r('１　'+long,80,200,230),r('続き。',90,220,30),r('２　'+long,80,240,230),r(long,90,260,220),r('終わり。',90,280,40)];
  const reasonRows=[reason,r('第１　事案',20,360,60),r(long,30,380,330)];
  const party=[r('原告',70,80,20),r('甲',210,80,10),r('（以下「原告」という。）',240,100,120),r('被告',70,120,20),r('乙',210,120,10),r('（以下「被告」という。）',240,140,120)];
  test('R036: aligned deep main items retain document-origin indent and use their own right edge',()=>{
   const p=page(1,[...title,heading,...mainRows,...reasonRows]);const raw=structuredClone(p.raw);const b=texts([p]);
   assert.ok(b.includes(W.repeat(6)+'１　'+long+'続き。'));assert.ok(b.includes(W.repeat(6)+'２　'+long+long+'終わり。'));assert.deepEqual(p.raw,raw);
  });
  test('R036: party fields and right-aligned aliases do not disable the distinct main body',()=>{
   const p=page(1,[...title,...party,heading,...mainRows,...reasonRows]);assert.ok(p.issues.some(s=>s.includes('複数段')));const b=texts([p]);
   assert.ok(b.includes(W.repeat(5)+'原告'+W.repeat(12)+'甲'));assert.ok(b.includes(W.repeat(22)+'（以下「原告」という。）'));assert.ok(b.includes(W.repeat(6)+'１　'+long+'続き。'));
  });
  test('R036: true unresolved columns inside the main region are not joined',()=>{
   const p=page(1,[...title,heading,r('甲乙',80,200,20),r('丙丁',210,200,20),r('戊己',80,220,20),r('庚辛',210,220,20),...reasonRows]);const b=texts([p]);assert.ok(p.issues.some(s=>s.includes('複数段')));assert.ok(!b.some(s=>s.includes('甲乙')&&s.includes('戊己')));
  });
  test('R036: hanging numbered title closing its parenthesis before a deeper independent paragraph',()=>{
   const p=page(1,[r('第１　事案',20,20),r('ア　'+long+'（条件となる事',40,40,320),r('実関係）',50,60,40),r('別の段落。',60,80,60),r('イ　次項',40,100,50)]);
   assert.equal(texts([p])[1],W.repeat(2)+'ア　'+long+'（条件となる事実関係）');assert.equal(texts([p])[2],W.repeat(4)+'別の段落。');
  });
  test('R036: hanging prose before a deeper paragraph on a page with separate money rows',()=>{
   const p=page(1,[r('第１　事案',20,20),r('イ　'+long,40,40,320),r('続きである。',50,60,60),r('別の段落。',60,80,60),r('ウ　次項',40,100,50),r('代金',70,120,20),r('１００円',210,120,40),r('費用',70,140,20),r('２００円',210,140,40)]);
   const b=texts([p]);assert.ok(b.includes(W.repeat(2)+'イ　'+long+'続きである。'));assert.ok(p.issues.some(s=>s.includes('複数段')));assert.ok(b.filter(s=>s.includes('１００円')||s.includes('２００円')).length===2);
  });
  test('R036: genuine deeper numbered item remains independent',()=>{
   const p=page(1,[r('第１　事案',20,20),r('イ　'+long,40,40,320),r('⑴　独立項目',50,60,60),r('別の段落。',60,80,60),r('ウ　次項',40,100,50)]);
   const b=texts([p]);assert.ok(!b.some(s=>s.includes(long)&&s.includes('⑴')));
  });
  test('R036: independent omission notice following a judicial name across a page break',()=>{
   const a=page(1,[r('本文は終了した。',20,350,80),r('裁　判　官　　甲　乙',150,420,110)]),b=page(2,[r('（別紙一覧は省略）',20,40,100)]);
   const t=texts([a,b]);assert.equal(t.at(-1),'（別紙一覧は省略）');assert.ok(t.at(-2).endsWith('甲　乙'));
  });
  test('R036: an ordinary reference to an appendix is not a new omission-note block',()=>{
   const p=page(1,[r(long,20,20,340),r('（別紙を参照した。）。',20,40,110)]);assert.equal(texts([p]).length,1);
  });
  // Matched original operator evidence, not raw's inferred intra-word spaces.
  const signRaw=[r('本文終了。',20,20,50),r('( 裁 判 長 裁 判 官 甲 乙 裁 判 官',20,40,300),r('丙　丁)',25,60,40)];
  function glyphs(text,y,x){const a=[];let i=0;for(const t of text){a.push({text:t,x0:x,x1:x+(t===' '?5:10),y,operator:y,index:i++});x+=t===' '?10:10;}return a;}
  test('R036: a source-proved parenthesized naming wrap removes only invented intra-word spaces',()=>{
   const p=page(1,signRaw);const a=p.lines[1],b=p.lines[2];
   a.sourceGlyphs=glyphs('(裁判長裁判官 甲乙 裁判官  ',40,20);b.sourceGlyphs=glyphs('丙 丁)',60,25);
   // Line widths/anchors reflect the proven physical glyph extent, not number of raw synthetic spaces.
   a.x1=a.sourceGlyphs.at(-3).x1;b.x1=b.sourceGlyphs.at(-1).x1;
   const t=texts([p]);assert.equal(t[1],'(裁判長裁判官　甲乙　裁判官　丙　丁)');
   const off=texts([p],{leading:false,internal:false,paragraph:false});assert.equal(off[1],signRaw[1].text);assert.equal(off[2],signRaw[2].text);
  });
  test('R036: without original glyph proof retain physical naming rows and all raw text',()=>{
   const p=page(1,signRaw);assert.ok(texts([p])[1].includes('\n'));assert.ok(texts([p])[1].includes('裁 判'));
  });
  test('R036: a prose run before consecutive separated value rows within one numbered section',()=>{
   const p=page(1,[r('第１　事案',20,20),r('ア　前提事実',40,40),r(long,60,60,300),r(long,60,80,300),r('最後の行。',60,100,50),r('家賃',70,120,20),r('１００円',210,120,40),r('費用',70,140,20),r('２００円',210,140,40),r('イ　次項',40,160,50)]);
   const b=texts([p]);assert.ok(b.some(s=>s.includes(long+long+'最後の行。')&&!s.includes('１００円')));assert.ok(b.some(s=>s.includes('１００円')&&!s.includes(long)));assert.ok(b.some(s=>s.includes('２００円')&&!s.includes(long)));assert.ok(p.issues.some(s=>s.includes('複数段')));
  });
  test('R036: a large unproved positioning gap in matched naming glyphs must not be erased',()=>{
   const p=page(1,[r('本文終了。',20,20,50),r('( 裁 判 長 裁 判 官 甲 乙)',20,40,150)]);
   const line=p.lines[1];line.sourceGlyphs=glyphs('(裁判長裁判官甲乙)',40,20);
   for(const g of line.sourceGlyphs.slice(7)){g.x0+=10;g.x1+=10;}
   const t=texts([p]);assert.equal(t[1],line.parts.map(p=>p.text).join(''));
   assert.ok(p.issues.some(s=>s.includes('記名欄')));
  });
});

describe('Party role gaps and compound labels', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const { documentBlocks,makePage } = _m2;
  const { positionedGlyphs } = _m3;
  const raster={data:new Uint8ClampedArray(1200*1500*4).fill(255),width:1200,height:1500,scale:3};
  const r=(text,x,y,width=Array.from(text).length*10)=>({text,x,y,width,height:10,dir:'ltr',hasEOL:false,transform:[10,0,0,10,x,y]});
  const page=(n,raw)=>makePage(n,400,500,raw,raster,[]);
  const b=p=>documentBlocks(p,new Map());const row=(bs,p,n)=>bs.find(z=>z.parts.some(x=>x.page===p&&x.line===n&&x.origin==='extracted'));const prefix=(bs,p,n)=>row(bs,p,n)?.parts.find(x=>x.page===p&&x.line===n)?.text;
  test('R044 party role gap is not a value column; corroborate repeated value starts',()=>{const p=page(1,[r('事件番号',20,20),r('言渡日',20,40),r('判　決',180,60,40),r('原',60,80),r(' ',70,80,60),r('告',130,80),r(' ',140,80,80),r('氏名',220,80),r('同訴訟代理人弁護士',60,100,100),r(' ',160,100,60),r('氏名',220,100),r('次の氏名',220,120),r('上記両名訴訟代理人弁護士',60,140,120),r(' ',180,140,40),r('氏名',220,140),r('次の氏名',220,160),r('主　文',180,180,40),r('１　請求。',30,200),r('理　由',180,220,40),r('第１　事案',20,240)]);const bs=b([p]);assert.equal(prefix(bs,1,4),'　'.repeat(4));assert.equal(prefix(bs,1,6),'　'.repeat(20));});
  test('R044 standalone parenthesized appendix after separate signature name',()=>{const p=page(1,[r('裁判官',130,400),r('氏　名',220,430)]),q=page(2,[r('（別紙）',20,20),r('一覧',20,40)]);const bs=b([p,q]);assert.notEqual(row(bs,1,2),row(bs,2,1));});
  test('R044 compound numerical label establishes a disposition continuation',()=>{const p=page(1,[r('主　文',180,20,40),r('１　長い本文の続きである長い文章',30,40,340),r('続き。',40,60,30),r('２(1) 長い本文の続きである長い文章',30,80,340),r('次の続き。',50,100,60),r('(2) 次の項。',40,120,70),r('理　由',180,140,40),r('第１　事案',20,160)]);const bs=b([p]);assert.equal(row(bs,1,2),row(bs,1,3));assert.equal(row(bs,1,4),row(bs,1,5));assert.notEqual(row(bs,1,4),row(bs,1,6));});
  test('R044 only composed positive horizontal transforms prove source glyphs',()=>{const names=['transform','beginText','setFont','setTextMatrix','showText','endText','setMiterLimit'];const ops=Object.fromEntries(names.map((n,i)=>[n,i+1]));const font=()=>({fontMatrix:[.001,0,0,.001,0,0],vertical:false,isType3Font:false,isInvalidPDFjsFont:false});const run=(sy,ty,miter=8)=>positionedGlyphs({fnArray:[1,2,3,4,5,6,7],argsArray:[[1,0,0,sy,0,100],[],['f',10],[[1,0,0,ty,20,40]],[[{unicode:'字',width:1000,isSpace:false}]],[],[miter]]},ops,(x,y)=>[x,y],font);assert.equal(run(-1,-1)?.[0]?.y,60);assert.equal(run(-1,1),null);assert.equal(run(-1,-1,0),null);});
});

describe('Terminal court signatures and disposition alignment', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const { makePage,documentBlocks,canExportText } = _m2;
  const item=(text,x,y,width=Array.from(text).length*10)=>({text,x,y,width,height:10,dir:'ltr',hasEOL:false,transform:[10,0,0,10,x,y]});
  const page=raw=>makePage(1,300,400,raw,{data:new Uint8ClampedArray(900*1200*4).fill(255),width:900,height:1200,scale:3},[]);
  const text=p=>documentBlocks([p],new Map()).map(b=>b.parts.map(x=>x.text).join(''));
  const signature=[item('最高裁判所第一小法廷',70,140),item('裁判長裁判官',110,160),item(' ',170,160,40),item('甲',210,160),item('乙',250,160),item('裁判官',140,180),item(' ',170,180,40),item('丙',210,180),item('丁',250,180)];
  test('terminal identified court signature is independent layout, not unresolved prose columns',()=>{
   const p=page([item('理由本文はここで終わる。',20,120),...signature]);
   assert.deepEqual(text(p),['理由本文はここで終わる。','　'.repeat(5)+'最高裁判所第一小法廷','　'.repeat(9)+'裁判長裁判官'+'　'.repeat(4)+'甲'+'　'.repeat(3)+'乙','　'.repeat(12)+'裁判官'+'　'.repeat(4)+'丙'+'　'.repeat(3)+'丁']);
   assert.deepEqual(p.issues,[]);assert.ok(canExportText([p]));
  });
  test('unidentified role tables or nonterminal signatures still trigger repeated gap warning',()=>{
   for(const raw of [signature.slice(1),[...signature,item('なお別の本文が続く。',20,200)],[...signature.slice(0,-1),item('丁。',250,180)]]){
    const p=page(raw);assert.ok(p.issues.some(s=>s.includes('複数段')));assert.equal(canExportText([p]),true);
   }
  });
  test('main disposition rows retain exact integer-em alignment without inventing noninteger spaces',()=>{
   const p=page([item('主文',100,20),item('第一文。',70,40),item('第二文。',70,60),item('理由',100,80),item('本文。',20,100)]);
   assert.deepEqual(text(p),['主文','　'.repeat(5)+'第一文。','　'.repeat(5)+'第二文。','理由','本文。']);
   const q=page([item('主文',100,20),item('第一文。',71.4,40),item('理由',100,80),item('本文。',20,100)]);
   assert.deepEqual(text(q),['主文','第一文。','理由','本文。']);
  });
});

describe('Local scope and opinion sections', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const { documentBlocks } = _m2;
  const text='原本の本文は右端まで未終止で次の物理行へ続く';
  const row=(text,x0,y,x1=350,kind='body')=>({x0,x1,y,height:10,kind,bands:[],parts:[{text,underline:false,origin:'extracted',item:0,start:0,end:text.length,page:0,line:0}]});
  function page(number,rows,extra={}){const raw=[];return {number,width:400,height:500,paths:[],issues:[],...extra,raw,lines:rows.map((r,i)=>({...r,parts:r.parts.map((p,k)=>{const x=k?r.x1-50:r.x0,width=r.parts.length>1?50:r.x1-r.x0,item=raw.length;raw.push({text:p.text,x,width,y:r.y,height:r.height,dir:'ltr',transform:[10,0,0,10,x,r.y]});return {...p,page:number,line:i+1,item};})}))};}
  const heading=(t='理由',y=20)=>row(t,190,y,210,'heading');
  const nextPage=()=>page(2,[row('続きの記載である。',40,40,130)]);
  function check(pages,join){const left=pages[0].lines.at(-1).parts[0],right=pages.at(-1).lines[0].parts[0];for(let mask=0;mask<8;mask++){const o={leading:!!(mask&1),internal:!!(mask&2),paragraph:!!(mask&4)},copy=structuredClone(pages),blocks=documentBlocks(copy,new Map(),o),at=p=>blocks.findIndex(b=>b.parts.some(q=>q.page===p.page&&q.line===p.line&&q.origin==='extracted'&&q.text.trim()));assert.ok(at(left)>=0&&at(right)>=0);assert.equal(at(left)===at(right),join&&o.paragraph,`actual page edge / mask ${mask}`);assert.deepEqual(blocks.flatMap(b=>b.parts.filter(p=>p.origin==='extracted')),pages.flatMap(p=>p.lines.flatMap(l=>l.parts)));assert.deepEqual(copy,pages,'unchanged raw, paths and warnings');}}
  function opinion({intro='裁判官甲乙の補足意見は、次のとおりである。',label='１　',prior='申立てを却下する。',first=text,next=text,third='前の記載。'}={}){return [page(1,[heading('主文'),row(prior,100,100,250),row(intro,50,120,250),row(label+first,50,140),row(next,40,160),row(third,40,180,130),row(text,40,420)]),nextPage()];}
  function boxed({paths=[{x0:40,x1:350,y0:40,y1:90}],issues=['罫線付きの表・格子構造: 行列関係未解決'],extra={},ys=[370,395,420]}={}){return [page(1,[row('冒頭書誌',50,60,160),heading('理由',120),...ys.map(y=>row(text,40,y))],{paths,issues,...extra}),nextPage()];}
  function splitRow(t,y){const a=row(t,40,y,350);a.parts.push({text:'金額',underline:false,origin:'extracted',item:0,start:0,end:2,page:0,line:0});return a;}
  function tail({witness=true,label='ア　独立見出し',separated=true,extra={}}={}){const a=[heading(),row('先行の完結。',40,330,130)];if(witness)a.push(row(text,50,350),row(text,40,370),row(text,40,390));a.push(row(text,40,420));const b=[row('続きの記載である。',40,40,130),row(label,40,60,130)];if(separated)b.push(splitRow('費目一',80),splitRow('費目二',100));return [page(1,a),page(2,b,{issues:['複数段・表の可能性: 読み順未解決'],...extra})];}
  const cases=[['standalone opinion establishes body section',()=>opinion(),true],['opinion with embedded terminal punctuation and later body proof',()=>opinion({first:'本件は原本の記載（以下「甲」という。）',next:text}),true],['embedded terminal punctuation without later unfinished body proof',()=>opinion({first:'本件は原本の記載（以下「甲」という。）',next:'独立の記載。'}),false],['no standalone opinion introduction',()=>opinion({intro:'裁判官の補足意見について検討する。'}),false],['opinion without numbered prose',()=>opinion({label:''}),false],['opinion without completed disposition',()=>opinion({prior:'原文の未終止記載'}),false],['clear prose below isolated boxed metadata',()=>boxed(),true],['grid with only one adjacent prose pair',()=>boxed({ys:[360,380,420]}),false],['grid overlaps body',()=>boxed({paths:[{x0:40,x1:350,y0:370,y1:440}]}),false],['grid warning without geometric proof',()=>boxed({paths:[]}),false],['confirmed table',()=>boxed({extra:{physicalTables:[{}]}}),false],['nonhorizontal warning',()=>boxed({issues:['罫線付きの表・格子構造: 行列関係未解決','非横書き']}),false],['unresolved column warning',()=>boxed({issues:['罫線付きの表・格子構造: 行列関係未解決','複数段・表の可能性: 読み順未解決']}),false],['isolated leading tail before separate numbered section',()=>tail(),true],['tail lacks repeated prior continuation column',()=>tail({witness:false}),false],['tail lacks independent numbered heading',()=>tail({label:'次の記載'}),false],['tail lacks localization evidence',()=>tail({separated:false}),false],['tail with image',()=>tail({extra:{image:{width:10,height:10,dataUrl:'data:image/png;base64,AA=='}}}),false],['tail with actual table',()=>tail({extra:{physicalTables:[{}]}}),false]];
  for(const [name,make,join] of cases)test('R050 trial2 local scope: '+name,()=>check(make(),join));
});

describe('Corpus signature attestations and page ordinals', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const { makePage,documentBlocks,canExportText } = _m2;
  const court='\u6700\u9ad8\u88c1\u5224\u6240\u5927\u6cd5\u5ef7', chief='\u88c1\u5224\u9577\u88c1\u5224\u5b98', judge='\u88c1\u5224\u5b98', sp='\u3000';
  const body='\u672c\u6587\u306f\u3053\u3053\u3067\u7d42\u308f\u308b\u3002', note=judge+'\u7532\u4e59\u306f\u6b7b\u4ea1\u306b\u3064\u304d\u7f72\u540d\u62bc\u5370\u3059\u308b\u3053\u3068\u304c\u3067\u304d\u306a\u3044\u3002';
  const item=(text,x,y,width=Array.from(text).length*10)=>({text,x,y,width,height:10,dir:'ltr',hasEOL:false,transform:[10,0,0,10,x,y]});
  const page=(number,raw)=>makePage(number,400,400,raw,{data:new Uint8ClampedArray(1200*1200*4).fill(255),width:1200,height:1200,scale:3},[]);
  const text=pages=>documentBlocks(pages,new Map()).map(b=>b.parts.map(p=>p.text).join(''));
  const sign=(role,x,y,a,b)=>[item(role,x,y),item(a,210,y),item(b,250,y)];
  const rows=[item(body,20,30),item(court,70,60),...sign(chief,110,80,'\u7532','\u4e59'),...sign(judge,140,100,'\u4e19','\u4e01'),item(note,30,120),...sign(chief,110,140,'\u7532','\u4e59')];
  test('complete terminal court signature with an inability attestation and chief certification preserves every row',()=>{
   const p=page(1,rows);
   assert.deepEqual(text([p]),[body,sp.repeat(5)+court,sp.repeat(9)+chief+sp.repeat(4)+'\u7532'+sp.repeat(3)+'\u4e59',sp.repeat(12)+judge+sp.repeat(4)+'\u4e19'+sp.repeat(3)+'\u4e01',sp+note,sp.repeat(9)+chief+sp.repeat(4)+'\u7532'+sp.repeat(3)+'\u4e59']);
   assert.deepEqual(p.issues,[]); assert.ok(canExportText([p]));
  });
  test('an attestation does not exempt ordinary prose, a missing chief certification or a nonterminal signature',()=>{
   for(const raw of [rows.map(i=>i.text===note?{...i,text:body}:i),rows.slice(0,-3),[...rows,item(body,20,180)],rows.map(i=>i.y===140&&i.text===chief?{...i,text:judge,width:30}:i)]){
    const p=page(1,raw);text([p]);assert.ok(p.issues.some(s=>s.includes('\u8907\u6570\u6bb5')));assert.equal(canExportText([p]),true);
   }
  });
  test('a spaced judicial role in a parenthesized signature preserves the physical naming layout',()=>{
   const spaced='('+Array.from(chief).join(' ')+' '+ '\u7532'; const last=judge+' \u4e59)';
   const p=page(1,[item(body,20,40),item(spaced,20,60),item(last,25,80)]);
   assert.deepEqual(text([p]),[body,spaced+'\n '+last]);assert.deepEqual(p.issues,[]);
  });
  const numbered=(n,x=195,y=380,label=String(n))=>page(n,[item('\u672c\u6587\u306e\u6587\u3002',20,40),item(label,x,y,label.length*10)]);
  test('three consecutive matching bottom ordinals separate only proven printed page numbers and retain raw items',()=>{
   const pages=[1,2,3,4].map(n=>numbered(n)); const before=structuredClone(pages.map(p=>({raw:p.raw,parts:p.lines.map(l=>l.parts)})));
   assert.ok(!text(pages).join('').match(/[0-9]/));assert.ok(pages.every(p=>p.lines.at(-1).kind==='footer'));
   assert.deepEqual(pages.map(p=>({raw:p.raw,parts:p.lines.map(l=>l.parts)})),before);
   assert.ok(!text(pages).join('').match(/[0-9]/));
  });
  test('independent aligned runs separated by a change of layout are evaluated independently',()=>{
   const pages=[1,2,3,4,5,6].map(n=>numbered(n,n<4?195:205,n<4?380:370));text(pages);assert.ok(pages.every(p=>p.lines.at(-1).kind==='footer'));
  });
  test('isolated, misaligned, incorrect, interrupted or body-adjacent numeric rows remain text',()=>{
   for(const pages of [[numbered(1)],[numbered(1),numbered(2)],[numbered(1),numbered(2,195,350),numbered(3)],[numbered(1),numbered(3),numbered(4)],[numbered(1),numbered(2,195,380,'7'),numbered(3)],[1,2,3].map(n=>page(n,[item(body,20,365),item(String(n),195,380,10)])),[1,2,3].map(n=>numbered(n,20))]){
    text(pages);assert.ok(pages.every(p=>p.lines.at(-1).kind==='body'));
   }
  });
});
