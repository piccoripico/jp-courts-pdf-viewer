import { describe } from 'node:test';
import * as _m0 from 'node:test';
import * as _m1 from 'node:assert/strict';
import * as _m2 from '../../../extension/js/layout/core.js';
import * as _m3 from '../../../extension/js/pdf/paths.js';

describe('Margin line numbers and pre-heading restoration', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const { makePage,documentBlocks,defaultRestoration,plainText } = _m2;
  const W='\u3000',r=(text,x,y,width=Array.from(text).length*10,height=10,fontName='body')=>({text,x,y,width,height,fontName,dir:'ltr',hasEOL:false,transform:[height,0,0,height,x,y]});
  const raster={data:new Uint8ClampedArray(1200*1500*4).fill(255),width:1200,height:1500,scale:3};
  const page=(n,raw,layouts=[])=>makePage(n,400,500,raw,raster,[],new Map(),layouts);
  const text=(pages,opts=defaultRestoration)=>documentBlocks(pages,new Map(),opts).map(b=>b.parts.map(p=>p.text).join(''));
  const long='長い文章の続きを検証するため本文を記載している';
  const marker=(n,y,x=30,h=6)=>r(String(n),x-String(n).length*3,y,String(n).length*3,h,'margin');
  const numbered=[marker(5,100),marker(10,200),marker(15,300)];
  const prose=Array.from({length:15},(_,i)=>r(long,50,20+i*20,310));
  test('A: proved margin sequence is separated before text geometry; raw stays unchanged, blank numbered row is not output',()=>{
   const raw=[...prose.filter(x=>x.y!==200),...numbered],before=structuredClone(raw),p=page(1,raw);
   assert.deepEqual(p.raw,before);assert.deepEqual(p.marginLineNumbers,[14,15,16]);
   assert.equal(p.lines.length,14);assert.ok(p.lines.every(l=>l.x0===50));assert.ok(!p.issues.some(s=>s.includes('複数段')));
   assert.equal(text([p],{leading:false,internal:false,paragraph:false}).join(''),long.repeat(14));
  });
  test('A: no deletion for an isolated numeral or a nonperiodic, misaligned, same-size or body-internal series',()=>{
   const variants=[[marker(5,100)],[marker(5,100),marker(10,200),marker(20,300)],[marker(5,100),marker(10,200,36),marker(15,300)],[marker(5,100,30,10),marker(10,200,30,10),marker(15,300,30,10)],[marker(5,100,100),marker(10,200,100),marker(15,300,100)]];
   for(const marks of variants){const p=page(1,[...prose,...marks]);assert.deepEqual(p.marginLineNumbers??[],[]);assert.ok(text([p]).join('').includes('5'));}
  });
  test('A: a short following page uses a proved matching layout, not an arbitrary singleton',()=>{
   const layouts=[];page(1,[...prose,...numbered],layouts);
   const p=page(2,[...prose.slice(0,6),marker(5,100)],layouts);assert.deepEqual(p.marginLineNumbers,[6]);
   const q=page(3,[...prose.slice(0,6),marker(5,120)],layouts);assert.deepEqual(q.marginLineNumbers??[],[]);
  });
  test('B: continuous indented pre-heading prose is restored without joining independent metadata',()=>{
   const p=page(1,[r('事件番号',50,20),r('言渡日',50,40),r(long,60,80,300),r(long,50,100,310),r(long,50,120,310),r('終わる。',50,140),r('主文',190,160),r('請求を棄却する。',100,180),r('理由',190,200),r(long,50,220,310)]);
   assert.deepEqual(text([p]).slice(0,4),['事件番号','言渡日',W+long+long+long+'終わる。','主文']);
  });
  test('B: closing quotation and decimal dot do not split proved printed continuation',()=>{
   const p=page(1,[r('第１　事案',40,20),r(long+'「引用」',60,40,300),r(long+'１４．',60,60,300),r('６パーセントである。',60,80,100)]);
   assert.deepEqual(text([p]),['第１　事案',W.repeat(2)+long+'「引用」'+long+'１４．６パーセントである。']);
  });
  test('B: a full nonterminal line may continue on the next page at the same inset; real new labels remain independent',()=>{
   const a=page(1,[r('第１　事案',40,350),r(long,60,430,300)]),b=page(2,[r('続く。',60,40,40),r('第２　判断',40,60)]);
   assert.deepEqual(text([a,b]),['第１　事案',W.repeat(2)+long+'続く。','第２　判断']);
  });
  test('B: numbered hanging wrap before an ancestor label or a following inset paragraph',()=>{
   for(const next of [r('２　判断',40,80),r(long,80,80,280)]){
    const p=page(1,[r('第１　事案',40,20),r('イ　'+long,60,40,300),r('続きを終える。',70,60,70),next]);
    assert.equal(text([p])[1],W.repeat(2)+'イ　'+long+'続きを終える。');
   }
  });
  test('C: complete terminal naming across a page break retains the original independent rows and their shared left origin',()=>{
   const a=page(1,[r('本文の末尾。',40,350),r('最高裁判所大法廷',90,390),r('裁判長裁判官',130,420),r('甲　乙',230,420)]);
   const b=page(2,[r('裁判官',160,40),r('丙　丁',230,40),r('裁判官',160,60),r('戊　己',230,60)]);
   assert.deepEqual(text([a,b]),['本文の末尾。',W.repeat(5)+'最高裁判所大法廷',W.repeat(9)+'裁判長裁判官'+W.repeat(4)+'甲　乙',W.repeat(12)+'裁判官'+W.repeat(4)+'丙　丁',W.repeat(12)+'裁判官'+W.repeat(4)+'戊　己']);
   assert.ok(!b.issues.some(s=>s.includes('複数段')));
  });
  test('A: printed five-line labels follow the real row grid through variable paragraph spacing',()=>{
   const rows=prose.map((x,i)=>({...x,y:x.y+(i>=10?10:0)}));
   const marks=[marker(5,100),marker(10,200),marker(15,310)];
   const p=page(1,[...rows,...marks]);assert.deepEqual(p.marginLineNumbers,[15,16,17]);
   const q=page(1,[...rows,marker(5,100),marker(10,200),marker(15,330)]);assert.deepEqual(q.marginLineNumbers??[],[]);
  });
  test('A: sparse numbered page uses the established layout and nonnumeric body font size',()=>{
   const layouts=[];page(1,[...prose,...numbered],layouts);
   const p=page(2,[...prose.slice(0,2),...numbered],layouts);assert.deepEqual(p.marginLineNumbers,[2,3,4]);
   const q=page(1,[...prose.slice(0,2),...numbered]);assert.deepEqual(q.marginLineNumbers??[],[]);
  });

  test('C: terminal naming never erases independently evidenced pre-heading columns',()=>{
   const p=page(1,[r('事件',40,20),r('甲',150,20),r('当事者',40,40),r('乙',150,40),r('主文',190,80),r('棄却する。',40,100),r('最高裁判所大法廷',90,150),r('裁判長裁判官',130,180),r('甲　乙',260,180),r('裁判官',160,200),r('丙　丁',260,200)]);
   assert.ok(p.issues.some(s=>s.includes('複数段')));text([p]);assert.ok(p.issues.some(s=>s.includes('複数段')));
  });
});

