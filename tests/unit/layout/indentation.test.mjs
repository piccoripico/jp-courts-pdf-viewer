import { describe } from 'node:test';
import * as _m0 from 'node:test';
import * as _m1 from 'node:assert/strict';
import * as _m2 from '../../../extension/js/layout/core.js';
import * as _m3 from '../../../extension/js/pdf/source-glyphs.js';
import * as _m4 from 'node:fs';

describe('Measured fullwidth font advance and indentation', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const { makePage,documentBlocks } = _m2;
  const W='\u3000';
  const raw=(text,x,y,fontName='f',height=10)=>({text,x,y,width:text.length*height,height,dir:'ltr',hasEOL:true,transform:[height,0,0,height,x,y],fontName});
  const page=items=>makePage(1,400,500,items,{data:new Uint8ClampedArray(1200*1500*4).fill(255),width:1200,height:1500,scale:3},[]);
  const blocks=(p,widths)=>documentBlocks([p],widths).map(b=>b.parts.map(t=>t.text).join(''));
  const widths=new Map([['f',664],['g',1000]]);
  test('source proportional fullwidth advance applies to ordinary and deep numbered geometry',()=>{
   const p=page([raw('第１　事案',20,20),raw('１　理由',33.28,40),raw('ア　検討',73.12,60),raw('イ　結論',73.12,80),raw('第２　判断',20,100)]);
   assert.deepEqual(blocks(p,widths),['第１　事案',W.repeat(2)+'１　理由',W.repeat(8)+'ア　検討',W.repeat(8)+'イ　結論','第２　判断']);
   assert.deepEqual(p.issues,[]);
  });
  test('the actual leading font and horizontal scale determine the unit independently per row',()=>{
   const p=page([raw('第１　事案',20,20),raw('１　理由',33.28,40),raw('２　判断',40,60,'g'),raw('３　結論',39.92,85,'f',15),raw('第２　判断',20,120)]);
   assert.deepEqual(blocks(p,widths),['第１　事案',W.repeat(2)+'１　理由',W.repeat(2)+'２　判断',W.repeat(2)+'３　結論','第２　判断']);
  });
  test('explicit leading whitespace and internal literal whitespace do not use the geometry conversion',()=>{
   const p=page([raw('第１　事案',20,20),raw(W+'１　理由',33.28,40),raw('２ 判断',33.28,60)]);
   assert.deepEqual(blocks(p,widths),['第１　事案',W+'１　理由',W.repeat(2)+'２ 判断']);
  });
  test('an unobserved font retains nominal geometry; conflicting source widths are not guessed',()=>{
   const p=page([raw('第１　事案',20,20),raw('１　理由',40,40,'unknown'),raw('２　判断',40,60)]);
   assert.deepEqual(blocks(p,new Map([['f',null]])),['第１　事案',W.repeat(2)+'１　理由','２　判断']);
   assert.ok(p.issues.some(t=>t.includes('字下げ')));
  });
  test('quantized half-unit placement uses measured unit via Option 1 without dead-zone rejection',()=>{
   const p=page([raw('第１　事案',20,20),raw('ア　理由',20+6.64*8.25,40)]);
   assert.deepEqual(blocks(p,widths),['第１　事案',W.repeat(8)+' ア　理由']);
  });
  test('the existing integer-unit disposition alignment uses the measured advance',()=>{
   const p=page([raw('主文',140,20),raw('請求を棄却する。',59.84,40),raw('理由',140,60),raw('本文の理由',20,80)]);
   assert.deepEqual(blocks(p,widths),['主文',W.repeat(6)+'請求を棄却する。','理由','本文の理由']);
  });
  const ops=Object.fromEntries(['setFont','showText','save','restore','paintFormXObjectBegin','paintFormXObjectEnd','setGState','beginGroup','endGroup','beginAnnotation','endAnnotation'].map((n,i)=>[n,i+1]));
  const list=(...entries)=>({fnArray:entries.map(([n])=>ops[n]),argsArray:entries.map(([,args])=>args)});
  const glyph=(width,unicode=W)=>({unicode,width,isRotated:false});
  const font=()=>({fontMatrix:[.001,0,0,.001,0,0],vertical:false,isType3Font:false,isInvalidPDFjsFont:false});
  const collect=async (map,operators,lookup=font)=>(await import('../../../extension/js/pdf/glyph-spaces.js')).collectFontSpaceWidths(map,operators,ops,lookup);
  test('measure observed fullwidth source glyphs by original font ID across pages and saved text states',async()=>{
   const map=new Map();await collect(map,list(['setFont',['f',10]],['showText',[[glyph(664),glyph(304,' ')]]],['save',[]],['setFont',['g',12]],['showText',[[glyph(1000)]]],['restore',[]],['showText',[[glyph(664)]]]));
   await collect(map,list(['setFont',['f',15]],['showText',[[glyph(664)]]]));assert.deepEqual([...map],[['f',664],['g',1000]]);
  });
  test('conflicting widths remain unresolved; ASCII space and unobserved glyphs never invent fullwidth metrics',async()=>{
   const map=new Map();await collect(map,list(['setFont',['f',10]],['showText',[[glyph(664)]]]));
   await collect(map,list(['setFont',['f',10]],['showText',[[glyph(670)]]],['setFont',['g',12]],['showText',[[glyph(500,' ')]]]));assert.deepEqual([...map],[['f',null]]);
  });
  test('unsupported font matrices and rotated source glyphs are not measurements',async()=>{
   const map=new Map();await collect(map,list(['setFont',['f',10]],['showText',[[glyph(664)]]]),()=>({...font(),vertical:true}));
   await collect(map,list(['setFont',['g',10]],['showText',[[{...glyph(664),isRotated:true}]]]));assert.deepEqual([...map],[['f',null],['g',null]]);
  });
  test('font changes within graphics state and form scopes do not leak to another source font',async()=>{
   const map=new Map();await collect(map,list(['setFont',['f',10]],['paintFormXObjectBegin',[]],['setGState',[[['Font',['g',10]]]]],['showText',[[glyph(900)]]],['paintFormXObjectEnd',[]],['showText',[[glyph(664)]]]));assert.deepEqual([...map],[['g',900],['f',664]]);
  });

  test('a drawing group restores its font and annotations are not body metric evidence',async()=>{
   const map=new Map();await collect(map,list(['setFont',['f',10]],['beginGroup',[]],['setFont',['g',10]],['showText',[[glyph(1000)]]],['endGroup',[]],['showText',[[glyph(664)]]],['beginAnnotation',[]],['setFont',['annotation',10]],['showText',[[glyph(800)]]],['endAnnotation',[]]));assert.deepEqual([...map],[['g',1000],['f',664]]);
  });
  test('a nonfinite fullwidth glyph width cannot leave a previous measurement certified',async()=>{
   const map=new Map();await collect(map,list(['setFont',['f',10]],['showText',[[glyph(664),glyph(NaN)]]]));assert.deepEqual([...map],[['f',null]]);
  });

  test('an unresolved width does not warn for a signature row at the actual margin',()=>{
   const p=page([raw('理由',140,20),raw('本文を記載する。',20,40),raw('東京地方裁判所',20,60),raw('裁判官　山田太郎',20,80),raw('裁判官　佐藤花子',20,100)]);
   assert.deepEqual(blocks(p,new Map([['f',null]])),['理由','本文を記載する。','東京地方裁判所','裁判官　山田太郎','裁判官　佐藤花子']);assert.deepEqual(p.issues,[]);
  });
});

