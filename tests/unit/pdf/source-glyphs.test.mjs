import { describe } from 'node:test';
import * as _m0 from 'node:test';
import * as _m1 from 'node:assert/strict';
import * as _m2 from '../../../extension/js/pdf/source-glyphs.js';
import * as _m3 from '../../../extension/js/tables/table-glyphs.js';
import * as _m4 from '../../../extension/js/pdf/glyph-spaces.js';
import * as _m5 from '../../../extension/js/layout/core.js';
import * as _m6 from '../../../extension/js/pdf/paths.js';

describe('Font matrix scaling and rejections', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const { positionedGlyphs,sourceLayoutEvidence } = _m2;
  const { tableGlyphLines } = _m3;
  const { glyphSpaces,collectFontSpaceWidths } = _m4;
  const { makePage } = _m5;
  const ops=Object.fromEntries(['beginText','endText','setFont','setTextMatrix','showText','setCharSpacing','setWordSpacing','setHScale','setTextRise','transform','save','restore'].map((n,i)=>[n,i+1]));
  const list=c=>({fnArray:c.map(([n])=>ops[n]),argsArray:c.map(([,a=[]])=>a)});
  const normal={vertical:false,isType3Font:false,isInvalidPDFjsFont:false};
  const font=s=>({...normal,fontMatrix:[s,0,0,s,0,0]});
  const g=(unicode,width)=>({unicode,width,isSpace:unicode===' '});
  const row=(x,y,gs)=>[['beginText'],['setTextMatrix',[[1,0,0,1,x,y]]],['showText',[gs]],['endText']];
  const run=(commands,lookup,viewport=(x,y)=>[x,y],metrics)=>positionedGlyphs(list(commands),ops,viewport,lookup,metrics);
  const positions=gs=>gs.map(g=>[g.text,g.x0,g.x1,g.y,g.operator,g.index]);
  const standard=[['setFont',['f',16]],...row(40,90,[g('A',1000),250,g('B',500)])];
  const coords=[['A',40,56,90,3,0],['B',52,60,90,3,2]];
  for(const [name,scale,units] of [['standard',.001,1000],['256 units',1/256,256],['2048 units',1/2048,2048],['arbitrary positive scale',.002,500]])test('R088 '+name+' has identical physical coordinates and source addresses, with TJ in thousandths',()=>{
   const cmd=structuredClone(standard);cmd[3][1][0][0].width=units;cmd[3][1][0][2].width=units/2;
   assert.deepEqual(positions(run(cmd,()=>font(scale))),coords);
  });
  test('R088 typed matrix, mixed font units, char/word spacing, rise and horizontal scale',()=>{
   const c=[['setFont',['f',16]],['setHScale',[75]],['setCharSpacing',[2]],['setWordSpacing',[3]],['setTextRise',[4]],['beginText'],['setTextMatrix',[[1,0,0,1,40,90]]],['showText',[[g('A',256),250,g(' ',128),g('B',256)]]],['setFont',['g',16]],['showText',[[g('C',1024)]]],['endText']];
   const metrics=new Map(),lookup=n=>n==='f'?{...font(1/256),fontMatrix:new Float64Array(font(1/256).fontMatrix)}:font(1/2048);
   assert.deepEqual(positions(run(c,lookup,(x,y)=>[x,240-y],metrics)),[['A',40,52,146,7,0],[' ',50.5,56.5,146,7,2],['B',60.25,72.25,146,7,3],['C',73.75,79.75,146,9,0]]);
   assert.deepEqual([...metrics],[[7,{font:'f',advanceScale:1,horizontal:12,vertical:16}],[9,{font:'g',advanceScale:1,horizontal:12,vertical:16}]]);
  });
  test('R088 transform and text matrix units remain independent of font matrix',()=>{
   const c=[['transform',[2,0,0,3,5,7]],['setFont',['f',8]],['beginText'],['setTextMatrix',[[.5,0,0,2,10,20]]],['showText',[[g('甲',256),-125,g('乙',256)]]],['endText']];
   assert.deepEqual(positions(run(c,()=>font(1/256))),[['甲',25,33,67,4,0],['乙',34,42,67,4,2]]);
  });
  for(const [name,value] of Object.entries({zero:[0,0,0,0,0,0],negative:[-1,0,0,-1,0,0],nonisotropic:[.002,0,0,.001,0,0],shear:[.002,.001,0,.002,0,0],rotation:[0,.002,-.002,0,0,0],translateX:[.002,0,0,.002,1,0],translateY:[.002,0,0,.002,0,1],nan:[NaN,0,0,NaN,0,0],infinite:[Infinity,0,0,Infinity,0,0],unrepresentable:[Number.MIN_VALUE,0,0,Number.MIN_VALUE,0,0],null:null,short:[.002,0,0,.002,0],long:[.002,0,0,.002,0,0,0],string:['.002',0,0,'.002',0,0],arrayLike:{0:.002,1:0,2:0,3:.002,4:0,5:0,length:6}}))test('R088 refuse '+name,()=>assert.equal(run(standard,()=>({...normal,fontMatrix:value})),null));
  for(const [name,value] of Object.entries({vertical:{vertical:true},type3:{isType3Font:true},invalid:{isInvalidPDFjsFont:true},unknown:{vertical:undefined}}))test('R088 refuse '+name+' even with isotropic matrix',()=>assert.equal(run(standard,()=>({...font(1/256),...value})),null));
  const raw=(text,x,y,width)=>({text,x,y,width,height:10,dir:'ltr',hasEOL:false,transform:[10,0,0,10,x,y],fontName:'f'});
  const raster={width:1200,height:1500,scale:3,data:new Uint8ClampedArray(1200*1500*4).fill(255)};
  const lookup=()=>font(1/256);
  test('R088 table source proof uses physical width, not glyph units; cell boundary still rejects',()=>{
   const table={xs:[0,100,200],ys:[0,50],rows:[[[[0]],[]]],boundarySpaces:[]};const items=[raw('甲 乙',10,20,25)];
   const c=[['setFont',['f',10]],...row(10,20,[g('甲',256),g(' ',128),g('乙',256)])];
   assert.deepEqual(tableGlyphLines(table,items,list(c),ops,(x,y)=>[x,y],lookup),[[[{y:20,rawLine:0,text:'甲 乙',runs:[{operator:3,start:0,end:3}]}],[]]]);
   const bad=[['setFont',['f',10]],...row(10,20,[g('甲',256),g(' ',128),g('乙',256)]),...row(97,20,[g(' ',128)])];assert.equal(tableGlyphLines(table,items,list(bad),ops,(x,y)=>[x,y],lookup),null);
  });
  test('R088 source layout leading evidence uses the physical fullwidth advance',()=>{
   const page=makePage(1,400,500,[raw('甲',20,20,10)],raster,[]);
   const c=[['setFont',['f',10]],...row(10,20,[g('\u3000',256),g('甲',256)])];
   assert.deepEqual(sourceLayoutEvidence(page,list(c),ops,(x,y)=>[x,y],lookup).leading.get(1),{x0:10,x1:20,advances:[10]});
  });
  test('R088 literal isolated space coordinate proof keeps independent TJ and scale',()=>{
   const c=[['transform',[.75,0,0,.75,0,0]],['setFont',['f',10/.75]],...row(20/.75,200/.75,[g('甲',256),-60,g(' ',128),-550,g('乙',256)])];
   const items=[raw('甲',20,40,10),raw(' ',30,40,11.1/.75),raw('乙',41.1,40,10)];for(const r of items)r.transform[5]=200;
   const proof=glyphSpaces(items,list(c),ops,{viewport:(x,y)=>[x,240-y],fontLookup:lookup});
   assert.equal(proof.get(1)?.text,' ');assert.equal(proof.get(1)?.operator,4);assert.equal(proof.get(1)?.glyphStart,2);assert.equal(proof.get(1)?.glyphEnd,3);
   const wrong=structuredClone(items);wrong[2].x+=.5;assert.equal(glyphSpaces(wrong,list(c),ops,{viewport:(x,y)=>[x,240-y],fontLookup:lookup}).size,0);
  });
  test('R088 separately contracted nominal U+3000 collection does not silently accept nonstandard width units',()=>{
   const m=new Map();collectFontSpaceWidths(m,list([['setFont',['f',10]],['showText',[[g('\u3000',256)]]]]),ops,lookup);assert.deepEqual([...m],[['f',null]]);
  });
});

