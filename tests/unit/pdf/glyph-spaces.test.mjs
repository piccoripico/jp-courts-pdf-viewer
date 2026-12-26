import { describe } from 'node:test';
import * as _m0 from 'node:test';
import * as _m1 from 'node:assert/strict';
import * as _m2 from '../../../extension/js/layout/core.js';
import * as _m3 from '../../../extension/js/pdf/glyph-spaces.js';
import * as _m4 from '../../../extension/js/support/messages.js';

describe('Source glyph space recovery', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const { makePage,documentBlocks,canExportText } = _m2;
  // The new module is loaded inside the tests so RED reports the missing contract per test.
  const ops={showText:44};
  const raw=(text,x,width,y=40,fontName='f')=>({text,x,y,width,height:10,dir:'ltr',hasEOL:false,transform:[10,0,0,10,x,y],fontName});
  const glyph=(unicode,width)=>({unicode,width});
  const list=(text)=>({fnArray:[44],argsArray:[[text]]});
  const sample=(text='\u3000',width=664)=>[raw('甲',20,10),raw(' ',30,width*text.length/1000),raw('乙',30+width*text.length/100,10)];
  const raster={data:new Uint8ClampedArray(720*720*4).fill(255),width:720,height:720,scale:3};
  async function page(items,operators){const {glyphSpaces}=await import('../../../extension/js/pdf/glyph-spaces.js');return makePage(1,240,240,items,raster,[],glyphSpaces(items,operators,ops));}
  const text=p=>documentBlocks([p],new Map()).map(b=>b.parts.map(x=>x.text).join('')).join('\n');
  for(const [label,spaces,width] of [['one fullwidth','\u3000',664],['six fullwidth','\u3000'.repeat(6),664],['eight ASCII',' '.repeat(8),304]]){
   test('source glyph recovery: '+label,async()=>{const items=sample(spaces,width);const operators=list([glyph('甲',1000),...Array.from(spaces,c=>glyph(c,width)),glyph('乙',1000)]);const p=await page(items,operators);assert.equal(text(p),'甲'+spaces+'乙');assert.equal(p.raw[1].text,' ');assert.deepEqual(p.issues,[]);const a=p.lines[0].parts[1];assert.equal(a.origin,'glyph');assert.equal(a.operator,0);assert.equal(a.glyphStart,1);assert.equal(a.glyphEnd,spaces.length+1);assert.equal(a.item,1);assert.ok(canExportText([p]));});
  }
  test('contradictory raw width without matching source remains unresolved',async()=>{const items=sample();for(const operators of [list([glyph('甲',1000),glyph('\u3000',664),glyph('丙',1000)]),list([glyph('甲',1000),glyph('\u3000',500),glyph('乙',1000)]),list([glyph('甲',1000),glyph('\u3000',664),20,glyph('乙',1000)]),{fnArray:[44,44],argsArray:[[[glyph('甲',1000),glyph('\u3000',664)]],[[glyph('乙',1000)]]]}]){const p=await page(items,operators);assert.equal(text(p),'甲 乙');assert.equal(canExportText([p]),true);assert.ok(p.issues.some(s=>s.includes('空白')));}});
  test('contradictory but geometrically roundable width cannot silently succeed',()=>{const p=makePage(1,240,240,sample('\u3000'.repeat(6)),raster,[]);assert.equal(canExportText([p]),true);assert.ok(p.issues.some(s=>s.includes('空白')));});
  test('different font or mismatched actual gap cannot establish glyph evidence',async()=>{const ops=list([glyph('甲',1000),glyph('\u3000',664),glyph('乙',1000)]);for(const items of [sample().map((x,i)=>i===2?{...x,fontName:'other'}:x),sample().map((x,i)=>i===2?{...x,x:x.x+1}:x)]){const p=await page(items,ops);assert.equal(canExportText([p]),true);assert.equal(p.lines[0].parts[1].origin,'extracted');}});
  test('ordinary geometrically consistent gaps retain existing geometry contract',()=>{const p=makePage(1,240,240,[raw('甲',20,10),raw(' ',30,10),raw('乙',40,10)],raster,[]);assert.equal(text(p),'甲\u3000乙');assert.equal(p.lines[0].parts[1].origin,'geometry');assert.deepEqual(p.issues,[]);});
});