describe('Source-backed front-matter and disposition indent', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const core = _m2;
  const glyphs = _m3;
  const W='\u3000';
  const r=(text,x,y,width=text.length*12,height=12)=>({text,x,y,width,height,dir:'ltr',hasEOL:false,transform:[height,0,0,height,x,y],fontName:'f'});
  const raster={data:new Uint8ClampedArray(1800*1800*4).fill(255),width:1800,height:1800,scale:3};
  const page=raw=>core.makePage(1,600,600,raw,raster,[]);
  const texts=b=>b.map(x=>x.parts.map(p=>p.text).join(''));
  const layout=(p,runs=new Map(),options=core.defaultRestoration)=>texts(core.documentBlocks([structuredClone(p)],new Map(),options,new Map([[1,runs]])));
  const main=()=>page([r('主文',240,20),r('請求を棄却する。',20+7*12.24,40),r('理由',240,60),r('事案の概要。',20,80)]);
  const run={x0:20,x1:20+7*12.24,advances:Array(7).fill(12.24)};
  test('source-backed disposition uses each effective advance, not accumulated nominal error',()=>{
   const p=main();assert.deepEqual(layout(p,new Map([[2,run]])),['主文',W.repeat(7)+'請求を棄却する。','理由','事案の概要。']);
   assert.deepEqual(layout(p,new Map([[2,run]])),layout(p,new Map([[2,run]])));
   assert.equal(layout(p,new Map([[2,run]]),{...core.defaultRestoration,leading:false})[1],'請求を棄却する。');
  });
  test('a run must start at the body margin, end at the text and have supported individual advances',()=>{
   for(const invalid of [{...run,x0:19},{...run,x1:run.x1-1},{...run,advances:[10,...run.advances.slice(1)]}])assert.equal(layout(main(),new Map([[2,invalid]]))[1],'請求を棄却する。');
   assert.equal(layout(main())[1],'請求を棄却する。');
  });
  const partyRows=()=>[r('事件番号',20,20),r('言渡日',20,40),r('判　決',240,60,36),r('申立人',68,80),r('甲会社',284,80),r('代理人',68,100),r('甲乙',284,100),r('丙丁',284,120),r('主　文',240,140,36),r('請求を棄却する。',20,160),r('理由',240,180),r('事案の概要。',20,200)];
  test('complete repeated front-matter columns restore both label and value-only rows',()=>{
   const p=page(partyRows()),expected=['事件番号','言渡日','判　決',W.repeat(4)+'申立人'+W.repeat(15)+'甲会社',W.repeat(4)+'代理人'+W.repeat(15)+'甲乙',W.repeat(22)+'丙丁','主　文','請求を棄却する。','理由','事案の概要。'];
   assert.deepEqual(layout(p),expected);
   assert.equal(layout(p,new Map(),{...core.defaultRestoration,leading:false})[5],'丙丁');
   assert.ok(p.issues.some(s=>s.includes('複数段')));
  });
  test('incomplete or unsupported front matter is not inferred from a single right-aligned line',()=>{
   const rows=partyRows();rows[7]={...rows[7],x:270};assert.equal(layout(page(rows))[5],'丙丁');
   const single=partyRows();single.splice(5,2);assert.equal(layout(page(single))[4],'丙丁');
   const p=page(partyRows());p.issues.push('画像描画を含むページ');assert.equal(layout(p)[5],'丙丁');
  });
  const opNames=['beginText','endText','setFont','setTextMatrix','setCharSpacing','showText','setLineJoin','setLineCap'];
  const ops=Object.fromEntries(opNames.map((n,i)=>[n,i+1]));
  const opList=(entries)=>({fnArray:entries.map(([n])=>ops[n]),argsArray:entries.map(([,a])=>a)});
  const font=()=>({fontMatrix:[.001,0,0,.001,0,0],vertical:false,isType3Font:false,isInvalidPDFjsFont:false});
  const glyph=(unicode,width,isSpace=false)=>({unicode,width,isSpace,isRotated:false,accent:null});
  const operators=(text='樋\u{E0100}',width=500)=>opList([['setLineCap',[1]],['setLineJoin',[2]],['beginText',[]],['setFont',['f',12]],['setTextMatrix',[[1,0,0,1,20,40]]],['setCharSpacing',[6.24]],['showText',[[...Array.from({length:7},()=>glyph(' ',width,true))]]],['setTextMatrix',[[1,0,0,1,20+7*12.24,40]]],['setCharSpacing',[0]],['showText',[[glyph(text,1000)]]],['endText',[]]]);
  test('original operators supply a uniquely matched run, including an IVS anchor',()=>{
   const p=page([r('樋\u{E0100}',20+7*12.24,40,12)]);
   const runs=glyphs.sourceLayoutEvidence(p,operators(),ops,(x,y)=>[x,y],font).leading;const a=runs.get(1);assert.ok(a);assert.equal(a.advances.length,7);assert.ok(a.advances.every(x=>Math.abs(x-12.24)<1e-8));assert.equal(a.x0,20);assert.equal(a.x1,20+7*12.24);
   assert.equal(glyphs.sourceLayoutEvidence(p,operators('違'),ops,(x,y)=>[x,y],font).leading.size,0);
   assert.equal(glyphs.sourceLayoutEvidence(p,operators('\u{E0100}'),ops,(x,y)=>[x,y],font).leading.size,0);
  });

  test('a blank grid row may separate role groups but not an irregular or value-only transition',()=>{
   const rows=partyRows();
   // Two normal intervals and a double interval immediately before another role.
   rows.splice(5,0,r('別名',284,100));
   for(let i=6;i<rows.length;i++){rows[i]={...rows[i],y:rows[i].y+40};}
   // Original role y100 becomes y140; value y120 becomes y160.
   const a=layout(page(rows));assert.ok(a.some(t=>t===W.repeat(22)+'別名'));assert.ok(a.some(t=>t.startsWith(W.repeat(4)+'代理人')));
   const bad=rows.map((v,i)=>i>=6?{...v,y:v.y+9}:v);assert.ok(!layout(page(bad)).some(t=>t.startsWith(W.repeat(4)+'代理人')));
   const badValue=partyRows().map((v,i)=>i>=7?{...v,y:v.y+20}:v);assert.ok(!layout(page(badValue)).some(t=>t===W.repeat(22)+'丙丁'));
  });
});

