import { describe } from 'node:test';
import * as _m0 from 'node:test';
import * as _m1 from 'node:assert/strict';
import * as _m2 from '../../../extension/js/layout/core.js';

describe('Terminal numeric continuations and balanced quotations', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const { documentBlocks,makePage,defaultRestoration } = _m2;
  const raster={data:new Uint8ClampedArray(1200*1500*4).fill(255),width:1200,height:1500,scale:3};
  const r=(text,x,y,width=Array.from(text).length*10)=>({text,x,y,width,height:10,dir:'ltr',hasEOL:false,transform:[10,0,0,10,x,y]});
  const page=(n,raw)=>makePage(n,400,500,raw,raster,[]);
  const head=()=>page(1,[r('事件番号',20,20),r('言渡日',20,40),r('判　決',185,60,30),r('主　文',185,80,30),r('１　請求。',30,100),r('理　由',185,120,30),r('第１　事案',20,140)]);
  const long='長い文章を記載してその印刷折返しを検証するための本文';
  const run={x0:20,x1:40,advances:[10,10]};
  function terminal({missing=false,conflict=false,leading=false,numbered=false}={}){
   const p=page(2,[r('前の説明。',20,280),r('(8) '+long,40,300,320),r('を終える。',50,320),r('(9) '+long,40,340,320),r('説明を終える。',conflict?60:50,360),r('独立した記載。',60,380),r('(10) '+long,40,400,320),r(numbered?'(11) 次項。':'を終える。',50,420)]);
   const entries=missing?[[2,run]]:[[2,run],[4,run]];if(leading)entries.push([8,{x0:40,x1:50,advances:[10]}]);
   return {p,runs:new Map([[2,new Map(entries)]])};
  }
  function quotation({unbalanced=false,wrongHierarchy=false,noNote=false}={}){
   const p=page(2,[r('前の説明。',20,20),r('「引用の開始',60,40),r(unbalanced?'「'+long:long,80,60,280),r('引用する記述を完結した。'+(noNote?'':'（注２）')+'」',80,80,270),r('３ '+long,20,100,340),r('その判断について',40,120,80),r(wrongHierarchy?'別の本文。':'(1) '+long,40,140,320),r('続き。',50,160)]);
   return {p,runs:new Map([[2,new Map([[2,{x0:20,x1:60,advances:[10,10,10,10]}]])]])};
  }
  const blocks=({p,runs},opts=defaultRestoration)=>documentBlocks([head(),p],new Map(),opts,runs);
  const owner=(b,n)=>b.find(z=>z.parts.some(v=>v.page===2&&v.line===n&&v.origin==='extracted'));
  const joined=(b,a,c)=>{assert(owner(b,a));assert(owner(b,c));return owner(b,a)===owner(b,c);};
  const noPrefix=(b,n)=>assert.notEqual(owner(b,n).parts.find(v=>v.page===2&&v.line===n)?.origin,'geometry');
  test('R046 terminal numeric continuation has two direct sibling proofs',()=>{const b=blocks(terminal());assert.equal(joined(b,7,8),true);noPrefix(b,8);assert.equal(joined(b,6,7),false);});
  test('R046 terminal proof rejects missing or conflicting siblings and explicit new paragraph',()=>{for(const control of [{missing:true},{conflict:true},{leading:true},{numbered:true}])assert.equal(joined(blocks(terminal(control)),7,8),false,JSON.stringify(control));});
  test('R046 balanced quotation with a note followed by full heading and deeper subitem',()=>{const b=blocks(quotation());assert.equal(joined(b,4,5),false);assert.equal(joined(b,5,6),true);assert.equal(joined(b,6,7),false);});
  test('R046 quotation proof rejects unmatched quote or missing hierarchy',()=>{for(const control of [{unbalanced:true},{wrongHierarchy:true}])assert.equal(joined(blocks(quotation(control)),4,5),true,JSON.stringify(control));});
  test('R046 independent restoration switches preserve literal characters and disable joining when off',()=>{for(let mask=0;mask<8;mask++){const opts={leading:!!(mask&1),internal:!!(mask&2),paragraph:!!(mask&4)},b=blocks(terminal(),opts),q=blocks(quotation(),opts);assert.equal(joined(b,7,8),opts.paragraph);assert.equal(joined(q,4,5),false);const visible=(xs)=>xs.flatMap(z=>z.parts).filter(v=>v.page===2&&v.origin==='extracted').map(v=>v.text).join('');assert.equal(visible(b),terminal().p.lines.flatMap(l=>l.parts).filter(v=>v.origin==='extracted').map(v=>v.text).join(''));assert.equal(visible(q),quotation().p.lines.flatMap(l=>l.parts).filter(v=>v.origin==='extracted').map(v=>v.text).join(''));}});
  test('R046 a directly placed nested quote is not a closed outer quotation',()=>{
   const {runs}=quotation();
   runs.get(2).set(3,{x0:20,x1:80,advances:[10,10,10,10,10,10]});
   // Construct the actual printed rows, rather than changing the tested output.
   const raw=[r('前の説明。',20,20),r('「外側の引用文。',60,40),r('「'+long,80,60,280),r('引用する記述を完結した。（注２）」',80,80,270),r('３ '+long,20,100,340),r('その判断について',40,120,80),r('(1) '+long,40,140,320),r('続き。',50,160)];
   assert.equal(joined(blocks({p:page(2,raw),runs}),4,5),true);
  });
});