describe('Page-return paragraphs, patent labels, and party geometry', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const { makePage,documentBlocks,defaultRestoration,html,markdown,plainText } = _m2;
  const W='\u3000',long='長い文章の続きを確認するために本文を記載している';
  const line=(text,x0,y,x1=x0+Array.from(text).length*10,kind='body')=>({x0,x1,y,height:10,kind,bands:[],parts:[{text,underline:false,origin:'extracted',item:0,start:0,end:text.length,page:0,line:0}]});
  const page=(number,lines,extra={})=>({number,width:400,height:500,raw:[],paths:[],issues:[],lines:lines.map((l,i)=>({...l,parts:l.parts.map(p=>({...p,page:number,line:i+1,item:i}))})),...extra});
  const blocks=(pages,opts=defaultRestoration)=>documentBlocks(pages,new Map(),opts);
  const texts=(pages,opts=defaultRestoration)=>blocks(pages,opts).map(b=>b.parts.map(p=>p.text).join(''));
  const opening=()=>page(1,[line('事件番号',20,20),line('言渡日',20,40),line('判　決',185,60,215),line('主　文',185,80,215,'heading'),line('理由',190,100,210,'heading'),line('第１　事案',20,130),line('先行段落が終了した。',50,400,160),line(long,60,420,360),line('- 1 -',180,480,220,'footer')]);
  const following=(text='続きである。',x=50,y=40,extra={})=>page(2,[line(text,x,y),line('第２　判断',20,60)],extra);
  const joins=(pages,a,b)=>blocks(pages).some(z=>z.parts.some(p=>p.page===a[0]&&p.line===a[1]&&p.origin==='extracted')&&z.parts.some(p=>p.page===b[0]&&p.line===b[1]&&p.origin==='extracted'));
  test('R038: a newly indented complete-width paragraph wraps to the established prior left edge across pages',()=>{
   const p=[opening(),following()];assert.equal(joins(p,[1,8],[2,1]),true);assert.ok(texts(p).includes(W.repeat(4)+long+'続きである。'));
  });
  for(const [name,alter] of [['new deeper line',p=>p[1].lines[0].x0=70],['unproved return edge',p=>p[1].lines[0].x0=40],['completed row',p=>p[0].lines[7].parts[0].text+='。'],['numbered successor',p=>p[1].lines[0].parts[0].text='ア　次項'],['prior incomplete',p=>p[0].lines[6].parts[0].text='前の文章'],['unsupported page',p=>p[1].physicalTables=[{}]],['discontinuous page',p=>p[1].number=3]])test('R038: no arbitrary page return: '+name,()=>{const p=[opening(),following()];alter(p);assert.equal(joins(p,[1,8],[2,1]),false);});
  for(const label of ['【０００１】','２ｉ　','２ｈ’２　'])test('R038: explicitly delimited patent item '+label,()=>{
   const p=page(1,[line('第１　事案',20,20),line(label+long,60,40,360),line('続きである。',70,60,150),line('ア　次項',60,80,150)]);
   assert.equal(joins([p],[1,2],[1,3]),true);assert.equal(joins([p],[1,2],[1,4]),false);
  });
  test('R038: numbered patent sibling is never an ordinary continuation',()=>{const p=page(1,[line('第１　事案',20,20),line('【０００１】'+long,60,40,360),line('【０００２】次項',70,60,150),line('ア　次項',60,80,150)]);assert.equal(joins([p],[1,2],[1,3]),false);});
  test('R038: standalone appendix after name row begins an independent section',()=>{
   const a=page(1,[line('本文が終了した。',20,200),line('裁判長裁判官　甲　乙',160,240,360),line('- 1 -',180,480,220,'footer')]);
   const b=page(2,[line('別紙',20,40),line('製品目録',180,60,220),line('１　項目',30,90)]);
   assert.equal(joins([a,b],[1,2],[2,1]),false);assert.ok(texts([a,b]).includes('別紙'));
  });
  test('R038: ordinary inline appendix reference is not a section label',()=>{
   const a=page(1,[line(long,20,420,360)]),b=page(2,[line('別紙のとおりである。',20,40),line('第２　判断',20,60)]);assert.equal(joins([a,b],[1,1],[2,1]),true);
  });
  const r=(text,x,y,width=Array.from(text).length*10)=>({text,x,y,width,height:10,dir:'ltr',hasEOL:false,transform:[10,0,0,10,x,y],fontName:'body'});
  const raster={data:new Uint8ClampedArray(1200*1500*4).fill(255),width:1200,height:1500,scale:3};
  function parties(proof=true){
   const raw=[r('事件番号',20,20),r('言渡日',20,40),r('判　決',185,60,30)];
   const group=[['原','告','甲','乙'],['被','告','丙','丁'],['同','戊','己']];
   const glyphRows=[];
   for(const [i,chars] of group.entries()){
    const y=80+i*20,positions=chars.length===4?[60,122.6,200,330]:[60,200,330];const glyphs=[];
    for(const [j,c] of chars.entries()){const x=positions[j];if(j){const p=positions[j-1]+10;raw.push(r(' ',p,y,x-p));}raw.push(r(c,x,y,10));glyphs.push({text:c,x0:x,x1:x+10,y,operator:y,index:j});}glyphRows.push(glyphs);
   }
   raw.push(r('主　文',185,160,30),r('１　本文。',30,180));
   const p=makePage(1,400,500,raw,raster,[]);if(proof)for(const [i,g] of glyphRows.entries())p.lines[i+3].sourceGlyphs=g;return p;
  }
  test('R038: distributed party geometry preserves absolute glyph anchors, not raw synthetic half-spaces',()=>{
   const p=parties(),old=structuredClone(p),t=texts([p]);
   const expected=W.repeat(4)+'原'+W.repeat(5)+' '+'告'+W.repeat(6)+' '+'甲'+W.repeat(12)+'乙';
   assert.equal(t[3],expected);assert.deepEqual(p.raw,old.raw);assert.deepEqual(p.lines,old.lines);
   assert.equal(texts([structuredClone(old)],{leading:false,internal:true,paragraph:true})[3],expected.slice(4));
   assert.equal(texts([structuredClone(old)],{leading:true,internal:false,paragraph:true})[3],texts([parties(false)],{leading:true,internal:false,paragraph:true})[3]);
  });
  test('R038: missing or ambiguous party glyph evidence leaves prior physical spaces',()=>{
   const p=parties(),q=parties(false);p.lines[3].sourceGlyphs[1].index=0;
   assert.equal(texts([p])[3],texts([q])[3]);
  });
  test('R038: party analysis and warnings do not change across restoration switches',()=>{
   const p=parties(),old=structuredClone(p);let expected;
   for(const leading of [false,true])for(const internal of [false,true])for(const paragraph of [false,true]){const copy=structuredClone(old);texts([copy],{leading,internal,paragraph});expected??=copy;assert.deepEqual(copy,expected);}
  });
  test('R038: exact new shared image label and self-contained noncollapsed exports',()=>{
   const img={kind:'image',page:35,image:{width:1,height:1,dataUrl:'data:image/png;base64,AA=='}};const label='PDF 35ページ（画像あり）';
   for(const f of [html,markdown]){const output=f([img]);assert.ok(output.includes(`alt="${label}"`));assert.ok(!output.includes('<figcaption'));assert.equal(output.split(img.image.dataUrl).length,2);assert.ok(!output.includes('<details'));}
   assert.equal(plainText([img]),'［画像］');
  });

  test('R038: a patent citation within a full-width same-left prose continuation is not a numbered paragraph',()=>{
   const p=page(1,[line('理由',190,20,210,'heading'),line(long+'及び',50,40,360),line('【０００１】及び【０００２】を参照する。',50,60,260),line('ア　次項',40,80,150)]);
   assert.equal(joins([p],[1,2],[1,3]),true);
  });
  test('R038: a patent citation continuing a preceding page stays inside the paragraph',()=>{
   const a=page(1,[line(long+'及び',50,420,360)]),b=page(2,[line('【０００１】を参照する。',50,40,180),line('第２　判断',20,60)]);
   assert.equal(joins([a,b],[1,1],[2,1]),true);
  });
  async function partyOperators(bad=false){
   const p=parties(),ops={beginText:1,setFont:2,setTextMatrix:3,showText:4,endText:5};
   const fnArray=[1,2],argsArray=[[],['f',10]];
   const put=(text,x,y,width)=>{fnArray.push(3,4);argsArray.push([[1,0,0,1,x,y]],[[{unicode:text,width:width*100,isSpace:text===' '}]]);};
   const rows=p.lines.slice(3,6);for(const l of rows){for(const g of l.sourceGlyphs)put(g.text,g.x0,g.y,g.x1-g.x0);delete l.sourceGlyphs;}
   const l=rows[0],i=p.raw.length;p.raw.push(r('5',20,l.y,4));p.marginLineNumbers=[i];put(bad?'6':'5',20,l.y,4);put(' ',l.x1-.1,l.y,5);
   const font=()=>({fontMatrix:[.001,0,0,.001,0,0],vertical:false,isType3Font:false,isInvalidPDFjsFont:false});
   fnArray.push(5);argsArray.push([]);
   const {sourceLayoutEvidence}=await import('../../../extension/js/pdf/source-glyphs.js');sourceLayoutEvidence(p,{fnArray,argsArray},ops,(x,y)=>[x,y],font);return {p,rows};
  }
  test('R038: complete party evidence matches already-excluded margin number and bounds interior whitespace',async()=>{
   const {p,rows}=await partyOperators();assert.ok(rows.every(l=>l.sourceGlyphs?.length));assert.equal(p.raw[p.marginLineNumbers[0]].text,'5');assert.equal(rows[0].sourceGlyphs.map(g=>g.text).join(''),'原告甲乙');
  });
  test('R038: inconsistent excluded margin glyph cannot establish a complete party region',async()=>{
   const {rows}=await partyOperators(true);assert.ok(rows.every(l=>!l.sourceGlyphs));
  });
});