describe('Full measured leading placement', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const { documentBlocks } = _m2;
  const W='\u3000',long='長い文章の続きを確認するために本文を記載している';
  const row=(text,x0,y,x1=x0+Array.from(text).length*10,kind='body')=>({x0,x1,y,height:10,kind,bands:[],parts:[{text,underline:false,origin:'extracted',item:0,start:0,end:text.length,page:0,line:0}]});
  const page=(number,lines,extra={})=>({number,width:400,height:500,raw:[],paths:[],issues:[],lines:lines.map((l,i)=>({...l,parts:l.parts.map(p=>({...p,page:number,line:i+1,item:i}))})),...extra});
  const head=()=>page(1,[row('事件番号',20,20),row('言渡日',20,40),row('判　決',185,60,215),row('主　文',185,80,215,'heading'),row('１　請求。',30,100),row('理由',190,120,210,'heading'),row('第１　事案',20,140)]);
  const masks=Array.from({length:8},(_,i)=>({leading:!!(i&1),internal:!!(i&2),paragraph:!!(i&4)}));
  const prefix=(b,p,n)=>b.flatMap(b=>b.parts.filter(v=>v.page===p&&v.line===n&&v.origin==='geometry'&&!('item' in v)&&!v.text.trim()));
  const expected=(text,p,n,x0,x1)=>({text,underline:false,page:p,line:n,origin:'geometry',x0,x1});
  function fixture(x,run,extra={}){
   const p=page(2,[row('ア　'+long,x,40,360),row('続きである。',x+10,60,140),row('イ　次項',x,100,180),row('終わり。',x+10,120,180)],extra);
   return {pages:[head(),p],runs:new Map([[2,new Map([[1,run]])]])};
  }
  const measured=(x,start,pitch=10.5)=>({x0:start,x1:x,advances:[pitch,pitch,pitch]});
  const cases=[['run begins right of origin',62,30.5,W.repeat(4)],['run begins left of origin',46.25,14.75,W.repeat(2)+' '],['run begins at origin',51.5,20,W.repeat(3)]];
  for(const [name,x,start,want] of cases)for(const [mask,opt] of masks.entries())test(`R055 full measured placement: ${name} mask ${mask}`,()=>{
   const {pages,runs}=fixture(x,measured(x,start)),physical=structuredClone(pages[1].lines),b=documentBlocks(pages,new Map(),opt,runs);
   assert.deepEqual(prefix(b,2,1),opt.leading?[expected(want,2,1,20,x)]:[]);
   assert.deepEqual(pages[1].lines,physical);
   assert.ok(!pages[1].issues.includes('行1: 字下げの空白量が未解決'));
  });
  for(const [mask,opt] of masks.entries())test(`R055 full measured span uses Option 1 half-em quantization without nominal fallback mask ${mask}`,()=>{
   const x=54.125,{pages,runs}=fixture(x,measured(x,22.625)),b=documentBlocks(pages,new Map(),opt,runs);
   assert.deepEqual(prefix(b,2,1),opt.leading?[expected(W.repeat(3)+' ',2,1,20,x)]:[]);assert.ok(!pages[1].issues.includes('行1: 字下げの空白量が未解決'));
   const badPages=fixture(x,measured(x,22.625)).pages;badPages[1].raw=[{text:'ア\u3000'+long,x,y:40,width:360-x,height:10,dir:'ltr',hasEOL:false,transform:[10,0,0,10,x,40],fontName:'bad'}];
   const badBlocks=documentBlocks(badPages,new Map([['bad',null]]),opt,runs);
   assert.deepEqual(prefix(badBlocks,2,1),[]);assert.ok(badPages[1].issues.includes('行1: 字下げの空白量が未解決'));
  });
  test('R055 numbered disposition uses measured unit with Option 1 half-em quantization',()=>{
   const p=head();p.lines[4]=page(1,[row('１　請求を棄却する。',60,100,220)]).lines[0];p.lines[4].parts[0].line=5;p.lines[4].parts[0].item=4;
   // 40/10.666...=3.75em; local three measured advances are proved -> quantizes to 4em under Option 1.
   const runs=new Map([[1,new Map([[5,measured(60,28,32/3)]])]]);
   const b=documentBlocks([p],new Map(),masks[7],runs);assert.deepEqual(prefix(b,1,5),[expected(W.repeat(4),1,5,20,60)]);assert.ok(!p.issues.includes('行5: 字下げの空白量が未解決'));
  });
  test('R055 no origin proof does not promote a locally measured run to document placement',()=>{
   const {pages,runs}=fixture(62,measured(62,30.5));pages[0].lines[1].x0=40;const b=documentBlocks(pages,new Map(),masks[7],runs);assert.deepEqual(prefix(b,2,1),[]);
  });
  test('R055 unsupported measured local run does not replace the established geometric unit',()=>{
   const {pages,runs}=fixture(62,{x0:30.5,x1:62,advances:[10.5,10.5,10.5,10.5]}),b=documentBlocks(pages,new Map(),masks[7],runs);assert.deepEqual(prefix(b,2,1),[expected(W.repeat(4),2,1,20,62)]);
  });
  test('R055 absent measured run preserves the ordinary geometry proof',()=>{
   const {pages}=fixture(60,measured(60,28.5)),b=documentBlocks(pages,new Map(),masks[7]);assert.deepEqual(prefix(b,2,1),[expected(W.repeat(4),2,1,20,60)]);
  });
  test('R055 unresolved measured font unit is not replaced by a local pitch',()=>{
   const {pages,runs}=fixture(62,measured(62,30.5));pages[1].raw=pages[1].lines.map(l=>({text:l.parts[0].text,x:l.x0,y:l.y,width:l.x1-l.x0,height:10,dir:'ltr',hasEOL:false,transform:[10,0,0,10,l.x0,l.y],fontName:'body'}));
   const b=documentBlocks(pages,new Map([['body',null]]),masks[7],runs);assert.deepEqual(prefix(b,2,1),[]);assert.ok(pages[1].issues.includes('行1: 字下げの空白量が未解決'));
  });
  test('R055 signature and following appendix retain local layout, not judgment origin',()=>{
   const a=page(2,[row('本文終了。',20,200,140),row('裁判官　甲　乙',160,240,360),row('- 2 -',180,480,220,'footer')]);
   const b=page(3,[row('別紙１',40,40,70),row('計算結果',40,60,80),row('ア　独立項目',60,100,140),row('続きである。',70,120,140)]);
   const runs=new Map([[3,new Map([[3,measured(60,28.5)]])]]);const v=documentBlocks([head(),a,b],new Map(),masks[7],runs);assert.deepEqual(prefix(v,3,3),[expected(W.repeat(2),3,3,40,60)]);
  });
});