describe('Completed row and sentence boundary guards', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const { documentBlocks } = _m2;
  const row=(text,x0,y,x1,underline=false)=>({x0,x1,y,height:10,kind:'body',bands:[],parts:[{text,underline,origin:'extracted',item:0,start:0,end:text.length,page:0,line:0}]});
  function page(number,rows){return {number,width:400,height:500,raw:[],paths:[],issues:[],lines:rows.map((r,i)=>({...r,parts:r.parts.map(p=>({...p,page:number,line:i+1,item:i}))}))};}
  const complete='事実関係を検討しその判断の理由を記載した。';
  const incomplete='事実関係を検討しその判断の理由を記載し';
  const next='その後の事情を検討する。';
  const full=(t,x=40,y=40,underline=false)=>row(t,x,y,350,underline);
  const ending=(t=next,x=40,y=60)=>row(t,x,y,x+90);
  function check(pages,expectedJoin,a,b){
   for(let mask=0;mask<8;mask++){
    const p=structuredClone(pages),settings={leading:!!(mask&1),internal:!!(mask&2),paragraph:!!(mask&4)};
    const blocks=documentBlocks(p,new Map(),settings);
    const has=(block,[page,line])=>block.parts.some(v=>v.page===page&&v.line===line&&v.origin==='extracted');
    const before=blocks.findIndex(v=>has(v,a)),after=blocks.findIndex(v=>has(v,b));
    assert.ok(before>=0&&after>=0);
    assert.equal(before===after,settings.paragraph&&expectedJoin,`mask ${mask}`);
    const original=pages.flatMap(p=>p.lines.flatMap(l=>l.parts));
    assert.deepEqual(blocks.flatMap(b=>b.parts.filter(v=>v.origin==='extracted')),original);
    assert.deepEqual(p,pages,'physical evidence or warnings changed');
    if(!expectedJoin)assert.ok(!blocks[after].parts.some(p=>p.origin==='geometry'&&p.page===b[0]&&p.line===b[1]),'no newly invented leading space');
   }
  }
  test('R049 unproved completed full row at the ordinary margin stays separate',()=>check([page(1,[full(complete,40,40,true),ending()])],false,[1,1],[1,2]));
  test('R049 unproved completed full row at an inset ordinary column stays separate',()=>check([page(1,[full(incomplete,20,20),full(complete,60,40),ending(next,60,60)])],false,[1,2],[1,3]));
  test('R049 completed same-column predecessor at an adjacent page boundary stays separate',()=>check([page(1,[full(complete,40,430)]),page(2,[ending(next,40,40)])],false,[1,1],[2,1]));
  test('R049 proved unfinished full row keeps the printed continuation',()=>check([page(1,[full(incomplete),ending()])],true,[1,1],[1,2]));
  test('R049 proved unfinished full row keeps cross-page continuation',()=>check([page(1,[full(incomplete,40,430)]),page(2,[ending(next,40,40)])],true,[1,1],[2,1]));
  test('R049 decimal point in a printed number is not a sentence end',()=>check([page(1,[full(incomplete+'１４．'),ending('６パーセントである。')])],true,[1,1],[1,2]));
  test('R049 previously independent short completed row remains separate',()=>check([page(1,[row('短い文。',40,20,90),full(next,40,40)])],false,[1,1],[1,2]));
  test('R049 unresolved ruled structure is not positive evidence for a completed same-column join',()=>{
   const p=page(1,[full(complete,40,40,true),ending()]);p.issues.push('罫線付きの表・格子構造: 行列関係未解決');
   check([p],false,[1,1],[1,2]);
  });
  test('R049 sentence punctuation inside a closed quotation does not prove an outer sentence boundary',()=>check([page(1,[full('資料に「'+complete+'」'),ending('と記載されている。')])],true,[1,1],[1,2]));
  test('R049 punctuation inside a closed parenthetic phrase does not prove an outer sentence boundary',()=>check([page(1,[full('当該資料（'+complete+'）'),ending('及び関連する資料を検討する。')])],true,[1,1],[1,2]));
});