describe('Default font matrix handling', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const { positionedGlyphs } = _m2;
  const ops={beginText:1,setFont:2,setTextMatrix:3,showText:4,endText:5};
  const list={fnArray:[1,2,3,4,5],argsArray:[[],['f',14],[[1,0,0,1,40,190]],[[{unicode:'W',width:944,isSpace:false},{unicode:'i',width:222,isSpace:false}]],[]]};
  const font={vertical:false,isType3Font:false,isInvalidPDFjsFont:false};
  const run=f=>positionedGlyphs(list,ops,(x,y)=>[x,240-y],()=>f);
  test('official omitted fontMatrix means standard coordinate units',()=>{const expected=run({...font,fontMatrix:[.001,0,0,.001,0,0]});assert.ok(expected);assert.deepEqual(run(font),expected);assert.equal(expected[1].x0,53.216);});
  for(const [n,f] of [['nonstandard',{...font,fontMatrix:[.002,0,0,.001,0,0]}],['malformed',{...font,fontMatrix:[]}],['explicit null',{...font,fontMatrix:null}],['vertical',{...font,vertical:true}],['Type3',{...font,isType3Font:true}],['invalid',{...font,isInvalidPDFjsFont:true}],['unknown font',{}]])test('refuse '+n,()=>assert.equal(run(f),null));
});