describe('Local paragraph leading placement', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const { readFileSync } = _m4;
  const { documentBlocks } = _m2;
  const source=JSON.parse(readFileSync(new URL('../../fixtures/leading-080.json',import.meta.url),'utf8'));
  const masks=Array.from({length:8},(_,i)=>({leading:!!(i&1),internal:!!(i&2),paragraph:!!(i&4)}));
  const targets=[[1,5,106.1,118.1,'　'],[3,16,106.1,118.1,'　'],[4,18,116.66,128.66,'　'],[4,8,106.1,130.1,'　　']];
  function replay(opts,edit=()=>{}){
   const {pages,maps}=structuredClone(source);edit(pages,maps);const physical=pages.map(({raw,lines})=>({raw:structuredClone(raw),lines:structuredClone(lines)}));
   const map=(k,nested=false)=>new Map(nested?maps[k].map(([p,r])=>[p,new Map(r)]):maps[k]);
   const blocks=documentBlocks(pages,map('CPV_SOURCE_FONT_WIDTHS'),opts,map('CPV_SOURCE_LEADING',true),map('CPV_IMAGE_BANDS'),map('CPV_LABEL_COLUMNS',true));
   assert.deepEqual(pages.map(({raw,lines})=>({raw,lines})),physical);return blocks;
  }
  const prefix=(blocks,p,l)=>blocks.flatMap(b=>b.parts).filter(x=>x.page===p&&x.line===l&&x.origin==='geometry'&&x.item===undefined&&!x.text.trim());
  for(const [i,opts] of masks.entries())test('original local paragraph placement mask '+i,()=>{
   const blocks=replay(opts);
   for(const [p,l,x0,x1,text] of targets){
    const parts=prefix(blocks,p,l);assert.equal(parts.length,opts.leading?1:0,`${p}:${l}`);
    if(parts.length){assert.equal(parts[0].text,text);assert.ok(Math.abs(parts[0].x0-x0)<.05);assert.ok(Math.abs(parts[0].x1-x1)<.05);}
   }
  });
  for(const [name,edit] of [
   ['row uncertainty',p=>p[0].issues.push('行5: 文字項目の重複・読み順未解決')],
   ['peer uncertainty',p=>p[0].issues.push('行9: 文字項目の重複・読み順未解決')],
   ['return uncertainty',p=>p[0].issues.push('行6: 文字項目の重複・読み順未解決')],
   ['nonadjacent return',p=>{p[0].lines[5].y+=40;}]
  ])test('do not add local paragraph placement: '+name,()=>{const parts=prefix(replay(masks[7],edit),1,5);assert.equal(parts.length,1);assert.equal(parts[0].text,'　　 ');assert.ok(Math.abs(parts[0].x0-85.104)<.05);});
  test('do not infer a local run from inconsistent original advances',()=>assert.equal(prefix(replay(masks[7],(p,m)=>{const run=m.CPV_SOURCE_LEADING.find(([n])=>n===4)[1].find(([l])=>l===8)[1];run.advances=[12,9];}),4,8).length,0));
});