describe('Document-origin projection and appendix isolation', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const { makePage,documentBlocks,defaultRestoration } = _m2;
  const W='\u3000',long='長い文章の続きを確認するために本文を記載している';
  const row=(text,x0,y,x1=x0+Array.from(text).length*10,kind='body')=>({x0,x1,y,height:10,kind,bands:[],parts:[{text,underline:false,origin:'extracted',item:0,start:0,end:text.length,page:0,line:0}]});
  const page=(number,lines,extra={})=>({number,width:400,height:500,raw:[],paths:[],issues:[],lines:lines.map((l,i)=>({...l,parts:l.parts.map(p=>({...p,page:number,line:i+1,item:i}))})),...extra});
  const head=()=>page(1,[row('事件番号',20,20),row('言渡日',20,40),row('判　決',185,60,215),row('主　文',185,80,215,'heading'),row('１　請求。',30,100),row('理由',190,120,210,'heading'),row('第１　事案',20,140)]);
  const texts=(p,opts=defaultRestoration,runs=new Map())=>documentBlocks(p,new Map(),opts,runs).map(b=>b.parts.map(p=>p.text).join(''));
  const joins=(p,a,b,runs=new Map())=>documentBlocks(p,new Map(),defaultRestoration,runs).some(z=>z.parts.some(p=>p.page===a[0]&&p.line===a[1]&&p.origin==='extracted')&&z.parts.some(p=>p.page===b[0]&&p.line===b[1]&&p.origin==='extracted'));
  const footer=n=>row('- '+n+' -',180,480,220,'footer');
  const r=(text,x,y,width=Array.from(text).length*10)=>({text,x,y,width,height:10,dir:'ltr',hasEOL:false,transform:[10,0,0,10,x,y],fontName:'body'});
  const raster={data:new Uint8ClampedArray(1200*1500*4).fill(255),width:1200,height:1500,scale:3};

  test('R039: numbered heading on wholly inset page retains proven document-origin leading placement',()=>{
   const p=[head(),page(2,[row('ア　下位項目',60,40,120),row(long,80,60,360),row('先行段落の本文。',70,80,150),row('イ　次の項目',60,100,120),row('終わり。',70,120,120)])];
   assert.ok(texts(p).includes(W.repeat(4)+'ア　下位項目'));
   assert.ok(texts(p).includes(W.repeat(4)+'イ　次の項目'));
   assert.ok(texts(p,{leading:false,internal:true,paragraph:true}).includes('イ　次の項目'));
  });
  test('R039: full independent paragraph uses origin, not local indentation of the next physical line',()=>{
   const p=[head(),page(2,[row('ア　見出し',60,40,140),row(long,80,60,360),row('続きである。',70,80,130),row('イ　次項',60,100,120)])];
   assert.ok(texts(p).includes(W.repeat(6)+long+'続きである。'));
  });
  test('R039: no document-origin indentation without proven aligned pre-title rows',()=>{
   const p=head();p.lines[1].x0=40;const q=page(2,[row('ア　下位項目',60,40,150),row('終わり。',70,60,120)]);
   assert.ok(texts([p,q]).includes('ア　下位項目'));
  });
  test('R039: proven full body in a numbered region ends before separate aligned value rows',()=>{
   const p=makePage(1,400,500,[r('第１　事案',20,20),r('ｂ　'+long,60,40,300),r('続きである。',70,60,60),r('靴代',80,80,20),r('２１４５円',230,80,50),r('代金',80,100,20),r('２６００円',230,100,50),r('ｃ　次項',60,120,50)],raster,[]);
   assert.ok(p.issues.some(s=>s.includes('複数段')));assert.equal(joins([p],[1,2],[1,3]),true);assert.equal(joins([p],[1,3],[1,4]),false);
  });
  test('R039: numbered hanging tail followed by a shallower independent heading',()=>{
   const p=page(1,[row('第１　事案',20,20),row('ｄ　'+long,60,40,360),row('した。',70,60,100),row('( ｳ )　次項',50,80,140)]);
   assert.equal(joins([p],[1,2],[1,3]),true);assert.equal(joins([p],[1,3],[1,4]),false);
  });
  const numberedOpening=()=>page(1,[row('第１　事案',20,360),row('ア　'+long,60,380,360),row('終了した。',70,400,140),row('イ　'+long,60,440,360),footer(1)]);
  const numberedFollowing=(text='続きである。',x=70,extra={})=>page(2,[row(text,x,40,140),row('ウ　次項',60,60,140),row('終了。',70,80,120)],extra);
  test('R039: numbered opening at page end joins its next-page hanging continuation before a sibling',()=>{
   assert.equal(joins([numberedOpening(),numberedFollowing()],[1,4],[2,1]),true);
  });
  for(const [name,make] of [
   ['independent number',()=>[numberedOpening(),numberedFollowing('ウ　次項')]],
   ['explicit leading',()=>[numberedOpening(),numberedFollowing('　独立の段落')]],
   ['image',()=>[numberedOpening(),numberedFollowing(undefined,70,{image:{},issues:['画像描画']})]],
   ['nonadjacent page',()=>[numberedOpening(),page(3,numberedFollowing().lines)]],
   ['unproved hanging offset',()=>[numberedOpening(),numberedFollowing(undefined,100)]],
   ['completed predecessor',()=>{const a=numberedOpening();a.lines[3].parts[0].text+='。';return [a,numberedFollowing()]}]
  ])test('R039: no false cross-page join: '+name,()=>assert.equal(joins(make(),[1,4],[2,1]),false));
  test('R039: original printed leading run excludes new cross-page hanging inference',()=>{
   const p=[numberedOpening(),numberedFollowing()];const runs=new Map([[2,new Map([[1,{x0:60,x1:70,advances:[10]}]])]]);assert.equal(joins(p,[1,4],[2,1],runs),false);
  });
  test('R039: closed numbered parenthetical title proves return to continuation edge at page break',()=>{
   const a=page(1,[row('第１　事案',20,340),row('ア　'+long+'（資料の',40,380,360),row('説明）',50,400,90),row(long,60,420,360),footer(1)]);
   const b=page(2,[row('続きである。',50,40,130),row('イ　次項',40,60,120)]);
   assert.equal(joins([a,b],[1,4],[2,1]),true);
  });
  test('R039: numbered standalone appendix heading after signature is independent',()=>{
   const a=page(1,[row('本文終了。',20,200),row('裁判官　甲　乙',160,240,360),footer(1)]);
   const b=page(2,[row('別紙１',20,40,50),row('計算結果',20,60,60),row('注記。',20,80,60)]);
   assert.equal(joins([a,b],[1,2],[2,1]),false);assert.ok(texts([a,b]).includes('別紙１'));
  });
  test('R039: ordinary numbered appendix citation is not a standalone appendix label',()=>{
   const a=page(1,[row(long,20,420,360)]),b=page(2,[row('別紙１記載のとおりである。',20,40,180),row('第２　判断',20,60)]);
   assert.equal(joins([a,b],[1,1],[2,1]),true);
  });

  const pitchPage=(steps=[10.5,10.5,10.5,10.5],deep=104)=>{
   const lines=[];for(const [i,step] of steps.entries()){
    lines.push(row('ア　'+long,41,40+i*80,360),row('続きである。',41+step,60+i*80,140));
   }
   lines.push(row('イ　深い項目',deep,360,190));return page(2,lines);
  };
  test('R039: repeated physical placement pitch projects a deep absolute offset without widening tolerance',()=>{
   assert.ok(texts([head(),pitchPage()]).includes(W.repeat(8)+'イ　深い項目'));
  });
  test('R039: lack of pitch consensus falls back to body em instead of projected pitch',()=>{
   const p=[head(),pitchPage([10.5,9.1,10.9,9.2],102.5)];
   const result=texts(p);assert.ok(result.includes(W.repeat(8)+' イ　深い項目'));assert.equal(p[1].issues.filter(x=>x.includes('字下げ')).length,0);
  });
  test('R039: measured source advance has priority over repeated geometric pitch',()=>{
   const q=pitchPage();q.raw=q.lines.map(l=>({text:l.parts[0].text,x:l.x0,y:l.y,width:l.x1-l.x0,height:10,dir:'ltr',hasEOL:false,transform:[10,0,0,10,l.x0,l.y],fontName:'body'}));
   const result=documentBlocks([head(),q],new Map([['body',1200]])).map(b=>b.parts.map(p=>p.text).join(''));
   assert.ok(result.includes(W.repeat(7)+'イ　深い項目'));
  });
  test('R039: role and independent name lines retain pre-existing local placement',()=>{
   const q=page(2,[row('本文はここで終わる。',60,200,220),row('裁判長裁判官',80,240,140),row('甲　乙',90,280,130)]);
   const result=texts([head(),q]);assert.ok(result.includes(W.repeat(2)+'裁判長裁判官'));assert.ok(result.includes(W.repeat(3)+'甲　乙'));
  });

  test('R039: proven independent appendix and subsequent pages do not inherit judgment placement origin',()=>{
   const a=page(2,[row('本文終了。',20,200,140),row('裁判官　甲　乙',160,240,360),footer(2)]);
   const b=page(3,[row('別紙１',40,40,70),row('計算結果',40,60,80),row('ア　独立項目',60,100,140),row('続きである。',70,120,140),footer(3)]);
   const c=page(4,[row('イ　次の項目',80,40,180),row('終わり。',90,60,140)]);
   const result=texts([head(),a,b,c]);assert.ok(result.includes(W.repeat(2)+'ア　独立項目'));assert.ok(result.includes('イ　次の項目'));
  });
  test('R039: differently sized appendix cannot contribute pitch from later matching-size pages',()=>{
   const a=page(2,[row('イ　深い項目',100,40,180),row('本文終了。',110,60,180),row('裁判官　甲　乙',160,240,360),footer(2)]);
   const b=page(3,[row('別紙１',40,40,70),row('計算結果',40,60,80),footer(3)],{width:450});
   const c=pitchPage();c.number=4;c.lines.forEach(l=>l.parts.forEach(p=>p.page=4));
   assert.ok(texts([head(),a,b,c]).includes(W.repeat(8)+'イ　深い項目'));
  });
  test('R039: leftward conflicting page body does not establish new document-origin projection',()=>{
   const q=page(2,[row('別の配置。',10,20,100),row('ア　見出し',60,40,140),row(long,80,60,360),row('続きである。',70,80,130),row('イ　次項',60,100,120)]);
   assert.ok(texts([head(),q]).includes(long+'続きである。'));
  });
});