describe('Relative text placement (Td/TD/TL/T*)', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const { positionedGlyphs,literalEvidenceEligible } = _m2;
  const ops=Object.fromEntries(['beginText','endText','setFont','setTextMatrix','showText','moveText','setLeadingMoveText','nextLine','setLeading','setCharSpacing','setWordSpacing','setHScale','transform','save','restore'].map((n,i)=>[n,i+1]));
  const list=commands=>({fnArray:commands.map(([n])=>ops[n]),argsArray:commands.map(([,a])=>a??[])});
  const font={fontMatrix:[.001,0,0,.001,0,0],vertical:false,isType3Font:false,isInvalidPDFjsFont:false};
  const g=(unicode,width=1000)=>({unicode,width,isSpace:unicode===' '});
  const show=(...gs)=>['showText',[gs]];
  const fontOp=['setFont',['f',10]],bt=['beginText'],et=['endText'];
  const tm=(x,y,sx=1,sy=1)=>['setTextMatrix',[[sx,0,0,sy,x,y]]];
  const proof=(commands,metrics)=>positionedGlyphs(list(commands),ops,(x,y)=>[x,500-y],()=>font,metrics);
  const summary=gs=>gs?.map(({text,x0,x1,y})=>[text,x0,x1,y])??null;
  test('Td from BT identity sets explicit placement',()=>assert.deepEqual(summary(proof([bt,fontOp,['moveText',[20,450]],show(g('甲')),et])),[['甲',20,30,50]]));
  test('Td translates line origin rather than accumulated glyph and TJ advances',()=>assert.deepEqual(summary(proof([bt,fontOp,tm(20,450),['setCharSpacing',[2]],show(g('甲'),-500,g('乙')),['moveText',[5,-20]],show(g('丙')),et])),[['甲',20,30,50],['乙',37,47,50],['丙',25,35,70]]));
  test('Td respects diagonal text matrix and current CTM, keeps nominal metrics',()=>{const metrics=new Map();const r=proof([['transform',[2,0,0,3,5,7]],bt,fontOp,tm(10,100,2,4),['moveText',[3,-5]],show(g('甲')),et],metrics);assert.deepEqual(summary(r),[['甲',37,77,253]]);assert.deepEqual([...metrics],[[5,{font:'f',advanceScale:4,horizontal:40,vertical:120}]]);});
  test('TD sets leading and T* uses line matrix, not last character',()=>assert.deepEqual(summary(proof([bt,fontOp,tm(20,450),show(g('甲')),['setLeadingMoveText',[5,-12]],show(g('乙')),['nextLine'],show(g('丙')),et])),[['甲',20,30,50],['乙',25,35,62],['丙',25,35,74]]));
  test('TL does not move current line; T* and BT use preserved leading',()=>assert.deepEqual(summary(proof([bt,fontOp,tm(20,450),['setLeading',[10]],show(g('甲')),['nextLine'],show(g('乙')),et,bt,['moveText',[30,410]],['nextLine'],show(g('丙')),et])),[['甲',20,30,50],['乙',20,30,60],['丙',30,40,100]]));
  test('word spacing and horizontal scaling do not shift next line origin',()=>assert.deepEqual(summary(proof([bt,fontOp,tm(20,450),['setWordSpacing',[2]],['setHScale',[50]],show(g(' '),g('甲')),['moveText',[0,-20]],show(g('乙')),et])),[[' ',20,25,50],['甲',26,31,50],['乙',20,25,70]]));
  test('relative placement retains original glyph addresses and EM SPACE ineligibility',()=>{const r=proof([bt,fontOp,['moveText',[20,450]],show(g('甲'),-100,g('\u2003'),g('乙')),et]);assert.deepEqual(r?.map(x=>[x.text,x.operator,x.index]),[['甲',3,0],['\u2003',3,2],['乙',3,3]]);assert.equal(literalEvidenceEligible(r),false);});
  for(const [label,cmds] of [
   ['no placement',[bt,fontOp,show(g('甲')),et]],['move outside text',[fontOp,['moveText',[20,450]]]],['invalid Td',[bt,fontOp,['moveText',[NaN,0]],et]],['invalid TD',[bt,fontOp,['setLeadingMoveText',[0,Infinity]],et]],['invalid TL',[bt,fontOp,tm(20,450),['setLeading',[NaN]],show(g('甲')),et]],['extra Td operand',[bt,fontOp,['moveText',[20,450,1]],show(g('甲')),et]],['extra T* operand',[bt,fontOp,tm(20,450),['nextLine',[1]],show(g('甲')),et]],['unbalanced text',[bt,fontOp,['moveText',[20,450]],show(g('甲'))]],['unknown whitespace',[bt,fontOp,['moveText',[20,450]],show(g('\u00a0')),et]],['control',[bt,fontOp,['moveText',[20,450]],show(g('\n')),et]],['non-axis matrix',[bt,fontOp,['setTextMatrix',[[1,1,0,1,20,450]]],['moveText',[0,5]],show(g('甲')),et]]
  ])test('refuse '+label,()=>assert.equal(proof(cmds),null));
});