describe('Front-matter date field layout', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const { readFileSync } = _m4;
  const { documentBlocks } = _m2;
  const source=JSON.parse(readFileSync(new URL('../../fixtures/wrap-079.json',import.meta.url),'utf8'))['92198'];
  const masks=Array.from({length:8},(_,i)=>({leading:!!(i&1),internal:!!(i&2),paragraph:!!(i&4)}));
  const at=(blocks,line)=>blocks.findIndex(b=>b.parts.some(p=>p.page===1&&p.line===line&&p.origin==='extracted'&&/\S/u.test(p.text)));
  function replay(opts,edit=()=>{}){
   const {pages,maps}=structuredClone(source);edit(pages[0]);const raw=structuredClone(pages[0].raw),lines=structuredClone(pages[0].lines);
   const map=(k,nested=false)=>new Map(nested?maps[k].map(([p,r])=>[p,new Map(r)]):maps[k]);
   const blocks=documentBlocks(pages,map('CPV_SOURCE_FONT_WIDTHS'),opts,map('CPV_SOURCE_LEADING',true),map('CPV_IMAGE_BANDS'),map('CPV_LABEL_COLUMNS',true));
   assert.deepEqual(pages[0].raw,raw);assert.deepEqual(pages[0].lines,lines);
   assert.ok([4,5,6].every(l=>at(blocks,l)>=0));return blocks;
  }
  for(const [i,opts] of masks.entries())test('front date field original 92198 physical lines 4–5, mask '+i,()=>{
   const b=replay(opts);assert.equal(at(b,4)===at(b,5),opts.paragraph);assert.notEqual(at(b,5),at(b,6));
  });
  for(const [name,edit] of [
   ['uncertain reading order',p=>p.issues.push('行5: 文字項目の重複・読み順未解決')],
   ['non-date suffix',p=>{const part=p.lines[4].parts.at(-1);part.text='別個の情報';}],
   ['different column',p=>{p.lines[4].x0+=30;}],
   ['no date field label',p=>{p.lines[3].parts[0].text='別個の情報';}],
   ['independent parenthesis',p=>{p.lines[3].parts.at(-1).text+='）';}]
  ])test('front date field preserves '+name,()=>{const b=replay(masks[7],edit);assert.notEqual(at(b,4),at(b,5));});
});