describe('Explicit same-state spaces', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const { makePage,documentBlocks } = _m2;
  const { glyphSpaces } = _m3;
  const ops={transform:12,beginText:31,endText:32,setFont:37,setTextMatrix:42,showText:44,setCharSpacing:33,save:10,restore:11};
  const view=(x,y)=>[x,240-y];
  const font={fontMatrix:[.001,0,0,.001,0,0],vertical:false,isType3Font:false,isInvalidPDFjsFont:false};
  const geometry={viewport:view,fontLookup:()=>font};
  const glyph=(unicode,width=1000)=>({unicode,width,isSpace:unicode===' '||unicode==='\u3000'});
  const raster={width:720,height:720,scale:3,data:new Uint8ClampedArray(720*720*4).fill(255)};
  const raw=(text,x,width,extra={})=>({text,x,y:40,width,height:10,dir:'ltr',hasEOL:false,transform:[10,0,0,10,x,200],fontName:'f',...extra});
  function sample(spaces=' \u3000 ',scale=.75,spacing=0){
   const glyphs=[glyph('甲'),-60];
   let gap=.6;
   for(const c of spaces){const width=c===' '?500:1000;glyphs.push(glyph(c,width),-550);gap+=width/100+5.5;}
   glyphs.push(glyph('乙'));
   const size=10/scale;
   const list={fnArray:[12,31,37,42,33,44,32],argsArray:[[scale,0,0,scale,0,0],[],['f',size],[[1,0,0,1,20/scale,200/scale]],[spacing],[glyphs],[]]};
   const items=[raw('甲',20,10),raw(' ',30,gap/scale),raw('乙',30+gap,10)];
   return {items,list,spaces,gap};
  }
  const parse=({items,list},g=geometry)=>makePage(1,240,240,items,raster,[],glyphSpaces(items,list,ops,g));
  const all=(p,options)=>documentBlocks([structuredClone(p)],new Map(),options).flatMap(b=>b.parts);
  const masks=Array.from({length:8},(_,i)=>({leading:!!(i&1),internal:!!(i&2),paragraph:!!(i&4)}));
  for(const [label,spaces,scale] of [['single ASCII',' ',.75],['triple ASCII','   ',.75],['mixed literal',' \u3000 ',.75],['CTM other than .75','\u3000 ',.5],['scaled up','   ',2]]){
   test('R051 positioned source proof: '+label,()=>{
    const s=sample(spaces,scale),before=structuredClone(s.items),p=parse(s);
    assert.deepEqual(p.raw,before); assert.deepEqual(p.issues,[]);
    const part=p.lines[0].parts[1];assert.equal(part.origin,'glyph');assert.equal(part.text,spaces);assert.equal(part.operator,5);assert.equal(part.glyphStart,2);assert.equal(part.glyphEnd,2*spaces.length+1);assert.equal(part.item,1);assert.ok(Math.abs(part.x0-30)<1e-7&&Math.abs(part.x1-(30+s.gap))<1e-7);
    for(const mask of masks){const parts=all(p,mask);assert.equal(parts.map(x=>x.text).join(''),'甲'+(mask.internal?spaces:' ')+'乙');assert.equal(parts[1].origin,mask.internal?'glyph':'extracted');}
   });
  }
  const negatives=[
   ['wrong width',s=>s.items[1].width+=3],
   ['raw font mismatch',s=>s.items[2].fontName='other'],
   ['different source font',s=>s.list.argsArray[2][0]='other'],
   ['wrong nonwhite text',s=>s.list.argsArray[5][0].at(-1).unicode='丙'],
   ['wrong right coordinate',s=>s.items[2].x+=1],
   ['raw transform mismatch',s=>s.items[0].transform[0]=9],
   ['rotated source',s=>s.list.argsArray[3][0][1]=.1],
   ['wrong original position',s=>s.list.argsArray[3][0][4]+=1],
   ['invalid glyph advance',s=>s.list.argsArray[5][0][2].width=0],
   ['position adjustments without literal space',s=>s.list.argsArray[5][0]=[glyph('甲'),-1000,glyph('乙')]],
   ['unsupported operation',s=>{s.list.fnArray.splice(5,0,999);s.list.argsArray.splice(5,0,[]);}],
   ['different showText',s=>{const g=s.list.argsArray[5][0];s.list.fnArray.splice(6,0,44);s.list.argsArray.splice(6,0,[[g.pop()]]);}],
   ['overlap within space run',s=>s.list.argsArray[5][0][3]=600],
   ['different character state',s=>s.list.argsArray[4][0]=1],
   ['duplicate source coordinates',s=>{s.list.fnArray.splice(6,0,42,44);s.list.argsArray.splice(6,0,s.list.argsArray[3],[[glyph('甲')]]);}],
  ];
  for(const [name,mutate] of negatives)test('R051 fail-safe: '+name,()=>{const s=sample();mutate(s);const p=parse(s);assert.ok(p.issues.some(x=>x.includes('抽出空白の幅が未解決')));assert.ok(p.lines.flatMap(l=>l.parts).some(x=>x.origin==='extracted'&&x.item===1&&x.text===' '));});
  test('R051 fail-safe: nonstandard font matrix',()=>{const p=parse(sample(),{viewport:view,fontLookup:()=>({...font,fontMatrix:[.002,0,0,.001,0,0]})});assert.ok(p.issues.some(x=>x.includes('抽出空白の幅が未解決')));});
  test('R051 no change to ordinary geometry',()=>{const p=makePage(1,240,240,[raw('甲',20,10),raw(' ',30,10),raw('乙',40,10)],raster,[]);assert.equal(p.lines[0].parts[1].origin,'geometry');assert.equal(p.lines[0].parts[1].text,'\u3000');});

  test('R051 same-state width error below conflict threshold but raw width cannot be quantized',()=>{
   const s=sample(' ',.8);s.list.argsArray[5][0][2].width=100;s.list.argsArray[5][0][3]=-20;s.items[1].width=2.25;s.items[2].x=31.8;
   const p=parse(s);assert.deepEqual(p.issues,[]);assert.equal(p.lines[0].parts[1].origin,'glyph');assert.equal(p.lines[0].parts[1].text,' ');assert.equal(p.lines[0].parts[1].x1,31.8);
  });
  test('R051 same-state proof cannot replace successful ordinary geometry',()=>{
   const s=sample(' ',.95);s.list.argsArray[5][0][3]=-485;s.items[1].width=11;s.items[2].x=40.45;
   const p=parse(s);assert.deepEqual(p.issues,[]);assert.equal(p.lines[0].parts[1].origin,'geometry');assert.equal(p.lines[0].parts[1].text,'\u3000');
  });
  test('R051 resolving one space cannot remove another unresolved warning on the same line',()=>{
   const s=sample(' ');const x=s.items[2].x+10;
   s.list.argsArray[5][0].push(-60,glyph(' ' ,500),-550,glyph('丙'));
   s.items.push(raw(' ',x,20),raw('丙',x+s.gap,10));
   const p=parse(s);assert.ok(p.issues.includes('行1: 抽出空白の幅が未解決'));const byItem=new Map(p.lines[0].parts.map(x=>[x.item,x]));assert.equal(byItem.get(1).origin,'glyph');assert.equal(byItem.get(3).origin,'extracted');
  });
  test('R051 character spacing and TJ adjustments enter the same physical unit',()=>{
   const s=sample(' ',.75,1);s.items[1].width=12.6/.75;s.items[2].x=42.6;
   const p=parse(s);assert.deepEqual(p.issues,[]);assert.equal(p.lines[0].parts[1].origin,'glyph');assert.ok(Math.abs(p.lines[0].parts[1].x1-42.6)<1e-7);
  });
  test('R051 raw metric tolerance remains 0.05pt',()=>{
   const s=sample();s.items[1].width+=.051;
   const p=parse(s);assert.ok(p.issues.some(x=>x.includes('抽出空白の幅が未解決')));assert.equal(p.lines[0].parts[1].origin,'extracted');
  });
});