describe('Aligned amount rows and image-band body regions', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const { documentBlocks,defaultRestoration,makePage } = _m2;
  const { extractPaths } = _m3;
  const W='\u3000',long='長い文章を記載してその印刷折返しを検証するための本文';
  const r=(text,x,y,width=Array.from(text).length*10,height=10)=>({text,x,y,width,height,dir:'ltr',hasEOL:false,transform:[height,0,0,height,x,y]});
  const raster={data:new Uint8ClampedArray(1200*1500*4).fill(255),width:1200,height:1500,scale:3};
  const page=(n,raw)=>makePage(n,400,500,raw,raster,[]);
  const head=()=>page(1,[r('事件番号',20,20),r('言渡日',20,40),r('判　決',185,60,30),r('主　文',185,80,30),r('１　請求。',30,100),r('理　由',185,120,30),r('第１　事案',20,140)]);
  const column='複数段・表の可能性: 読み順未解決',imageWarning='画像描画を含むページ: 原本頁画像を保持、頁内構造の復元は未確認';
  const images=new Map([[2,[{x0:40,x1:350,y0:20,y1:130}]]]);
  const withImage=p=>({...p,image:{width:1,height:1,dataUrl:'data:image/png;base64,AA=='},issues:[...p.issues,imageWarning]});
  const blocks=(p,runs=new Map(),bands=new Map(),opts=defaultRestoration)=>documentBlocks(p,new Map(),opts,runs,bands);
  const str=b=>b.parts.map(p=>p.text).join('');
  const rowBlock=(b,p,n)=>b.find(z=>z.parts.some(v=>v.page===p&&v.line===n&&v.origin==='extracted'));
  const prefix=(b,p,n)=>{const first=rowBlock(b,p,n)?.parts.find(v=>v.page===p&&v.line===n);return first?.origin==='geometry'&&!('item' in first)&&!first.text.trim()?first.text:'';};
  const joined=(b,p,a,c)=>rowBlock(b,p,a)===rowBlock(b,p,c);
  const run=(x,n)=>({x0:20,x1:x,advances:Array(n).fill(10)});
  function amounts(){return page(2,[r('ア　事案',40,20),r('ａ　費用を支出した。',60,40),r('航空券',80,60,30),r('７００円',240,60,40),r('社宅代',80,80,30),r('８００円',240,80,40),r('家電代',80,100,30),r('９００円',240,100,40),r('ｂ　'+long,60,120,300),r('続きを終える。',70,140,70)]);}
  test('R040 A: independently proved same-level numbered row and aligned amount rows keep their full leading placement without joining',()=>{
   const p=amounts();assert.ok(p.issues.includes(column));const runs=new Map([[2,new Map([[3,run(80,6)],[4,run(80,6)]])]]),b=blocks([head(),p],runs);
   assert.equal(prefix(b,2,2),W.repeat(4));for(const n of [3,4,5])assert.equal(prefix(b,2,n),W.repeat(6));
   assert.equal(joined(b,2,2,3),false);assert.equal(joined(b,2,3,4),false);assert.equal(joined(b,2,4,5),false);assert.ok(p.issues.includes(column));
  });
  test('R040 A: aligned amount rows without independent source proof are not given a deep inferred indent',()=>{
   const b=blocks([head(),amounts()]);for(const n of [3,4,5])assert.equal(prefix(b,2,n),'');
  });
  test('R040 A: a short complete paragraph before a same-left proved paragraph receives the shared document-origin placement',()=>{
   const p=page(2,[r('⑴　項目',60,20),r('独立した本文。',80,40,70),r(long,80,60,280),r('続きである。',70,80,70),r('⑵　次項',60,100)]);
   const b=blocks([head(),p]);assert.equal(prefix(b,2,2),W.repeat(6));assert.equal(joined(b,2,2,3),false);assert.equal(joined(b,2,3,4),true);
  });
  test('R040 A: short paragraph after numbered heading shares the start position of a proved sibling subsection',()=>{
   const p=page(2,[r('ア　先行項',60,20),r('前提事実は同じ',80,40,80),r('イ　次項',60,60),r(long,80,80,280),r('続きである。',70,100,70),r('費用',90,120,20),r('１００円',250,120,40),r('代金',90,140,20),r('２００円',250,140,40)]);
   const b=blocks([head(),p]);assert.equal(prefix(b,2,2),W.repeat(6));assert.equal(joined(b,2,2,3),false);
  });
  function mixed(){return withImage(page(2,[r('図１',70,50,20,8),r('ア　'+long,60,155,300),r('続きを終える。',70,175,70),r(long,80,195,280),r('さらに続き。',70,215,70),r('独立した短い段落。',80,235,100),r('イ　'+long,60,255,300),r('後続の本文。',70,275,70),r('ウ　'+long,60,295,300),r('頁末の続き',70,315,50)]));}
  test('R040 B: independent body below a proved image band uses normal paragraph restoration; caption, numbered sibling and short paragraph remain separate',()=>{
   const p=mixed(),b=blocks([head(),p],new Map(),images);
   assert.equal(prefix(b,2,2),W.repeat(4));assert.equal(joined(b,2,2,3),true);assert.equal(prefix(b,2,3),'');assert.equal(prefix(b,2,4),W.repeat(6));assert.equal(joined(b,2,4,5),true);assert.equal(prefix(b,2,6),W.repeat(6));assert.equal(joined(b,2,5,6),false);assert.equal(joined(b,2,1,2),false);assert.equal(joined(b,2,7,8),true);assert.equal(joined(b,2,9,10),true);assert.ok(p.issues.includes(imageWarning));
  });
  test('R040 B: no region expansion with missing image bounds, an overlapping image, unresolved columns or physical tables',()=>{
   for(const [p,bands] of [[mixed(),new Map()],[mixed(),new Map([[2,[{x0:40,x1:350,y0:140,y1:320}]]])],[{...mixed(),issues:[imageWarning,column]},images],[{...mixed(),physicalTables:[{}]},images]]){
    const b=blocks([head(),p],new Map(),bands);assert.equal(joined(b,2,2,3),false);
   }
  });
  test('R040 B: restoration settings remain independent in the mixed text region',()=>{
   const outputs=[];for(const leading of [false,true])for(const internal of [false,true])for(const paragraph of [false,true]){
    const p=mixed(),b=blocks([head(),p],new Map(),images,{leading,internal,paragraph});
    assert.equal(joined(b,2,2,3),paragraph);assert.equal(prefix(b,2,2),leading?W.repeat(4):'');assert.equal(joined(b,2,1,2),false);outputs.push(JSON.stringify(p.issues));
   }assert.equal(new Set(outputs).size,1);
  });
  const ops={save:10,restore:11,transform:12,constructPath:91,stroke:20,fill:22,paintFormXObjectBegin:74,paintFormXObjectEnd:75,beginGroup:76,endGroup:77,beginAnnotation:80,endAnnotation:81,paintImageXObject:85,paintInlineImageXObject:86,paintImageXObjectRepeat:88};
  test('R040 B: image paint bounds are based on the current transform and restored graphics state',()=>{
   const list={fnArray:[10,12,85,11,10,12,86,11],argsArray:[[],[40,0,0,20,30,80],['img',1,1],[],[],[10,0,0,15,5,6],[{}],[]]};
   assert.deepEqual(extractPaths(list,ops,(x,y)=>[x,500-y]).imageBands,[{x0:30,x1:70,y0:400,y1:420},{x0:5,x1:15,y0:479,y1:494}]);
  });
  test('R040 B: unsupported repeat or image inside unsupported graphics scope cannot establish complete image bounds',()=>{
   const a=extractPaths({fnArray:[88],argsArray:[[]]},ops,(x,y)=>[x,y]);assert.equal(a.imageBands,null);
   const b=extractPaths({fnArray:[76,85,77],argsArray:[[],[],[]]},ops,(x,y)=>[x,y]);assert.equal(b.imageBands,null);
  });
  test('R040 B: the same proved image-free region also proves repeated alphanumeric patent-label hanging lines, including trailing digits',()=>{
   const p=withImage(page(2,[r('図１',70,50,20,8),r('⑶　発明の認定',40,155,100),r('ア　'+long,50,175,310),r('本文を終える。',60,195,70),r('２ａ　'+long,60,215,300),r('操作部と；',70,235,50),r('２ｂ’ '+long,60,255,300),r('通信部と；',70,275,50),r('２ｄ１　'+long,60,295,300),r('表示データの続き',70,315,90)]));
   const b=blocks([head(),p],new Map(),images);
   for(const [start,end] of [[5,6],[7,8],[9,10]]){assert.equal(prefix(b,2,start),W.repeat(4));assert.equal(joined(b,2,start,end),true);assert.equal(prefix(b,2,end),'');}
   assert.equal(joined(b,2,6,7),false);assert.equal(joined(b,2,8,9),false);assert.equal(joined(b,2,1,2),false);
  });
  test('R040 A: a completed full row with a same-left successor is not independent peer evidence of a new deep indentation',()=>{
   const p=page(2,[r('ア　項目',40,20,60),r(long,80,40,280),r('続きを終える。',70,60,70),r('別の文章であり、同一行頭で続く文。',80,80,280),r('同じ左端で折り返す長い記述が続く',80,100,280),r('続き。',80,120,30)]);
   const b=blocks([head(),p]);assert.equal(prefix(b,2,5),'');
  });
  test('R040 A: an aligned value row with a different independently measured space amount cannot inherit a peer original run',()=>{
   const p=amounts();const line=p.lines[4];const part=line.parts.find(q=>q.origin==='extracted'&&q.text.trim());p.raw[part.item].fontName='different-width';
   const runs=new Map([[2,new Map([[3,run(80,6)],[4,run(80,6)]])]]),b=documentBlocks([head(),p],new Map([['different-width',800]]),defaultRestoration,runs);
   assert.equal(prefix(b,2,3),W.repeat(6));assert.equal(prefix(b,2,4),W.repeat(6));assert.equal(prefix(b,2,5),'');assert.equal(joined(b,2,4,5),false);
  });
});