describe('Coordinate evidence and EM SPACE', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const { makePage,documentBlocks,alignedPartyRows } = _m5;
  const { positionedGlyphs,sourceLayoutEvidence } = _m2;
  const { glyphSpaces } = _m4;
  const { tableGlyphLines } = _m3;
  const EM='\u2003',W='\u3000';
  const ops=Object.fromEntries(['transform','beginText','endText','setFont','setTextMatrix','showText','setCharSpacing','setWordSpacing','setHScale','setTextRise','setTextRenderingMode'].map((n,i)=>[n,i+1]));
  const font={fontMatrix:[.001,0,0,.001,0,0],vertical:false,isType3Font:false,isInvalidPDFjsFont:false};
  const lookup=()=>font,view=(x,y)=>[x,500-y],identity=(x,y)=>[x,y];
  const glyph=(unicode,width=1000)=>({unicode,width,isSpace:unicode===' '});
  const glyphs=s=>Array.from(s,c=>glyph(c));
  const raw=(text,x,y,width=Array.from(text).length*10,h=10)=>({text,x,y,width,height:h,dir:'ltr',hasEOL:false,transform:[h,0,0,h,x,500-y],fontName:'f'});
  const raster={width:1200,height:1500,scale:3,data:new Uint8ClampedArray(1200*1500*4).fill(255)};
  const masks=Array.from({length:8},(_,i)=>({leading:!!(i&1),internal:!!(i&2),paragraph:!!(i&4)}));
  const list=commands=>({fnArray:commands.map(c=>ops[c[0]]??999),argsArray:commands.map(c=>c[1]??[])});
  const row=(x,y,items)=>[['beginText'],['setTextMatrix',[[1,0,0,1,x,y]]],['showText',[items]],['endText']];
  const blank=(scale,char=EM,width=1000)=>row(10/scale,100/scale,[glyph(char,width)]);
  const proof=(s,v=view,f=lookup)=>positionedGlyphs(s,ops,v,f);
  function sample({scale=.75,gap=12,tail=EM,tailWidth=1000,inRun=false,between=false,literal=false}={}){
   const em=12;
   const base=[glyph('甲'),...(between?[glyph(EM,gap/em*1000)]:literal?[glyph(' ',gap/em*1000)]:[-gap/em*1000]),glyph('乙')];
   if(inRun)base.push(glyph(tail,tailWidth));
   const commands=[['transform',[scale,0,0,scale,0,0]],['setFont',['f',em/scale]],...row(20/scale,460/scale,base)];
   if(!inRun&&tail!==null)commands.push(...blank(scale,tail,tailWidth));
   const items=[raw('甲',20,40,em,em),raw(' ',32,40,gap/scale,em),raw('乙',32+gap,40,em,em)];
   return {list:list(commands),items,gap};
  }
  const spaceProof=(s,f=lookup)=>glyphSpaces(s.items,s.list,ops,{viewport:view,fontLookup:f});
  const parse=s=>makePage(1,400,500,s.items,raster,[],spaceProof(s));
  const unresolved=p=>p.issues.includes('行1: 抽出空白の幅が未解決');
  const firstSpace=p=>p.lines.flatMap(l=>l.parts).find(x=>x.item===1);

  // The positive cases are fixed by the original drawing state and existing half-em contract.
  for(const [name,options,text] of [
   ['separate baseline',{},W],['trailing same command',{inRun:true},W],
   ['different positive scale',{scale:.5,gap:6},' '],['large positive scale',{scale:1.25,gap:24},W+W],
   ['one and half em',{gap:18},W+' ']
  ])test('R054 generated proof with EM SPACE: '+name,()=>{
   const s=sample(options),before=structuredClone(s.items),p=parse(s);
   assert.deepEqual(spaceProof(s).get(1),{gap:s.gap});
   assert.deepEqual(p.raw,before);assert.deepEqual(p.issues,[]);
   assert.deepEqual(firstSpace(p),{text,underline:false,page:1,line:1,origin:'geometry',x0:32,x1:32+s.gap,item:1,start:0,end:1});
   for(const opt of masks){const parts=documentBlocks([structuredClone(p)],new Map(),opt).flatMap(b=>b.parts);assert.equal(parts.map(x=>x.text).join(''),'甲'+(opt.internal?text:' ')+'乙');assert.equal(parts[1].origin,opt.internal?'geometry':'extracted');}
  });
  test('R054 coordinate sequence retains original EM SPACE, address, width and following advance',()=>{
   const s=list([['setFont',['f',16]],['transform',[.75,0,0,.75,0,0]],...row(20/.75,460/.75,[glyph('甲'),glyph(EM),glyph('乙')])]);
   const a=proof(s);assert.ok(a);assert.deepEqual(a.map(g=>g.text),['甲',EM,'乙']);
   assert.deepEqual(a.map(g=>[g.operator,g.index]),[[4,0],[4,1],[4,2]]);
   for(const [i,g] of a.entries()){assert.ok(Math.abs(g.x0-(20+i*12))<1e-7);assert.ok(Math.abs(g.x1-(32+i*12))<1e-7);assert.ok(Math.abs(g.y-40)<1e-7);}
  });
  test('R054 EM SPACE between anchors cannot be considered absent or a permitted literal',()=>{
   const s=sample({between:true,tail:null});assert.deepEqual([...spaceProof(s)],[]);const p=parse(s);assert.ok(unresolved(p));assert.equal(firstSpace(p).origin,'extracted');
  });
  test('R054 ordinary coordinate literal remains allowed without EM SPACE',()=>{
   const s=sample({literal:true,tail:null});const v=spaceProof(s).get(1);assert.equal(v?.text,' ');assert.equal(firstSpace(parse(s)).origin,'glyph');
  });
  test('R054 separate EM SPACE must not extend literal evidence even for other permitted glyphs',()=>{
   const s=sample({literal:true});assert.deepEqual([...spaceProof(s)],[]);const p=parse(s);assert.ok(unresolved(p));assert.equal(firstSpace(p).origin,'extracted');
  });
  for(const [name,options,alter] of [
   ['zero width',{tailWidth:0},()=>{}],['negative width',{tailWidth:-1},()=>{}],['nonfinite width',{tailWidth:Infinity},()=>{}],
   ['control LF',{tail:'\n'},()=>{}],['replacement',{tail:'\uFFFD'},()=>{}],['unknown NBSP',{tail:'\u00a0'},()=>{}],['unknown thin space',{tail:'\u2009'},()=>{}],
   ['combined EM and variation',{tail:EM+'\ufe00'},()=>{}],['invalid isSpace',{},s=>delete s.argsArray.at(-2)[0][0].isSpace],
   ['rotated glyph',{},s=>s.argsArray.at(-2)[0][0].isRotated=true],['accented glyph',{},s=>s.argsArray.at(-2)[0][0].accent={}],
   ['nonaxis transform',{},s=>s.argsArray[0][1]=.001],['unknown operator',{},s=>s.fnArray.push(999)],
   ['wrong anchor coordinates',{},s=>s.argsArray[3][0][4]+=.5],
   ])test('R054 refusal: '+name,()=>{
   const s=sample(options);alter(s.list);assert.deepEqual([...spaceProof(s)],[]);assert.ok(unresolved(parse(s)));
  });
  test('R054 unsupported font remains a refusal',()=>{const s=sample();assert.deepEqual([...spaceProof(s,()=>({...font,vertical:true}))],[]);assert.equal(proof(s.list,view,()=>({...font,isInvalidPDFjsFont:true})),null);});

  // Semantic consumers must retain their own eligibility contract, even for EM on another baseline.
  const layoutList=(rows,extra)=>list([['setFont',['f',10]],...rows.flatMap(([x,y,t])=>row(x,y,glyphs(t))),...(extra?blank(1):[])]);
  const page=items=>makePage(1,400,500,items,raster,[]);
  function layout(p,s,leadingOnly=false){return sourceLayoutEvidence(p,s,ops,identity,lookup,leadingOnly);}
  const noLayout=(p,s,leadingOnly=false)=>{const before=structuredClone(p),l=layout(p,s,leadingOnly);assert.equal(l.leading.size,0);assert.equal(l.labelColumns.size,0);assert.deepEqual(p,before);};
  test('R054 leading proof remains supported for literal whitespace on eligible page',()=>{const p=page([raw('甲',20,20)]),s=layoutList([[10,20,W+'甲']]);assert.deepEqual(layout(p,s).leading.get(1),{x0:10,x1:20,advances:[10]});});
  for(const leadingOnly of [false,true])test('R054 leading proof is not broadened: '+leadingOnly,()=>{
   noLayout(page([raw('甲',20,20)]),layoutList([[10,20,EM+'甲']]),leadingOnly);
   noLayout(page([raw('甲',20,20)]),layoutList([[10,20,W+'甲']],true),leadingOnly);
  });
  test('R054 naming proof is not broadened',()=>{
   const make=()=>page([raw('本文終了。',20,20),raw('(裁判官甲 乙)',20,40)]);
   const ok=make(),rows=[[20,20,'本文終了。'],[20,40,'(裁判官甲 乙)']];layout(ok,layoutList(rows));assert.ok(ok.lines[1].sourceGlyphs?.length);
   noLayout(make(),layoutList([[20,20,'本文終了。'],[20,40,'(裁判官甲'+EM+'乙)']]));noLayout(make(),layoutList(rows,true));
  });
  test('R054 label columns are not broadened',()=>{
   const text='甲３ａ’８２本文',make=()=>page([raw(text,70,40)]);assert.equal(layout(make(),layoutList([[70,40,text]])).labelColumns.get(1),110);
   noLayout(make(),layoutList([[70,40,text]],true));
  });
  function parties(){
   const items=[raw('事件番号',20,20),raw('言渡日',20,40),raw('判　決',185,60,30)],commands=[['setFont',['f',10]]];
   for(const [i,chars] of [['原','告','甲','乙'],['被','告','丙','丁'],['同','戊','己']].entries()){
    const y=80+i*20,xs=chars.length===4?[60,122.6,200,330]:[60,200,330];
    for(const [j,c] of chars.entries()){const x=xs[j];if(j){const end=xs[j-1]+10;items.push(raw(' ',end,y,x-end));}items.push(raw(c,x,y,10));commands.push(...row(x,y,[glyph(c)]));}
   }
   items.push(raw('主　文',185,160,30),raw('１　本文。',30,180));return {p:page(items),commands};
  }
  test('R054 party-row evidence is not broadened',()=>{
   const a=parties();assert.equal(alignedPartyRows(a.p).length,3);layout(a.p,list(a.commands));assert.equal(a.p.lines.filter(l=>l.sourceGlyphs).length,3);
   const b=parties();noLayout(b.p,list([...b.commands,...blank(1)]));
  });
  const table={xs:[0,100,200],ys:[0,50],rows:[[[[0]],[]]],boundarySpaces:[]};
  test('R054 source table retains permitted literal and source-only whitespace row',()=>{const r=[raw('甲',10,20)],s=layoutList([[10,20,'甲'+W],[20,35,W]]);const t=tableGlyphLines(table,r,s,ops,identity,lookup);assert.deepEqual(t[0][0].map(l=>[l.text,l.rawLine]),[['甲'+W,0],[W,null]]);});
  for(const [name,rows] of [['cell literal',[[10,20,'甲'+EM]]],['source-only row',[[10,20,'甲'],[20,35,EM]]],['outside table',[[10,20,'甲'],[20,100,EM]]]])test('R054 table proof is not broadened: '+name,()=>{const r=[raw('甲',10,20)];assert.equal(tableGlyphLines(table,r,layoutList(rows),ops,identity,lookup),null);});
});