describe('Explicit cross-state spaces', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const { makePage,documentBlocks } = _m2;
  const { glyphSpaces } = _m3;
  const ops={transform:12,beginText:31,endText:32,setFont:37,setTextMatrix:42,showText:44,setCharSpacing:33};
  const view=(x,y)=>[x,240-y];
  const font={fontMatrix:[.001,0,0,.001,0,0],vertical:false,isType3Font:false,isInvalidPDFjsFont:false};
  const geometry={viewport:view,fontLookup:()=>font};
  const glyph=(unicode,width=1000)=>({unicode,width,isSpace:unicode===' '||unicode==='\u3000'});
  const raster={width:720,height:720,scale:3,data:new Uint8ClampedArray(720*720*4).fill(255)};
  const raw=(text,x,width,fontName,scale=12,extra={})=>({text,x,y:40,width,height:scale,dir:'ltr',hasEOL:false,transform:[scale,0,0,scale,x,200],fontName,...extra});
  function sample({scale=1,literal=' ',spaceFont='s',rightFont='f',gap=2.0,spaceX=32.1,spaceSize=12}={}){
   const glyphs=Array.from(literal,c=>glyph(c,c===' '?150:1000));
   const matrix=x=>[[1,0,0,1,x/scale,200/scale]],size=12/scale;
   const list={fnArray:[12,31,37,42,44,37,42,44,37,42,44,32],argsArray:[[scale,0,0,scale,0,0],[],['f',size],matrix(20),[[glyph('甲')]],[spaceFont,spaceSize/scale],matrix(spaceX),[glyphs],[rightFont,size],matrix(32+gap),[[glyph('乙')]],[]]};
   const items=[raw('甲',20,12,'f'),raw(' ',32,gap/scale,'f'),raw('乙',32+gap,12,rightFont)];
   return {items,list,literal,gap};
  }
  const parse=({items,list},g=geometry)=>makePage(1,240,240,items,raster,[],glyphSpaces(items,list,ops,g));
  const all=(p,options)=>documentBlocks([structuredClone(p)],new Map(),options).flatMap(b=>b.parts);
  const masks=Array.from({length:8},(_,i)=>({leading:!!(i&1),internal:!!(i&2),paragraph:!!(i&4)}));
  for(const [label,opts] of [
   ['equal physical and extracted width, different literal font',{}],
   ['equal width, left state retained across right font change',{spaceFont:'f',rightFont:'r',spaceX:32}],
   ['scaled extraction, different literal font',{scale:.75}],
   ['scaled extraction, different right font',{scale:.75,spaceFont:'f',rightFont:'r',spaceX:32}],
   ['mixed literal in one showText',{literal:' \u3000 ',gap:2.7,spaceSize:1.2}],
   ['independent original font sizes',{spaceSize:10}],
  ])test('R052 cross-state positive: '+label,()=>{
   const s=sample(opts),before=structuredClone(s.items),p=parse(s);
   assert.deepEqual(p.raw,before);assert.deepEqual(p.issues,[]);
   const part=p.lines[0].parts[1];assert.deepEqual(part,{text:s.literal,underline:false,page:1,line:1,origin:'glyph',item:1,operator:7,glyphStart:0,glyphEnd:s.literal.length,x0:32,x1:32+s.gap});
   for(const opt of masks){const parts=all(p,opt);assert.equal(parts.map(x=>x.text).join(''),'甲'+(opt.internal?s.literal:' ')+'乙');assert.equal(parts[1].origin,opt.internal?'glyph':'extracted');}
  });
  const negatives=[
   ['unrelated raw space font',s=>s.items[1].fontName='other'],
   ['raw space font is source space but not preceding state',s=>s.items[1].fontName='s'],
   ['right raw font mismatches original',s=>s.items[2].fontName='s'],
   ['left raw transform mismatches original',s=>s.items[0].transform[0]=11],
   ['raw space transform mismatch',s=>s.items[1].transform[3]=11],
   ['right raw transform mismatch',s=>s.items[2].transform[0]=11],
   ['unequal source scale',s=>{s.list.argsArray[6][0][0]=.8;s.list.argsArray[5][1]=15;}],
   ['no literal space',s=>s.list.argsArray[7][0]=[-500]],
   ['mixed source space split across showText',s=>{s.list.argsArray[7][0]=[glyph(' ',250)];s.list.fnArray.splice(8,0,44);s.list.argsArray.splice(8,0,[[glyph(' ',250)]]);}],
   ['overlapping original space',s=>s.list.argsArray[6][0][4]=31],
   ['literal extends into right anchor',s=>s.list.argsArray[6][0][4]=38],
   ['wrong raw width',s=>s.items[1].width+=.051],
   ['different source baseline',s=>s.list.argsArray[6][0][5]+=1],
   ['wrong original nonwhite sequence',s=>s.list.argsArray[10][0][0].unicode='丙'],
   ['unmatched right source start',s=>s.list.argsArray[9][0][4]+=1],
   ['duplicate source run',s=>{s.list.fnArray.splice(8,0,42,44);s.list.argsArray.splice(8,0,s.list.argsArray[6],[[glyph(' ',500)]]);}],
   ['unsupported operation',s=>{s.list.fnArray.splice(8,0,999);s.list.argsArray.splice(8,0,[]);}],
   ['rotated source',s=>s.list.argsArray[6][0][1]=.1],
   ['all source fonts identical',s=>s.list.argsArray[5][0]='f'],
  ];
  for(const [label,mutate] of negatives)test('R052 cross-state negative: '+label,()=>{const s=sample();mutate(s);const p=parse(s);assert.ok(p.issues.some(x=>x.includes('抽出空白の幅が未解決')));assert.ok(p.lines.flatMap(l=>l.parts).some(x=>x.origin==='extracted'&&x.item===1));});
  test('R052 rejects unsupported space font',()=>{const p=parse(sample(),{viewport:view,fontLookup:n=>n==='s'?{...font,vertical:true}:font});assert.ok(p.issues.some(x=>x.includes('抽出空白の幅が未解決')));});
  test('R052 does not override ordinary geometry',()=>{const p=parse(sample({gap:12}));assert.deepEqual(p.issues,[]);assert.equal(p.lines[0].parts[1].origin,'geometry');assert.equal(p.lines[0].parts[1].text,'\u3000');});
  test('R052 does not remove a distinct unresolved space on the same line',()=>{
   const s=sample();s.list.fnArray.splice(11,0,42,44);s.list.argsArray.splice(11,0,[[1,0,0,1,55.4,200]],[[glyph('丙')]]);s.items.push(raw(' ',53,2.4,'f'),raw('丙',55.4,12,'f'));
   const p=parse(s);assert.ok(p.issues.includes('行1: 抽出空白の幅が未解決'));assert.equal(p.lines[0].parts.find(x=>x.item===1).origin,'glyph');assert.equal(p.lines[0].parts.find(x=>x.item===3).origin,'extracted');
  });
});