describe('Physical page boundaries', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const { documentBlocks } = _m2;
  const unfinished='前の行は原本の右端まで本文を記載している';
  const finished=unfinished+'。';
  const next='後の記載は本文の続きを記載する。';
  const row=(text,x0,y,x1,height=10,kind='body')=>({x0,x1,y,height,kind,bands:[],parts:[{text,underline:false,origin:'extracted',item:0,start:0,end:text.length,page:0,line:0}]});
  const page=(number,rows,extra={})=>({number,width:400,height:500,raw:[],paths:[],issues:[],lines:rows.map((r,i)=>({...r,parts:r.parts.map(p=>({...p,page:number,line:i+1,item:i}))})),...extra});
  const heading=(text='理由')=>row(text,190,20,210,10,'heading');
  const start=(text=unfinished,y=430,x1=350)=>row(text,40,y,x1);
  const end=(text=next,y=40,x0=40,height=10)=>row(text,x0,y,240,height);
  const footer=()=>row('- 1 -',185,480,215,10,'footer');
  const first=(text=unfinished,y=430,x1=350,tail=[])=>page(1,[heading(),start(text,y,x1),...tail]);
  const second=(n=2,rows=[end()],extra={})=>page(n,rows,extra);
  const endpoint=(p,l)=>[p.number,p.lines.indexOf(l)+1];
  const lastBody=p=>p.lines.filter(l=>l.kind==='body'&&l.parts.some(p=>p.text.trim())).at(-1);
  const firstBody=p=>p.lines.find(l=>l.kind==='body'&&l.parts.some(p=>p.text.trim()));
  function check(pages,join){
    const a=endpoint(pages[0],lastBody(pages[0])),b=endpoint(pages.at(-1),firstBody(pages.at(-1)));
    for(let mask=0;mask<8;mask++){
      const opts={leading:!!(mask&1),internal:!!(mask&2),paragraph:!!(mask&4)};
      const copy=structuredClone(pages),blocks=documentBlocks(copy,new Map(),opts);
      const locate=([p,l])=>blocks.findIndex(block=>block.parts.some(part=>part.page===p&&part.line===l&&part.origin==='extracted'&&part.text.trim()));
      assert.ok(locate(a)>=0&&locate(b)>=0,'both actual source rows retained');
      assert.equal(locate(a)===locate(b),opts.paragraph&&join,`actual page-boundary ${a} -> ${b}; settings ${mask}`);
      const expected=pages.flatMap(p=>p.lines.filter(l=>l.kind!=='footer'&&l.parts.some(p=>p.text.trim())).flatMap(l=>l.parts));
      assert.deepEqual(blocks.flatMap(b=>b.parts.filter(p=>p.origin==='extracted')),expected,'source order and parts');
      assert.deepEqual(copy,pages,'physical input and warnings');
    }
  }
  const cases=[
   ['ordinary unfinished adjacent',()=>[first(),second()],true],
   ['ordinary with proven footer',()=>[first(unfinished,430,350,[footer()]),second()],true],
   ['completed compatible adjacent',()=>[first(finished),second()],false],
   ['completed across blank',()=>[first(finished),page(2,[],{blank:true}),second(3)],false],
   ['unfinished across blank',()=>[first(),page(2,[],{blank:true}),second(3)],false],
   ['incompatible dimensions',()=>[first(finished),second(2,[end()],{width:420})],false],
   ['predecessor outside lower edge',()=>[first(unfinished,250),second()],false],
   ['successor outside upper edge',()=>[first(),second(2,[end(next,160)])],false],
   ['incompatible font height',()=>[first(),second(2,[end(next,40,40,12)])],false],
   ['nonconsecutive',()=>[first(),second(3)],false],
   ['image interruption',()=>[first(),page(2,[],{image:{width:10,height:10,dataUrl:'data:image/png;base64,AA=='}}),second(3)],false],
   ['table successor',()=>[first(),second(2,[end()],{physicalTables:[{}]})],false],
   ['unresolved-column successor',()=>[first(),second(2,[end()],{issues:['複数段・表の可能性: 読み順未解決']})],false],
   ['explicit successor whitespace',()=>[first(),second(2,[end('　'+next)])],false],
   ['numbered successor',()=>[first(),second(2,[end('第２　判断')])],false],
   ['different left margin without hanging proof',()=>[first(),second(2,[end(next,40,90)])],false],
   ['intervening heading',()=>[first(),second(2,[heading(),end()])],false],
   ['intervening empty physical row',()=>[first(),second(2,[row(' ',40,20,50),end()])],false],
   ['short unfinished predecessor',()=>[page(1,[heading(),row('前の独立行は右端を示す',40,400,350),start('短い行',430,80)]),second()],false],
   ['disposition has no cross-page proof',()=>[page(1,[heading('主文'),start('１　'+unfinished)]),second()],false],
  ];
  for(const [name,make,join] of cases)test('R050 actual page-boundary: '+name,()=>check(make(),join));

  test('R050 unresolved alphanumeric page boundary retains the diagnostic without a redundant synthetic newline',()=>{
    const pages=[first('原文の記載に続くA'),second(3,[end('Bの記載')])];
    const blocks=documentBlocks(pages,new Map());
    const firstBlock=blocks.findIndex(b=>b.parts.some(p=>p.page===1&&p.text.endsWith('A'))),secondBlock=blocks.findIndex(b=>b.parts.some(p=>p.page===3&&p.text.startsWith('B')));
    assert.ok(firstBlock>=0&&secondBlock>=0);
    assert.notEqual(firstBlock,secondBlock);
    assert.ok(pages[1].issues.includes('行1: 英数文字の行境界未解決'));
    assert.ok(!blocks.flatMap(b=>b.parts).some(p=>p.origin==='line-break'));
  });
});