describe('Affine transforms and table proof paths', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const { positionedGlyphs } = _m2;
  const paths = _m6;
  const ops = Object.fromEntries([
    'save', 'restore', 'transform', 'constructPath', 'stroke', 'fill', 'eoFill', 'endPath',
    'closeStroke', 'fillStroke', 'paintFormXObjectBegin', 'paintFormXObjectEnd',
    'beginGroup', 'endGroup', 'beginText', 'endText', 'setFont', 'setTextMatrix',
    'showText', 'setFillRGBColor', 'setStrokeRGBColor', 'setLineWidth',
    'setFlatness', 'beginMarkedContent', 'beginMarkedContentProps', 'endMarkedContent',
    'setDash', 'setRenderingIntent', 'moveTo', 'lineTo',
  ].map((name, i) => [name, i + 1]));

  const list = (cmds) => ({
    fnArray: cmds.map(([name]) => ops[name]),
    argsArray: cmds.map(([, args = []]) => args),
  });

  const font = {
    fontMatrix: [0.001, 0, 0, 0.001, 0, 0],
    vertical: false,
    isType3Font: false,
    isInvalidPDFjsFont: false,
  };
  const lookup = () => font;
  const view = (x, y) => [x, 800 - y];
  const pageSize = { width: 600, height: 800 };
  const glyph = (unicode, width = 1000) => ({ unicode, width, isSpace: unicode === ' ' });

  const groupMeta = (bbox = [0, 0, 600, 800], extra = {}) => ({
    matrix: null,
    bbox: new Float32Array(bbox),
    smask: null,
    isolated: false,
    knockout: false,
    needsIsolation: false,
    hasSoftMask: false,
    isGray: false,
    ...extra,
  });

  test('R238 positionedGlyphs accepts passive ops (setFlatness, MarkedContent, setDash, setRenderingIntent)', () => {
    const cmds = [
      ['setFlatness', [1]],
      ['setDash', [[3, 2], 0]],
      ['setRenderingIntent', ['RelativeColorimetric']],
      ['beginMarkedContent', ['P']],
      ['beginMarkedContentProps', ['Span', { MCID: 0 }]],
      ['beginText'],
      ['setFont', ['f', 12]],
      ['setTextMatrix', [[1, 0, 0, 1, 50, 700]]],
      ['showText', [[glyph('甲'), glyph('乙')]]],
      ['endText'],
      ['endMarkedContent'],
      ['endMarkedContent'],
    ];
    const result = positionedGlyphs(list(cmds), ops, view, lookup, undefined, pageSize);
    assert.ok(result, 'passive PDF operators must not block positionedGlyphs');
    assert.deepEqual(result.map((g) => g.text), ['甲', '乙']);
    assert.ok(Math.abs(result[0].x0 - 50) < 1e-6);
    assert.ok(Math.abs(result[1].x0 - 62) < 1e-6);
    assert.ok(Math.abs(result[0].y - 100) < 1e-6);
  });

  test('R238 positionedGlyphs accepts Float32 Form XObject skew (~1e-7) while rejecting genuine 0.001 shear/rotation', () => {
    const skewCmds = [
      ['paintFormXObjectBegin', [[0.05, 9.4e-8, -7.54e-7, 0.05, 10, 20], null]],
      ['beginText'],
      ['setFont', ['f', 240]],
      ['setTextMatrix', [[1, 0, 0, 1, 1000, 12000]]],
      ['showText', [[glyph('表')]]],
      ['endText'],
      ['paintFormXObjectEnd'],
    ];
    const ok = positionedGlyphs(list(skewCmds), ops, view, lookup, undefined, pageSize);
    assert.ok(ok, 'Float32 Form XObject skew ~1e-7 must succeed');
    assert.equal(ok.length, 1);
    assert.equal(ok[0].text, '表');
    assert.ok(Math.abs(ok[0].x0 - 60) < 0.01);
    assert.ok(Math.abs(ok[0].x1 - 72) < 0.01);

    const realShear = [
      ['transform', [0.75, 0.001, 0, 0.75, 0, 0]],
      ['beginText'],
      ['setFont', ['f', 16]],
      ['setTextMatrix', [[1, 0, 0, 1, 20, 700]]],
      ['showText', [[glyph('甲')]]],
      ['endText'],
    ];
    assert.equal(positionedGlyphs(list(realShear), ops, view, lookup, undefined, pageSize), null);

    const angle = Math.PI / 180;
    const rotated = [
      ['transform', [Math.cos(angle), Math.sin(angle), -Math.sin(angle), Math.cos(angle), 0, 0]],
      ['beginText'],
      ['setFont', ['f', 12]],
      ['setTextMatrix', [[1, 0, 0, 1, 20, 700]]],
      ['showText', [[glyph('甲')]]],
      ['endText'],
    ];
    assert.equal(positionedGlyphs(list(rotated), ops, view, lookup, undefined, pageSize), null);
  });

  const strokeSeg = (x0, y0, x1, y1) => [
    ops.stroke,
    [[0, x0, y0, 1, x1, y1]],
    [Math.min(x0, x1), Math.min(y0, y1), Math.max(x0, x1), Math.max(y0, y1)],
  ];
  const fillRect = (x, y, w, h) => [
    ops.fill,
    [[0, x, y, 1, x + w, y, 1, x + w, y + h, 1, x, y + h, 4]],
    [x, y, x + w, y + h],
  ];

  test('R238 extractPaths accepts full-page pass-through beginGroup with pageSize and Float32 skew rails', () => {
    const cmds = [
      ['save'],
      ['beginGroup', [groupMeta()]],
      ['setStrokeRGBColor', ['#000000']],
      ['setLineWidth', [0.5]],
      ['paintFormXObjectBegin', [[1, 9.4e-8, -7.54e-7, 1, 0, 0], null]],
      ['constructPath', strokeSeg(100, 700, 300, 700)],
      ['constructPath', fillRect(100, 650, 200, 1)],
      ['paintFormXObjectEnd'],
      ['endGroup', [groupMeta()]],
      ['restore'],
    ];
    const withSize = paths.extractPaths(list(cmds), ops, view, pageSize);
    assert.deepEqual(withSize.issues, []);
    assert.equal(withSize.paintedPaths.length, 2);
    assert.equal(withSize.paintedPaths[0].kind, 'line', 'Float32 skew line must stay kind:line');
    assert.equal(withSize.paintedPaths[1].kind, 'rectangle', 'Float32 skew rect must stay kind:rectangle');

    const withoutSize = paths.extractPaths(list(cmds), ops, view);
    assert.ok(withoutSize.issues.includes('透過グループ・注釈の独立パス解析は対象外'));
    assert.equal(withoutSize.paintedPaths.length, 0);

    const partialGroup = paths.extractPaths(
      list([['beginGroup', [groupMeta([0, 0, 300, 400])]], ['constructPath', strokeSeg(10, 10, 50, 10)], ['endGroup', [groupMeta([0, 0, 300, 400])]]]),
      ops,
      view,
      pageSize
    );
    assert.ok(partialGroup.issues.includes('透過グループ・注釈の独立パス解析は対象外'));
    assert.equal(partialGroup.paintedPaths.length, 0);
  });

  const strokeLine = (x0, y0, x1, y1, sw = 0.5, color = '#000000') => ({
    x0: Math.min(x0, x1),
    x1: Math.max(x0, x1),
    y0: Math.min(y0, y1),
    y1: Math.max(y0, y1),
    kind: 'line',
    color,
    strokeWidth: sw,
  });
  const rectRail = (x0, y0, x1, y1, color = '#000000') => ({
    x0, x1, y0, y1, kind: 'rectangle', color, strokeWidth: 0,
  });
  const item = (text, x, y, width = 8, height = 7) => ({
    text, x, y, width, height, dir: 'ltr', hasEOL: true, transform: [1, 0, 0, 1, x, y],
  });
  const paintRaster = (paints, scale = 3) => {
    const width = 330, height = 270;
    return {
      width,
      height,
      scale,
      read(x, y, w, h) {
        const d = new Uint8ClampedArray(w * h * 4).fill(255);
        for (let i = 0; i < h; i++) {
          for (let j = 0; j < w; j++) {
            const a = (x + j + 0.5) / scale, b = (y + i + 0.5) / scale;
            if (paints.some((r) => {
              const pad = r.kind === 'line' ? Math.max(r.strokeWidth / 2, 0.25) : 0;
              return a >= r.x0 - pad && a <= r.x1 + pad && b >= r.y0 - pad && b <= r.y1 + pad;
            })) {
              d.fill(0, 4 * (i * w + j), 4 * (i * w + j) + 3);
            }
          }
        }
        return d;
      },
    };
  };

  test('R238 filledTableProofs supports stroked merged tables, overlay deduplication, and rejects invalid rails', () => {
    assert.equal(typeof paths.hasTableProofCandidate, 'function');

    const mergedStrokes = [
      strokeLine(10, 10, 90, 10),
      strokeLine(10, 30, 90, 30),
      strokeLine(50, 50, 90, 50),
      strokeLine(10, 70, 90, 70),
      strokeLine(10, 10, 10, 70),
      strokeLine(50, 30, 50, 70),
      strokeLine(90, 10, 90, 70),
    ];
    assert.equal(paths.hasTableProofCandidate(mergedStrokes), true);

    const raw = [
      item('上段結合', 20, 22),
      item('左結合', 20, 52),
      item('右上', 60, 42),
      item('右下', 60, 62),
    ];
    const res = paths.filledTableProofs(mergedStrokes, raw, paintRaster(mergedStrokes));
    assert.equal(res.length, 1);
    assert.ok(res[0].table, 'stroked merged table must be proved');
    assert.deepEqual(res[0].table.spans, [
      { row: 0, col: 0, rowspan: 1, colspan: 2 },
      { row: 1, col: 0, rowspan: 2, colspan: 1 },
    ]);
    assert.deepEqual(res[0].table.rows, [[[[0]], []], [[[1]], [[2]]], [[], [[3]]]]);

    // Overlay thin black stroke on an existing filled rectangle grid must still succeed
    const filledWithOverlay = [
      rectRail(10, 10, 90, 11),
      rectRail(10, 30, 90, 31),
      rectRail(10, 50, 90, 51),
      rectRail(10, 10, 11, 51),
      rectRail(50, 10, 51, 51),
      rectRail(89, 10, 90, 51),
      strokeLine(10, 10.5, 90, 10.5, 0.5),
    ];
    const overlaid = paths.filledTableProofs(filledWithOverlay, [item('A', 20, 20)], paintRaster(filledWithOverlay));
    assert.equal(overlaid.length, 1);
    assert.ok(overlaid[0].table, 'thin stroke overlaid on filled rail must not break table proof');

    // Negative controls
    const thickStrokes = mergedStrokes.map((s) => ({ ...s, strokeWidth: 1.5 }));
    assert.equal(paths.hasTableProofCandidate(thickStrokes), false);
    assert.deepEqual(paths.filledTableProofs(thickStrokes, raw, paintRaster(mergedStrokes)), []);

    const lightStrokes = mergedStrokes.map((s) => ({ ...s, color: '#cccccc' }));
    assert.equal(paths.hasTableProofCandidate(lightStrokes), false);

    assert.equal(paths.filledTableProofs(mergedStrokes, raw, paintRaster([])).length, 1);
    assert.equal(paths.filledTableProofs(mergedStrokes, raw, paintRaster([]))[0].table, null);
  });
});