describe('Generated gaps and TJ adjustments', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const { makePage,documentBlocks } = _m2;
  const { glyphSpaces } = _m3;
  const ops={transform:12,beginText:31,endText:32,setFont:37,setTextMatrix:42,showText:44};
  const view=(x,y)=>[x,240-y];
  const font={fontMatrix:[.001,0,0,.001,0,0],vertical:false,isType3Font:false,isInvalidPDFjsFont:false};
  const geometry={viewport:view,fontLookup:()=>font};
  const glyph=(unicode,width=1000)=>({unicode,width,isSpace:unicode===' '||unicode==='\u3000'});
  const raster={width:720,height:720,scale:3,data:new Uint8ClampedArray(720*720*4).fill(255)};
  const raw=(text,x,width,fontName='f',height=12,y=40)=>({text,x,y,width,height,dir:'ltr',hasEOL:false,transform:[height,0,0,height,x,240-y],fontName});
  const masks=Array.from({length:8},(_,i)=>({leading:!!(i&1),internal:!!(i&2),paragraph:!!(i&4)}));
  function sample({scale=.75,gap=12,cross=false,rightFont='f',rawWidth=gap/scale}={}){
   const size=12/scale,matrix=(x,y=200)=>[[1,0,0,1,x/scale,y/scale]];
   const list={fnArray:[12,31,37,42,44,32],argsArray:[[scale,0,0,scale,0,0],[],['f',size],matrix(20),[[glyph('甲'),-gap/12*1000,glyph('乙')]],[]]};
   if(cross){list.fnArray.splice(5,0,37,42,44);list.argsArray[4]=[[glyph('甲')]];list.argsArray.splice(5,0,[rightFont,size],matrix(32+gap),[[glyph('乙')]]);}
   return {items:[raw('甲',20,12),raw(' ',32,rawWidth),raw('乙',32+gap,12,rightFont)],list,gap};
  }
  const parse=({items,list},g=geometry)=>makePage(1,240,240,items,raster,[],glyphSpaces(items,list,ops,g));
  const output=(p,opt)=>documentBlocks([structuredClone(p)],new Map(),opt).flatMap(b=>b.parts);
  const warning='行1: 抽出空白の幅が未解決';
  const space=p=>p.lines.flatMap(l=>l.parts).find(x=>x.item===1);
  for(const [label,options,text] of [
   ['same TJ, scale .75',{},'\u3000'],
   ['same TJ, scale .5',{scale:.5,gap:6},' '],
   ['same TJ, scale 1.25',{scale:1.25,gap:24},'\u3000\u3000'],
   ['same TJ, one and half',{scale:.75,gap:18},'\u3000 '],
   ['separate showText',{cross:true},'\u3000'],
   ['separate showText and font',{cross:true,rightFont:'r'},'\u3000'],
  ])test('R053 generated gap: '+label,()=>{
   const s=sample(options),before=structuredClone(s.items),p=parse(s);
   assert.deepEqual(p.raw,before);assert.deepEqual(p.issues,[]);
   assert.deepEqual(space(p),{text,underline:false,page:1,line:1,origin:'geometry',x0:32,x1:32+s.gap,item:1,start:0,end:1});
   for(const opt of masks){const parts=output(p,opt);assert.equal(parts.map(x=>x.text).join(''),'甲'+(opt.internal?text:' ')+'乙');assert.equal(parts[1].origin,opt.internal?'geometry':'extracted');}
  });
  const negatives=[
   ['nonquantifiable physical gap',{gap:2.0},()=>{}],
   ['inconsistent raw width',{},s=>s.items[1].width+=.1],
   ['raw space not preceding font',{},s=>s.items[1].fontName='other'],
   ['wrong left raw horizontal state',{},s=>s.items[0].transform[0]=11],
   ['wrong right raw font',{},s=>s.items[2].fontName='other'],
   ['wrong right raw vertical state',{},s=>s.items[2].transform[3]=11],
   ['wrong raw space height',{},s=>s.items[1].height=11],
   ['mismatched source right start',{},s=>s.list.argsArray[4][0][1]=-1100],
   ['mismatched full page nonwhite sequence',{},s=>s.list.argsArray[4][0][2].unicode='丙'],
   ['different baseline',{cross:true},s=>s.list.argsArray[6][0][5]+=1],
   ['different source horizontal scale',{cross:true},s=>s.list.argsArray[6][0][0]=.9],
   ['mixed em',{cross:true},s=>{s.list.argsArray[5][1]=15;s.items[2].transform[0]=s.items[2].transform[3]=s.items[2].height=11.25;}],
   ['skewed source',{},s=>s.list.argsArray[0][2]=.001],
   ['unsupported source operator',{},s=>{s.list.fnArray.splice(5,0,999);s.list.argsArray.splice(5,0,[]);}],
   ['explicit original space is not generated',{},s=>s.list.argsArray[4][0]=[glyph('甲'),glyph(' ',500),glyph('乙')]],
   ['foreign original glyph physically intervenes',{cross:true},s=>{s.list.fnArray.splice(8,0,42,44);s.list.argsArray.splice(8,0,[[1,0,0,1,36/.75,200/.75]],[[glyph('丙')]]);s.items.push(raw('丙',36,12));}],
  ];
  for(const [label,opts,mutate] of negatives)test('R053 safety: '+label,()=>{
   const s=sample(opts);mutate(s);const p=parse(s);assert.ok(!p.lines.flatMap(l=>l.parts).some(x=>x.item===1&&x.origin==='geometry'&&x.x0===32&&x.x1===32+s.gap),label);
   if(label!=='foreign original glyph physically intervenes'){assert.ok(p.issues.includes(warning),label);assert.equal(space(p).origin,'extracted');}
  });
  test('R053 preserves ordinary geometry with no width conflict',()=>{
   const s=sample({gap:12,rawWidth:12}),p=parse(s);assert.deepEqual(p.issues,[]);assert.equal(space(p).origin,'geometry');assert.equal(space(p).text,'\u3000');
  });
  test('R053 preserves independent unresolved width on same physical line',()=>{
   const s=sample(),{list,items}=s;list.argsArray[4][0].push(-200,glyph('丙'));items.push(raw(' ',56,12),raw('丙',58.4,12));const p=parse(s);assert.equal(space(p).origin,'geometry');assert.equal(p.lines[0].parts.find(x=>x.item===3).origin,'extracted');assert.deepEqual(p.issues,[warning]);
  });
});