describe('Naming evidence and source glyph matching', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const { makePage,documentBlocks,defaultRestoration } = _m2;
  const raw=(text,x,y,width=Array.from(text).length*10,height=10)=>({text,x,y,width,height,dir:'ltr',hasEOL:false,transform:[height,0,0,height,x,y],fontName:'body'});
  const raster={data:new Uint8ClampedArray(1200*1500*4).fill(255),width:1200,height:1500,scale:3};
  const options=[];for(const leading of [false,true])for(const internal of [false,true])for(const paragraph of [false,true])options.push({leading,internal,paragraph});
  function glyphs(text,y,x=20){return Array.from(text,(t,index)=>{const g={text:t,x0:x,x1:x+(t===' '?5:10),y,operator:y,index};x+=10;return g;});}
  function unresolved(){const p=makePage(1,400,500,[raw('本文終了。',20,20,50),raw('( 裁 判 長 裁 判 官 甲 乙)',20,40,150)],raster,[]);p.lines[1].sourceGlyphs=glyphs('(裁判長裁判官甲乙)',40);for(const g of p.lines[1].sourceGlyphs.slice(7)){g.x0+=10;g.x1+=10;}return p;}
  function matched(){const p=makePage(1,400,500,[raw('本文終了。',20,20,50),raw('( 裁 判 長 裁 判 官 甲 乙 裁 判 官',20,40,300),raw('丙　丁)',25,60,40)],raster,[]);const a=p.lines[1],b=p.lines[2];a.sourceGlyphs=glyphs('(裁判長裁判官 甲乙 裁判官  ',40);b.sourceGlyphs=glyphs('丙 丁)',60,25);a.x1=a.sourceGlyphs.at(-3).x1;b.x1=b.sourceGlyphs.at(-1).x1;return p;}
  const text=b=>b.parts.map(p=>p.text).join('');
  const hasWarning=p=>p.issues.some(x=>x.includes('記名欄')&&x.includes('未解決'));
  for(const opts of options)test('R037 unresolved naming warning independent of '+JSON.stringify(opts),()=>{
   const p=unresolved(),physical=structuredClone(p.lines),r=structuredClone(p.raw);documentBlocks([p],new Map(),opts);assert.ok(hasWarning(p));assert.deepEqual(p.lines,physical);assert.deepEqual(p.raw,r);
  });
  test('R037 matched spaces reference their own line glyph, never a nonwhite raw item',()=>{
   const p=matched();const physical=structuredClone(p.lines),r=structuredClone(p.raw);const b=documentBlocks([p],new Map());assert.equal(text(b[1]),'(裁判長裁判官　甲乙　裁判官　丙　丁)');const s=b.flatMap(x=>x.parts).filter(x=>x.origin==='source-glyph');assert.equal(s.length,4);
   for(const part of s){assert.ok(!('item' in part)&&!('start' in part)&&!('end' in part));const hits=p.lines[part.line-1].sourceGlyphs.filter(g=>g.operator===part.operator&&g.index===part.glyphStart);assert.equal(hits.length,1);const g=hits[0];assert.ok(g.text===' '||g.text==='　');assert.equal(part.glyphEnd,g.index+1);assert.equal(part.x0,g.x0);assert.equal(part.x1,g.x1);}
   assert.ok(!b.flatMap(x=>x.parts).some(x=>x.origin==='glyph'&&p.raw[x.item].text.trim()));assert.deepEqual(p.lines,physical);assert.deepEqual(p.raw,r);assert.ok(!hasWarning(p));
  });
  for(const opts of options)test('R037 matched naming projection '+JSON.stringify(opts),()=>{
   const p=matched(),rawLines=p.lines.map(l=>l.parts.map(t=>t.text).join(''));const b=documentBlocks([p],new Map(),opts);assert.ok(!hasWarning(p));
   if(opts.paragraph){const expected=opts.internal?'(裁判長裁判官　甲乙　裁判官　丙　丁)':rawLines[1]+'　'+rawLines[2];assert.equal(text(b[1]),expected);}
   else {assert.equal(b.length,3);assert.equal(text(b[1]),opts.internal?'(裁判長裁判官　甲乙　裁判官':rawLines[1]);assert.equal(text(b[2]),opts.internal?'丙　丁)':rawLines[2]);}
   for(const part of b.flatMap(x=>x.parts).filter(x=>x.origin==='source-glyph'))assert.ok(!('item' in part));
  });
  test('R037 repeated projection cannot suppress or duplicate unresolved warning',()=>{
   const p=unresolved();const before=structuredClone(p.lines);let issues;for(const opts of [...options,...options.slice().reverse()]){documentBlocks([p],new Map(),opts);assert.ok(hasWarning(p));issues??=[...p.issues];assert.deepEqual(p.issues,issues);assert.deepEqual(p.lines,before);}
  });
  test('R037 invalid source glyph correspondence remains unproved in all modes',()=>{
   for(const opts of options){const p=matched();p.lines[1].sourceGlyphs[1].text='誤';documentBlocks([p],new Map(),opts);assert.ok(hasWarning(p));}
  });
  test('R037 duplicate or invalid operator glyph address is not a unique proof',()=>{
   for(const mutate of [row=>{row[7].index=row[6].index;},row=>{row[7].operator=-1;}]){
    const p=matched();mutate(p.lines[1].sourceGlyphs);const b=documentBlocks([p],new Map());assert.ok(hasWarning(p));assert.ok(!b.flatMap(x=>x.parts).some(t=>t.origin==='source-glyph'&&t.line===2));
   }
  });

  // R050 trial4: directly test the target physical row, not merely a block count.
  const targetParts=blocks=>blocks.flatMap(b=>b.parts).filter(p=>p.page===1&&p.line===3);
  const fallbackLeading=blocks=>targetParts(blocks).filter(p=>p.origin==='geometry'&&p.item===undefined&&p.operator===undefined&&!p.text.trim());
  for(const opts of options)test('R050 proved naming continuation has no fallback leading '+JSON.stringify(opts),()=>{
   const p=matched(),physical=structuredClone(p),rawLines=p.lines.map(l=>l.parts.map(t=>t.text).join(''));
   const b=documentBlocks([p],new Map(),opts),loc=line=>b.findIndex(x=>x.parts.some(t=>t.page===1&&t.line===line&&t.text.trim()));
   assert.ok(loc(2)>=0&&loc(3)>=0);assert.equal(loc(2)===loc(3),opts.paragraph);
   const expected=opts.internal?'丙　丁)':rawLines[2];assert.equal(targetParts(b).map(t=>t.text).join(''),expected);
   assert.deepEqual(fallbackLeading(b),[],'proved continuation is not a new indent');
   const sep=b.flatMap(x=>x.parts).filter(t=>t.line===2&&t.origin==='source-glyph'&&t.operator===40&&t.glyphStart===p.lines[1].sourceGlyphs.length-2);
   assert.equal(sep.length,opts.paragraph?1:0,'source-backed wrap separator only in joined projection');
   if(sep.length){const g=p.lines[1].sourceGlyphs.at(-2);assert.equal(sep[0].x0,g.x0);assert.equal(sep[0].x1,g.x1);assert.equal(sep[0].glyphEnd,g.index+1);assert.equal(sep[0].text,'　');}
   assert.deepEqual(p,physical);assert.ok(!hasWarning(p));
  });
  const unprovedNaming=[
   ['missing glyph evidence',p=>{delete p.lines[2].sourceGlyphs;}],
   ['invalid glyph correspondence',p=>{p.lines[2].sourceGlyphs[0].text='誤';}],
   ['no original separator',p=>{p.lines[1].sourceGlyphs.splice(-2);}],
   ['nonadjacent physical row',p=>{p.lines[2].y+=30;for(const g of p.lines[2].sourceGlyphs)g.y+=30;const item=p.raw.at(-1);item.y+=30;item.transform[5]+=30;}]
  ];
  for(const [label,mutate] of unprovedNaming)test('R050 unproved naming placement stays independent: '+label,()=>{
   for(const opts of options){const p=matched();mutate(p);const physical=structuredClone(p.lines),r=structuredClone(p.raw),b=documentBlocks([p],new Map(),opts);
    const fallback=fallbackLeading(b);assert.equal(fallback.map(x=>x.text).join(''),opts.leading?' ':'','do not suppress independent placement without wrap proof');
    const sep=b.flatMap(x=>x.parts).filter(t=>t.line===2&&t.origin==='source-glyph'&&t.operator===40&&t.glyphStart>=p.lines[1].sourceGlyphs.filter(g=>g.text.trim()).length+2);
    // A genuine inter-row separator cannot survive an unproved continuation.
    assert.ok(!sep.some(t=>t.x0>=p.lines[1].x1));assert.deepEqual(p.lines,physical);assert.deepEqual(p.raw,r);
   }
  });
});