describe('97464 p1 party matchedGlyphRow whitespace overlap tolerance', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const { sourceLayoutEvidence } = _m2;
  const { makePage } = _m5;
  const raster = { width: 1200, height: 1500, scale: 3, data: new Uint8ClampedArray(1200 * 1500 * 4).fill(255) };
  const rawItem = (text, x, y, width = Array.from(text).length * 12) => ({
    text, x, y, width, height: 12, dir: 'ltr', hasEOL: true, transform: [12, 0, 0, 12, x, y], fontName: 'f',
  });
  const mkG = (text, x0, x1, y, operator, index) => ({ text, x0, x1, y, operator, index });

  test('matchedGlyphRow attaches sourceGlyphs when a whitespace glyph overlaps a role glyph by <= 0.5pt and rejects nonwhite or > 0.5pt overlap', () => {
    const raw = [
      rawItem('令和８年１１月３０日判決言渡', 99.26, 142.47, 171.22),
      rawItem('令和８年（行ケ）第１００２４号　審決取消請求事件', 99.26, 167.07, 293.81),
      rawItem('判　決', 246.29, 216.3, 122.3),
      rawItem('原', 172.73, 388.52, 12),
      rawItem('告', 270.77, 388.52, 12),
      rawItem('Ａ', 344.47, 388.52, 12),
      rawItem('被', 172.85, 413.12, 12),
      rawItem('告', 270.77, 413.12, 12),
      rawItem('特許庁長官', 344.47, 413.12, 159.27),
      rawItem('同指定代理人', 172.85, 437.72, 110.4),
      rawItem('樫本剛', 344.35, 437.72, 159.03),
      rawItem('主　文', 246.29, 560.75, 122.3),
    ];
    const baseGlyphs = (spaceOverlap) => [
      mkG('原', 172.73, 184.73, 388.52, 1, 0),
      mkG('告', 270.77, 282.77, 388.52, 1, 1),
      mkG('Ａ', 344.47, 356.47, 388.52, 1, 2),
      mkG('被', 172.85, 184.85, 413.12, 2, 0),
      mkG('告', 270.77, 282.77, 413.12, 2, 1),
      mkG('特', 344.47, 356.47, 413.12, 2, 2),
      mkG('許', 381.18, 393.18, 413.12, 2, 3),
      mkG('庁', 418.01, 430.01, 413.12, 2, 4),
      mkG('長', 454.84, 466.84, 413.12, 2, 5),
      mkG('官', 491.74, 503.74, 413.12, 2, 6),
      mkG('同', 172.85, 184.85, 437.72, 3, 0),
      mkG('指', 192.53, 204.53, 437.72, 3, 1),
      mkG('定', 212.21, 224.21, 437.72, 3, 2),
      mkG('代', 231.89, 243.89, 437.72, 3, 3),
      mkG('理', 251.57, 263.57, 437.72, 3, 4),
      mkG('人', 271.25, 283.25, 437.72, 3, 5),
      mkG(' ', 283.25 - spaceOverlap, 295.25 - spaceOverlap, 437.72, 3, 6),
      mkG('樫', 344.35, 356.35, 437.72, 3, 7),
      mkG('本', 393.34, 405.34, 437.72, 3, 8),
      mkG('剛', 491.38, 503.38, 437.72, 3, 9),
    ];
    const pOk = makePage(1, 595.32, 841.92, raw, raster, []);
    sourceLayoutEvidence(pOk, { fnArray: [], argsArray: [] }, {}, (x, y) => [x, y], () => null, false, baseGlyphs(0.1));
    assert.ok(pOk.lines[5].sourceGlyphs?.length, '0.1pt whitespace overlap should preserve party sourceGlyphs');

    const pTooMuch = makePage(1, 595.32, 841.92, raw, raster, []);
    sourceLayoutEvidence(pTooMuch, { fnArray: [], argsArray: [] }, {}, (x, y) => [x, y], () => null, false, baseGlyphs(0.8));
    assert.equal(pTooMuch.lines[5].sourceGlyphs, undefined, '>0.5pt whitespace overlap must still reject');

    const nonwhiteOverlap = baseGlyphs(0).map((g) => (g.text === '指' ? { ...g, x0: 184.5 } : g));
    const pNw = makePage(1, 595.32, 841.92, raw, raster, []);
    sourceLayoutEvidence(pNw, { fnArray: [], argsArray: [] }, {}, (x, y) => [x, y], () => null, false, nonwhiteOverlap);
    assert.equal(pNw.lines[5].sourceGlyphs, undefined, 'nonwhite overlap >0.05pt must still reject');
  });
});