describe('ErrorFont detection and notifications', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const glyphSpaces = _m3;
  const messages = _m4;
  const ops = Object.fromEntries([
    'save', 'restore', 'paintFormXObjectBegin', 'paintFormXObjectEnd',
    'beginGroup', 'endGroup', 'beginAnnotation', 'endAnnotation',
    'setFont', 'setGState', 'showText', 'showSpacedText',
    'nextLineShowText', 'nextLineSetSpacingShowText',
  ].map((name, i) => [name, i + 1]));

  const list = (cmds) => ({
    fnArray: cmds.map(([name]) => ops[name]),
    argsArray: cmds.map(([, args = []]) => args),
  });

  const validFont = {
    fontMatrix: [0.001, 0, 0, 0.001, 0, 0],
    vertical: false,
    isType3Font: false,
    isInvalidPDFjsFont: false,
  };

  const emptyShow = [['showText', [[]]]];
  const normalGlyph = [{ unicode: '甲', width: 1000, isSpace: false }];

  test('R238 ErrorFont detection: flags g_font_error, string commonObjs, isInvalidPDFjsFont, and error property on text-drawing ops', () => {
    assert.equal(typeof glyphSpaces.detectErrorFontUsage, 'function');

    assert.equal(
      glyphSpaces.detectErrorFontUsage(list([['setFont', ['g_font_error', 12]], ...emptyShow]), ops, () => undefined),
      true,
      'g_font_error with empty showText must be detected'
    );

    assert.equal(
      glyphSpaces.detectErrorFontUsage(
        list([['setFont', ['F2', 12]], ['showText', [normalGlyph]]]),
        ops,
        (name) => (name === 'F2' ? 'Font "F2" is not available.' : validFont)
      ),
      true,
      'string value in commonObjs indicates PDF.js font load error'
    );

    for (const op of ['showSpacedText', 'nextLineShowText', 'nextLineSetSpacingShowText']) {
      assert.equal(
        glyphSpaces.detectErrorFontUsage(
          list([['setFont', ['F3', 12]], [op, [[]]]]),
          ops,
          () => ({ ...validFont, isInvalidPDFjsFont: true })
        ),
        true,
        `isInvalidPDFjsFont on ${op} must be detected`
      );
    }

    assert.equal(
      glyphSpaces.detectErrorFontUsage(
        list([['setFont', ['F4', 12]], ...emptyShow]),
        ops,
        () => ({ ...validFont, error: 'Failed to decode CFF' })
      ),
      true,
      'font.error string must be detected'
    );

    assert.equal(
      glyphSpaces.detectErrorFontUsage(
        list([['setGState', [[['Font', ['g_font_error', 10]]]]], ...emptyShow]),
        ops,
        () => undefined
      ),
      true,
      'setGState Font entry must update active font state'
    );
  });

  test('R238 ErrorFont detection: negative controls (normal missingFile:true, unused broken font, restore, annotation)', () => {
    assert.equal(typeof glyphSpaces.detectErrorFontUsage, 'function');

    assert.equal(
      glyphSpaces.detectErrorFontUsage(
        list([['setFont', ['F_non_embedded', 12]], ['showText', [normalGlyph]]]),
        ops,
        () => ({ ...validFont, missingFile: true })
      ),
      false,
      'missingFile:true on normal non-embedded Japanese font must NOT trigger ErrorFont'
    );

    assert.equal(
      glyphSpaces.detectErrorFontUsage(
        list([
          ['setFont', ['ok', 12]],
          ['save'],
          ['setFont', ['g_font_error', 12]],
          ['restore'],
          ['showText', [normalGlyph]],
        ]),
        ops,
        () => validFont
      ),
      false,
      'broken font restored out of state before showText must NOT trigger'
    );

    assert.equal(
      glyphSpaces.detectErrorFontUsage(
        list([['setFont', ['g_font_error', 12]], ['setFont', ['ok', 12]], ['showText', [normalGlyph]]]),
        ops,
        () => validFont
      ),
      false,
      'broken font overridden by valid font before showText must NOT trigger'
    );

    assert.equal(
      glyphSpaces.detectErrorFontUsage(
        list([['setFont', ['g_font_error', 12]]]),
        ops,
        () => undefined
      ),
      false,
      'unused broken font with no text-drawing op must NOT trigger'
    );

    assert.equal(
      glyphSpaces.detectErrorFontUsage(
        list([['beginAnnotation'], ['setFont', ['g_font_error', 12]], ...emptyShow, ['endAnnotation']]),
        ops,
        () => undefined
      ),
      false,
      'broken font only inside annotation must NOT trigger'
    );
  });

  test('R238 notification groups map ErrorFont issues under 文字 category and deduplicate with U+FFFD', () => {
    const page = (number, issues) => ({ number, width: 100, height: 100, raw: [], lines: [], paths: [], issues });
    const result = messages.warningGroups(
      [
        page(2, ['フォント読込エラー: 文字が欠落した可能性があります', '抽出項目1: Unicode置換文字']),
        page(3, ['フォント読込エラー: 文字が欠落した可能性があります']),
      ],
      [],
      new Set()
    );
    assert.deepEqual(result, [
      {
        kind: '文字',
        message: '抽出結果に置換文字（\uFFFD）が含まれているか、フォントの読み込みエラーが発生しています。元の文字と異なるか、文字が欠落している可能性があります。',
        pages: [2, 3],
      },
    ]);
  });
});