describe('Primed labels and deep hanging columns', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const { documentBlocks,defaultRestoration,makePage } = _m2;
  const W='\u3000',long='長い本文を記載して印刷された折返し位置を確認する文章です';
  const r=(text,x,y,width=Array.from(text).length*10,height=10)=>({text,x,y,width,height,dir:'ltr',hasEOL:false,transform:[height,0,0,height,x,y]});
  const raster={data:new Uint8ClampedArray(1200*1500*4).fill(255),width:1200,height:1500,scale:3};
  const page=(n,raw)=>makePage(n,400,500,raw,raster,[]);
  const head=()=>page(1,[r('事件番号',20,20),r('言渡日',20,40),r('判　決',185,60,30),r('主　文',185,80,30),r('１　請求。',30,100),r('理　由',185,120,30),r('第１　事案',20,140)]);
  const blocks=(p,opts=defaultRestoration,runs=new Map())=>documentBlocks(p,new Map(),opts,runs);
  const rowBlock=(b,p,n)=>b.find(z=>z.parts.some(v=>v.page===p&&v.line===n&&v.origin==='extracted'));
  const prefix=(b,p,n)=>{const first=rowBlock(b,p,n)?.parts.find(v=>v.page===p&&v.line===n);return first?.origin==='geometry'&&!('item' in first)&&!first.text.trim()?first.text:'';};
  const joined=(b,p,a,c,q=p)=>rowBlock(b,p,a)===rowBlock(b,q,c);
  const starts=(b,p,n)=>rowBlock(b,p,n)?.parts[0].line===n&&rowBlock(b,p,n)?.parts[0].page===p;
  function shallow(){return page(2,[r('第２　要件',20,20),r('これを備え、',70,40),r('Ｇ’'+long,50,60,300),r('本文の続き。',60,80,80),r('次の装置において、',70,100),r('Ｈ’'+long,50,120,300),r('後続本文。',60,140,80),r('イ　別の項目',40,160)]);}
  function deep(gap=40){return page(2,[r('ア　要件',40,20),r('構成は次のとおりである。',70,40,130),r('甲３ａ',70,60,30),r(long,70+gap,60,350-70-gap),r('続きの本文、',70+gap,80,80),r('甲３ｂ',70,100,30),r(long,70+gap,100,350-70-gap),r('次の続き。',70+gap,120,90),r('イ　次項',40,140)]);}
  test('R041 repeated primed labels form independent paragraphs and retain their hanging wraps',()=>{
   const b=blocks([head(),shallow()]);for(const [a,c] of [[3,4],[6,7]]){assert.ok(starts(b,2,a));assert.equal(prefix(b,2,a),W.repeat(3));assert.ok(joined(b,2,a,c));assert.equal(prefix(b,2,c),'');}
   assert.equal(joined(b,2,2,3),false);assert.equal(joined(b,2,5,6),false);
  });
  test('R041 repeated circled alphanumeric requirements retain the full start and their wraps',()=>{
   const p=page(2,[r('第２　要件',20,20),r('２ⓑ　'+long,50,40,300),r('続き、',60,60,60),r('２ⓓ１　'+long,50,80,300),r('次の続き。',60,100,80),r('２ⓓ２　'+long,50,120,300),r('さらに続き。',60,140,90)]),b=blocks([head(),p]);
   for(const [a,c] of [[2,3],[4,5],[6,7]]){assert.ok(starts(b,2,a));assert.equal(prefix(b,2,a),W.repeat(3));assert.ok(joined(b,2,a,c));assert.equal(prefix(b,2,c),'');}
  });
  test('R041 independently measured deep hanging column keeps compound labels, introduction and wraps',()=>{
   const p=deep(),b=blocks([head(),p]);assert.ok(starts(b,2,2));assert.equal(prefix(b,2,2),W.repeat(5));for(const [a,c] of [[3,4],[5,6]]){assert.ok(starts(b,2,a));assert.equal(prefix(b,2,a),W.repeat(5));assert.ok(joined(b,2,a,c));assert.equal(prefix(b,2,c),'');}
  });
  test('R041 an isolated primed label is not by itself proof of an independent numbered layout',()=>{
   const p=page(2,[r('第２　要件',50,20),r('独立した文章、',70,40,80),r('Ｇ’'+long,50,60,300),r('続き。',60,80,80),r('イ　次項',50,100)]),b=blocks([head(),p]);assert.equal(joined(b,2,2,3),true);assert.equal(joined(b,2,3,4),false);
  });
  test('R041 deep hanging is not inferred without physical label-to-text separation matching the continuation column',()=>{
   const p=page(2,[r('ア　要件',40,20),r('甲３ａ　'+long,70,40,280),r('続きの本文、',110,60,80),r('甲３ｂ　'+long,70,80,280),r('次の続き。',110,100,90)]),b=blocks([head(),p]);assert.equal(joined(b,2,2,3),false);assert.equal(joined(b,2,4,5),false);
  });
  test('R041 explicit source-leading evidence prevents a new hanging continuation',()=>{
   const p=deep(),runs=new Map([[2,new Map([[4,{x0:70,x1:110,advances:[10,10,10,10]}]])]]),b=blocks([head(),p],defaultRestoration,runs);assert.equal(joined(b,2,3,4),false);
  });
  test('R041 deep label proof must not cross unknown columns or image pages',()=>{
   for(const issue of ['複数段・表の可能性: 読み順未解決','画像描画を含むページ: 原本頁画像を保持、頁内構造の復元は未確認']){const p=deep();p.issues.push(issue);const b=blocks([head(),p]);assert.equal(joined(b,2,3,4),false);assert.equal(joined(b,2,5,6),false);}
  });
  test('R041 independently proved deep label across physical page boundary retains only the continuation',()=>{
   const a=page(2,[r('ア　要件',40,20),r('甲３ａ',70,400,30),r(long,110,400,240)]),b=page(3,[r('続きの本文、',110,30,80),r('甲３ｂ',70,50,30),r(long,110,50,240),r('次の続き。',110,70,90),r('イ　次項',40,90)]),bs=blocks([head(),a,b]);assert.ok(starts(bs,2,2));assert.ok(joined(bs,2,2,1,3));assert.equal(prefix(bs,3,1),'');assert.equal(joined(bs,3,1,2),false);assert.ok(joined(bs,3,2,3));
  });
  test('R041 paragraph and leading settings remain independent for proved deep label layout',()=>{
   for(const leading of [false,true])for(const internal of [false,true])for(const paragraph of [false,true]){const b=blocks([head(),deep()],{leading,internal,paragraph});assert.equal(joined(b,2,3,4),paragraph);assert.equal(prefix(b,2,3),leading?W.repeat(5):'');}
  });
  function unseparated(){return page(2,[r('ア　要件',40,20),r('甲３ａ’８２'+long,70,40,280),r('続きの本文、',110,60,80),r('甲３ｂ’'+long,70,80,280),r('次の続き。',110,100,90)]);}
  test('R041 unseparated primed reference with independently proved text columns uses the same deep hanging rule',()=>{
   const p=unseparated(),columns=new Map([[2,new Map([[2,110],[4,110]])]]),b=documentBlocks([head(),p],new Map(),defaultRestoration,new Map(),new Map(),columns);
   for(const [a,c] of [[2,3],[4,5]]){assert.ok(starts(b,2,a));assert.equal(prefix(b,2,a),W.repeat(5));assert.ok(joined(b,2,a,c));assert.equal(prefix(b,2,c),'');}
   assert.ok(rowBlock(b,2,2).parts.map(p=>p.text).join('').includes('甲３ａ’８２'));
  });
  test('R041 missing or conflicting glyph columns cannot authorize a deep unseparated continuation',()=>{
   for(const cols of [new Map(),new Map([[2,110],[4,120]])]){const b=documentBlocks([head(),unseparated()],new Map(),defaultRestoration,new Map(),new Map(),new Map([[2,cols]]));assert.equal(joined(b,2,2,3),false);assert.equal(joined(b,2,4,5),false);}
  });
  test('R041 source column requires matched complete original glyph sequence including digits immediately after prime',async()=>{
   const {sourceLayoutEvidence}=await import('../../../extension/js/pdf/source-glyphs.js');
   const text='甲３ａ’８２本文';const p=page(2,[r(text,70,40)]);
   const ops=Object.fromEntries(['beginText','setFont','setTextMatrix','showText','endText'].map((n,i)=>[n,i+1]));
   const make=(s)=>({fnArray:[1,2,3,4,5],argsArray:[[],['f',10],[[1,0,0,1,70,40]],[Array.from(s,unicode=>({unicode,width:1000,isSpace:false,isRotated:false,accent:null}))],[]]});
   const font=()=>({fontMatrix:[.001,0,0,.001,0,0],vertical:false,isType3Font:false,isInvalidPDFjsFont:false});
   const layout=s=>sourceLayoutEvidence(p,make(s),ops,(x,y)=>[x,y],font);
   assert.equal(layout(text).labelColumns.get(1),110);assert.equal(layout('甲３ａ’８２本誤').labelColumns.size,0);
  });
  test('R041 digits following a terminal prime are body text even when followed by whitespace',()=>{
   const p=page(2,[r('甲３ａ’８２ インチ',70,40)]);
   return import('../../../extension/js/layout/core.js').then(({compoundLabel})=>{const label=compoundLabel(p.lines[0]);assert.equal(label.end,4);assert.equal(label.glyphColumn,true);});
  });
  test('R041 source-proved unseparated labels preserve all independent restoration switches',()=>{
   for(const leading of [false,true])for(const internal of [false,true])for(const paragraph of [false,true]){
    const p=unseparated(),columns=new Map([[2,new Map([[2,110],[4,110]])]]),b=documentBlocks([head(),p],new Map(),{leading,internal,paragraph},new Map(),new Map(),columns);
    assert.equal(joined(b,2,2,3),paragraph);assert.equal(prefix(b,2,2),leading?W.repeat(5):'');assert.ok(rowBlock(b,2,2).parts.map(p=>p.text).join('').includes('甲３ａ’８２'));
   }
  });
});