describe('Structural page returns', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const { documentBlocks } = _m2;
  const text='原本の本文を右端まで記載して次の行へ続く';
  const row=(t,x,y,x1=350,kind='body')=>({kind,x0:x,x1,y,height:10,bands:[],parts:[{text:t,underline:false,origin:'extracted',item:0,start:0,end:t.length,page:0,line:0}]});
  const page=(number,rows,extra={})=>({number,width:400,height:500,raw:[],paths:[],issues:[],lines:rows.map((r,i)=>({...r,parts:r.parts.map(p=>({...p,page:number,line:i+1,item:i}))})),...extra});
  const heading=()=>row('理由',190,20,210,'heading');
  const checked=(pages,expected)=>{
   const a=pages[0],b=pages.at(-1),left=a.lines.at(-1).parts[0],right=b.lines[0].parts[0];
   for(let mask=0;mask<8;mask++){
    const opts={leading:!!(mask&1),internal:!!(mask&2),paragraph:!!(mask&4)},copy=structuredClone(pages),blocks=documentBlocks(copy,new Map(),opts);
    const at=part=>blocks.findIndex(b=>b.parts.some(p=>p.page===part.page&&p.line===part.line&&p.origin==='extracted'&&p.text.trim()));
    assert.ok(at(left)>=0&&at(right)>=0,'exact source endpoints retained');assert.equal(at(left)===at(right),expected&&opts.paragraph,`mask ${mask}: exact directed page edge`);
    assert.deepEqual(blocks.flatMap(b=>b.parts.filter(p=>p.origin==='extracted')),pages.flatMap(p=>p.lines.flatMap(l=>l.parts)),'source parts/order');
    assert.deepEqual(copy,pages,'physical evidence and warnings');
   }
  };
  function numbered({shift=10,witness=true,other='(1)',label='(2)',witnessLeft=40,witnessStart=40+shift,ending='',next='本文の続きである。',extra={},n=2,interrupt}={}){
   const rows=[heading(),row('先行の完結した記載。',40,360,130)];
   if(witness)rows.push(row(other+'　'+text,witnessStart,380),row('印刷上の続きである。',witnessLeft,400,130));
   rows.push(row(label+'　'+text+ending,40+shift,425));
   return [page(1,rows),...(interrupt?[interrupt]:[]),page(n,[row(next,40,40,130)],extra)];
  }
  function afterHeading({family='ア',current='イ',shift=10,headingLeft=40,witness=true,otherLeft=headingLeft}={}){
   const rows=[heading()];
   if(witness)rows.push(row(family+'　見出し',otherLeft,350,130),row(text,40+shift,370),row('続きである。',40,390,130));
   rows.push(row(current+'　見出し',headingLeft,410,130),row(text,40+shift,430));
   return [page(1,rows),page(2,[row('後続の記載である。',40,40,130)])];
  }
  const cases=[
   ['numbered shallow return',()=>numbered(),true],
   ['deep same-family physical sibling',()=>numbered({shift:40}),true],
   ['ordinary return after sibling numbered heading',()=>afterHeading(),true],
   ['no sibling witness',()=>numbered({witness:false}),false],
   ['deep unrelated family',()=>numbered({shift:40,other:'ア'}),false],
   ['different continuation column',()=>numbered({shift:40,witnessLeft:60}),false],
   ['different label column',()=>numbered({shift:40,witnessStart:70}),false],
   ['same token is not distinct sibling',()=>numbered({shift:40,other:'(2)'}),false],
   ['completed row',()=>numbered({shift:40,ending:'。'}),false],
   ['explicit leading space',()=>numbered({shift:40,next:'　独立する記載。'}),false],
   ['numbered new row',()=>numbered({shift:40,next:'(3)　独立する記載。'}),false],
   ['image next page',()=>numbered({shift:40,extra:{image:{width:10,height:10,dataUrl:'data:image/png;base64,AA=='}}}),false],
   ['blank interruption',()=>numbered({shift:40,n:3,interrupt:page(2,[],{blank:true})}),false],
   ['different page dimensions',()=>numbered({shift:40,extra:{width:420}}),false],
   ['unresolved column page',()=>numbered({shift:40,extra:{issues:['複数段・表の可能性: 読み順未解決']}}),false],
   ['table page',()=>numbered({shift:40,extra:{physicalTables:[{}]}}),false],
   ['heading layout missing witness',()=>afterHeading({witness:false}),false],
   ['heading layout wrong family',()=>afterHeading({family:'(1)'}),false],
   ['heading layout different heading column',()=>afterHeading({otherLeft:60}),false],
   ['ordinary return over 3em remains unproved',()=>afterHeading({shift:40}),false]
  ];
  for(const [name,make,expected] of cases)test('R050 trial2 structural page return: '+name,()=>checked(make(),expected));
});