describe('Directional fullwidth yakumono kerning', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const { makePage } = _m2;
  const em = 12;
  const raster = { width: 1200, height: 1500, scale: 3, data: new Uint8ClampedArray(1200 * 1500 * 4).fill(255) };
  const rawItem = (text, x, width, y = 100, height = em) => ({
    text,
    x,
    y,
    width,
    height,
    dir: 'ltr',
    hasEOL: false,
    transform: [height, 0, 0, height, x, y],
    fontName: 'f1',
  });

  const hasOverlapIssue = (items) => {
    const page = makePage(1, 595, 842, items, raster, []);
    return page.issues.some((s) => s.includes('文字項目の重複・読み順未解決'));
  };

  test('R238 B-1 allows genuine directional fullwidth yakumono kerning overlaps with monotonic origins', () => {
    // Trailing comma + kanji: 0.5em blank on trailing of '、'
    assert.equal(
      hasOverlapIssue([rawItem('契約を締結し、', 100, 7 * em), rawItem('被告は', 100 + 6.5 * em, 3 * em)]),
      false,
      'trailing 、 + 被 (ov=0.5em, dx>0) must not emit overlap warning'
    );

    // Leading opening parenthesis after kanji: 0.5em blank on leading of '（'
    assert.equal(
      hasOverlapIssue([rawItem('第', 100, em), rawItem('（１）', 100 + 0.5 * em, 3 * em)]),
      false,
      '第 + （ (ov=0.5em, dx>0) must not emit overlap warning'
    );

    // Double facing yakumono: '、' (0.5) + '「' (0.5) = 1.0em <= 1.05em
    assert.equal(
      hasOverlapIssue([rawItem('述べた、', 100, 4 * em), rawItem('「本件', 100 + 3.05 * em, 3 * em)]),
      false,
      'double facing 、 + 「 (ov=0.95em, dx>0) must not emit overlap warning'
    );
    assert.equal(
      hasOverlapIssue([rawItem('）', 100, em), rawItem('（', 100 + 0.05 * em, em)]),
      false,
      'double facing ） + （ (ov=0.95em, dx>0) must not emit overlap warning'
    );

    // Boundary 1.05em tolerance on double facing yakumono '、' + '「'
    assert.equal(
      hasOverlapIssue([rawItem('、', 100, em), rawItem('「', 100 + 0.01 * em, em)]),
      false,
      'single-char 、 + 「 at ov=0.99em must not emit overlap warning'
    );

    // Centered yakumono '・' (0.25em): 0.25em + 0.5em ('（') = 0.75em
    assert.equal(
      hasOverlapIssue([rawItem('甲・', 100, 2 * em), rawItem('乙', 100 + 1.75 * em, em)]),
      false,
      'middle dot ov=0.25em must pass'
    );
    assert.equal(
      hasOverlapIssue([rawItem('・', 100, em), rawItem('（甲', 100 + 0.25 * em, 2 * em)]),
      false,
      'centered ・ + （ ov=0.75em must pass'
    );
  });

  test('R238 B-1 preserves genuine collisions: dx<=0, 90053 p211 halfwidth paren, non-yakumono, excess overlap', () => {
    // Exact 90053 p211 reproduction: halfwidth '(' (width 6, dx=0) + '【'
    assert.equal(
      hasOverlapIssue([rawItem('(', 100, 6), rawItem('【第', 100, 2 * em)]),
      true,
      'halfwidth ( + 【 with dx=0 must continue to warn'
    );

    // Monotonic origin violated (dx === 0 or dx < 0) even with fullwidth yakumono
    assert.equal(
      hasOverlapIssue([rawItem('、', 100, em), rawItem('被', 100, em)]),
      true,
      'fullwidth yakumono with dx=0 must warn'
    );
    assert.equal(
      hasOverlapIssue([rawItem('、', 100, em), rawItem('「', 99, em)]),
      true,
      'negative dx must warn'
    );

    // Excess overlap beyond yakumono margin + 0.05em
    assert.equal(
      hasOverlapIssue([rawItem('、', 100, em), rawItem('被', 100 + 0.3 * em, em)]),
      true,
      'single yakumono with 0.7em overlap (>0.55em) must warn'
    );
    assert.equal(
      hasOverlapIssue([rawItem('あ、', 100, 2 * em), rawItem('「い', 100 + 0.8 * em, 2 * em)]),
      true,
      'double yakumono with 1.2em overlap (>1.05em) must warn'
    );

    // Non-yakumono ordinary kanji overlap
    assert.equal(
      hasOverlapIssue([rawItem('甲', 100, em), rawItem('乙', 100 + 0.6 * em, em)]),
      true,
      'kanji-kanji 0.4em overlap must warn'
    );

    // Narrow halfwidth comma (< 0.85em single char) must warn
    assert.equal(
      hasOverlapIssue([rawItem(',', 100, 6), rawItem('「', 101, em)]),
      true,
      'narrow halfwidth comma single-char item must warn'
    );
  });
});