describe('Naming group and page group coordinates', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const { positionedGlyphs,sourceLayoutEvidence } = _m3;
  const { makePage,documentBlocks } = _m2;
  const ops=Object.fromEntries(['save','restore','beginGroup','endGroup','paintFormXObjectBegin','paintFormXObjectEnd','transform','beginText','endText','setFont','setTextMatrix','showText','setGState'].map((n,i)=>[n,i+1]));
  const list=c=>({fnArray:c.map(([name])=>ops[name]),argsArray:c.map(([,args=[]])=>args)});
  const font=()=>({fontMatrix:[.001,0,0,.001,0,0],vertical:false,isType3Font:false,isInvalidPDFjsFont:false});
  const pageSize={width:400,height:500},view=(x,y)=>[x,500-y];
  const group=()=>({matrix:null,bbox:new Float32Array([0,0,400,500]),smask:null,isolated:false,knockout:false,needsIsolation:false,hasSoftMask:false,isGray:false});
  const glyph=(unicode,width=1000)=>({unicode,width,isSpace:unicode===' '});
  const row=(x,y,text)=>[['beginText'],['setFont',['f',10]],['setTextMatrix',[[1,0,0,1,x,y]]],['showText',[Array.from(text,c=>glyph(c))]],['endText']];
  function commands(g=group()) {return [['save'],['beginGroup',[g]],['paintFormXObjectBegin',[null,null]],...row(20,460,'甲 乙'),['paintFormXObjectEnd'],['endGroup',[g]],['restore'],...row(80,440,'丙')];}
  const proof=(c,size=pageSize)=>positionedGlyphs(list(c),ops,view,font,undefined,size);
  test('complete ordinary page group supplies coordinates with exact original operator/glyph addresses',()=>{
   const c=commands(),g=proof(c);assert.ok(g);assert.deepEqual(g.map(x=>[x.text,x.x0,x.x1,x.y,x.operator,x.index]),[['甲',20,30,40,6,0],[' ',30,40,40,6,1],['乙',40,50,40,6,2],['丙',80,90,60,14,0]]);
  });
  for(const [name,alter] of [
   ['partial clip',g=>g.bbox[2]=399],['inverted clip',g=>g.bbox[2]=-1],['nonfinite clip',g=>g.bbox[1]=NaN],['no bbox',g=>g.bbox=null],['matrix',g=>g.matrix=[1,0,0,1,0,0]],['soft mask',g=>g.smask={}],['isolated',g=>g.isolated=true],['knockout',g=>g.knockout=true],['needs isolation',g=>g.needsIsolation=true],['has soft mask',g=>g.hasSoftMask=true],['gray conversion',g=>g.isGray=true],['unproved flag',g=>delete g.knockout]
  ]) test('refuse group with '+name,()=>{const g=group();alter(g);assert.equal(proof(commands(g)),null);});
  test('refuse group without page bounds',()=>assert.equal(positionedGlyphs(list(commands()),ops,view,font),null));
  test('refuse group whose current CTM makes clip smaller than page',()=>assert.equal(proof([['transform',[.5,0,0,.5,0,0]],...commands()]),null));
  test('refuse unmatched group and mismatched end metadata',()=>{const c=commands();c[9]=['endGroup',[{...group(),bbox:[0,0,401,500]}]];assert.equal(proof(c),null);const d=commands();d.splice(9,1);assert.equal(proof(d),null);});
  test('refuse restore across group frame or end group across form frame',()=>{const c=commands();c[8]=['restore'];assert.equal(proof(c),null);const d=commands();d[8]=['endGroup',[group()]];d[9]=['paintFormXObjectEnd'];assert.equal(proof(d),null);});
  test('refuse alpha, nonnormal blend and group inside text object',()=>{for(const args of [[[['ca',.5]]],[[['BM','multiply']]]])assert.equal(proof([['setGState',args],...commands()]),null);assert.equal(proof([['beginText'],...commands(),['endText']]),null);});

  // Independent actual layout model: a fullwidth opening parenthesis with tracking,
  // the next physical row returns to the first role column (not the bracket column).
  const raw=(text,x,y,width,h=10)=>({text,x,y,width,height:h,dir:'ltr',hasEOL:false,transform:[h,0,0,h,x,500-y],fontName:'f'});
  const raster={data:new Uint8ClampedArray(1200*1500*4).fill(255),width:1200,height:1500,scale:3};
  function naming(){
   const a='（裁判長裁判官 甲乙 裁判官 丙丁 裁判官',b='戊 己)',y=40,x=20,bx=31;
   const source=(s,x,y,op,track)=>Array.from(s,(text,index)=>{const g={text,x0:x,x1:x+10,y,operator:op,index};x+=10+track;return g;});
   const first=source(a+' ',x,y,1,1),last=source(b,bx,60,2,0);
   const p=makePage(1,400,500,[raw('本文終了。',20,20,50),raw(a,x,y,first.at(-2).x1-x),raw(b,bx,60,last.at(-1).x1-bx)],raster,[]);
   p.lines[1].sourceGlyphs=first;p.lines[2].sourceGlyphs=last;
   return p;
  }
  const text=b=>b.parts.map(p=>p.text).join('');
  const masks=Array.from({length:8},(_,i)=>({leading:!!(i&1),internal:!!(i&2),paragraph:!!(i&4)}));
  test('proved opening-role column and original trailing separator joins naming only in paragraph ON',()=>{
   for(const opt of masks){const p=naming(),original=structuredClone(p),blocks=documentBlocks([p],new Map(),opt),parts=blocks.flatMap(b=>b.parts),sep=parts.filter(t=>t.origin==='source-glyph'&&t.operator===1&&t.glyphStart===p.lines[1].sourceGlyphs.length-1);assert.equal(sep.length,opt.paragraph?1:0);assert.equal(blocks.length,opt.paragraph?2:3);assert.ok(!parts.some(t=>t.line===3&&t.origin==='geometry'&&t.item===undefined));if(opt.paragraph&&opt.internal)assert.equal(text(blocks[1]),'（裁判長裁判官　甲乙　裁判官　丙丁　裁判官　戊　己)');assert.deepEqual(p,original);}
  });
  for(const [name,alter] of [['no original separator',p=>p.lines[1].sourceGlyphs.pop()],['unproved second row',p=>delete p.lines[2].sourceGlyphs],['wrong return column',p=>{p.lines[2].x0+=12;p.lines[2].x1+=12;for(const g of p.lines[2].sourceGlyphs){g.x0+=12;g.x1+=12;}}],['nonadjacent row',p=>{p.lines[2].y+=30;for(const g of p.lines[2].sourceGlyphs)g.y+=30;}]])test('keep independent physical naming placement: '+name,()=>{const p=naming();alter(p);const b=documentBlocks([p],new Map());assert.match(text(b[1]),/\n/u);});
});