describe('Two-page ordinals and TOC leader boundaries', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const { documentBlocks } = _m2;
  const line=(text,x0,x1,y,height=12,kind='body',item=0)=>({x0,x1,y,height,kind,bands:[],parts:[{origin:'extracted',text,page:0,line:0,item,start:0,end:text.length,underline:false}]});
  function page(n,rows,raw=[]){return {number:n,width:595,height:842,raw,paths:[],issues:[],lines:rows.map((l,i)=>({...l,parts:l.parts.map(p=>({...p,page:n,line:i+1}))}))};}
  function short(n){
   const p=page(n,[line('本文である。',85,539,116,12,'body',1),line('続く本文である。',85,539,741,12,'body',2),line(String(n),309,315,788,10.56,'body',0)],
   [{text:String(n),x:309,y:788,width:6,height:10.56,fontName:'small'},{text:'本文である。',x:85,y:116,width:454,height:12,fontName:'body'},{text:'続く本文である。',x:85,y:741,width:454,height:12,fontName:'body'},{text:'5',x:60,y:116,width:5,height:7,fontName:'small'},{text:'10',x:60,y:741,width:9,height:7,fontName:'small'}]);p.marginLineNumbers=[3,4];return p;
  }
  const kinds=ps=>{documentBlocks(ps,new Map());return ps.map(p=>p.lines.at(-1).kind);};
  test('complete two-page print ordinals require independent typographic and raw-order evidence',()=>{const ps=[short(1),short(2)],before=JSON.stringify(ps.map(p=>[p.raw,p.lines.at(-1).parts]));assert.deepEqual(kinds(ps),['footer','footer']);assert.equal(JSON.stringify(ps.map(p=>[p.raw,p.lines.at(-1).parts])),before);});
  test('two-page numbers remain content if additional proof is missing',()=>{const controls=[ps=>{ps[1].lines.at(-1).parts[0].text='3';ps[1].raw[0].text='3';},ps=>{ps[0].raw[0].fontName='body';},ps=>{ps[0].marginLineNumbers=[];},ps=>{ps[0].lines.at(-1).x0=320;ps[0].lines.at(-1).x1=326;ps[1].lines.at(-1).x0=320;ps[1].lines.at(-1).x1=326;},ps=>{ps[0].lines.at(-1).parts[0].item=2;},ps=>{ps[0].lines.at(-1).parts[0].underline=true;},ps=>{ps[0].referenceTables=[{xs:[300,330],ys:[770,800],rows:[],boundarySpaces:[]}];}];for(const modify of controls){const ps=[short(1),short(2)];modify(ps);assert.deepEqual(kinds(ps),['body','body']);}assert.deepEqual(kinds([short(1)]),['body']);});
  const contents=()=>page(1,[line('事実及び理由',250,350,80,12,'heading'),line('【目次】',85,133,105),line('第１　請求 ............ 13',85,538,130),line('第２　事案 ............ 14',85,538,155),line('【原告の主張】　15',85,538,180),line('【被告の主張】 ........ 16',85,538,205),line('第３　判断',85,150,250)]);
  const blockLines=ps=>documentBlocks(ps,new Map()).map(b=>[...new Set(b.parts.filter(p=>p.origin==='extracted').map(p=>p.line))]);
  test('explicit contents leader and bounded short leaderless entry each terminate before next entry',()=>{const p=contents();assert.ok([3,4,5,6,7].every(n=>blockLines([structuredClone(p)]).some(b=>b.length===1&&b[0]===n)));});
  test('contents evidence is not inferred from ordinary dotted prose or inconsistent right edges',()=>{for(const edit of [p=>p.lines[1].parts[0].text='普通本文',p=>p.lines[3].x1=500,p=>p.lines[5].x1=490]){const p=contents();edit(p);assert.ok(blockLines([p]).some(b=>b.length>1));}});
});

describe('Printed footer ordinals', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const { documentBlocks } = _m2;
  function page(n,label=String(n+2),extra={}){
   const raw=[{text:'本文である。',x:20,y:40,width:60,height:10,dir:'ltr',transform:[10,0,0,10,20,40],hasEOL:true},{text:label,x:195,y:380,width:10*label.length,height:10,dir:'ltr',transform:[10,0,0,10,195,380],hasEOL:true}];
   const lines=raw.map((r,i)=>({x0:r.x,x1:r.x+r.width,y:r.y,height:r.height,kind:'body',bands:[],parts:[{origin:'extracted',text:r.text,page:n,line:i+1,item:i,start:0,end:r.text.length,underline:false}]}));return {number:n,width:400,height:400,raw,lines,paths:[],issues:[],...extra};
  }
  const mark=ps=>{documentBlocks(ps,new Map());return ps.map(p=>p.lines.at(-1).kind);};
  test('constant nonzero printed offset is separated, raw and parts retained',()=>{const ps=[page(19),page(20),page(21)];const before=JSON.stringify(ps.map(p=>[p.raw,p.lines.at(-1).parts]));assert.deepEqual(mark(ps),['footer','footer','footer']);assert.equal(JSON.stringify(ps.map(p=>[p.raw,p.lines.at(-1).parts])),before);});
  test('unproved numeric content stays: wrong sequence, short run, marked or cell-owned number',()=>{for(const ps of [[page(19),page(20,'99'),page(21)],[page(19),page(20)],[page(19),page(20),page(21)]]){if(ps.length===3&&ps[1].raw[1].text!=='99')ps[1].lines[1].parts[0].underline=true;assert.ok(mark(ps).every(k=>k==='body'));}const ps=[page(19),page(20),page(21)];ps[1].referenceTables=[{xs:[180,220],ys:[370,390],rows:[[[[1]]]],boundarySpaces:[]}];assert.ok(mark(ps).every(k=>k==='body'));});
  test('inconsistent glyph height cannot establish an aligned printed ordinal run',()=>{const ps=[page(19),page(20),page(21)];ps[1].lines[1].height=12;ps[1].raw[1].height=12;assert.ok(mark(ps).every(k=>k==='body'));});
});
