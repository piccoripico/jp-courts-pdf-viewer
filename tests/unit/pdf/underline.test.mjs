import { describe } from 'node:test';
import * as _m0 from 'node:test';
import * as _m1 from 'node:assert/strict';
import * as _m2 from '../../../extension/js/layout/core.js';

describe('Underline row extent proof', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const { makePage } = _m2;
  const item=(text,x=40,width=20)=>({text,x,y:40,width,height:10,dir:'ltr',hasEOL:false,transform:[10,0,0,10,x,40]});
  const glyph=(text,x0,x1=x0+10,y=40)=>({text,x0,x1,y,operator:2,index:x0});
  const normal=[glyph('　',30),glyph('甲',40),glyph('乙',50)];
  const W=360,H=360,scale=3;
  function run({items=[item('甲乙')],glyphs=normal,from=30,to=60}={}){
   const data=new Uint8ClampedArray(W*H*4).fill(255);
   for(let x=from*scale;x<to*scale;x++)for(let k=0;k<3;k++)data[(123*W+x)*4+k]=0;
   const raster={data,width:W,height:H,scale};
   return makePage(1,W/scale,H/scale,items,raster,[{x0:from,x1:to,y0:41,y1:41+1/3}],new Map(),[],()=>glyphs);
  }
  function success(result,text='甲乙'){assert.equal(result.lines[0].parts.map(p=>p.text).join(''),text);assert.equal(result.lines[0].parts.filter(p=>p.underline).map(p=>p.text).join(''),text);assert.ok(!result.issues.some(x=>x.includes('文字範囲外')));}
  function refused(result){assert.ok(result.lines[0].parts.every(p=>!p.underline));assert.ok(result.issues.some(x=>x.includes('文字範囲外')));}
  test('original printed leading space proves complete underlined row',()=>success(run()));
  test('original printed trailing space proves complete underlined row',()=>success(run({glyphs:[...normal.slice(1),glyph(' ',60)],from:40,to:70})));
  test('every distinct extracted item is bound to original glyph coordinates',()=>success(run({items:[item('甲',40,10),item('乙',50,10)]})));
  test('both printed ends are independently bound',()=>success(run({glyphs:[...normal,glyph('　',60)],to:70})));
  for(const [name,options] of [
   ['missing coordinate proof',{glyphs:null}],['nonspace extension',{glyphs:[glyph('丙',30),...normal.slice(1)]}],['unsupported whitespace',{glyphs:[glyph('\u00a0',30),...normal.slice(1)]}],['different original character',{glyphs:[normal[0],glyph('丙',40),normal[2]]}],['gap in source extent',{glyphs:[glyph('　',30,39),...normal.slice(1)]}],['overlapping glyphs',{glyphs:[glyph('　',30,41),...normal.slice(1)]}],['different item boundary',{items:[item('甲',40,9),item('乙',50,10)]}],['band not full original row',{to:55}],['other baseline whitespace',{glyphs:[glyph('　',30,40,41),...normal.slice(1)]}],['outside glyph not represented in band',{glyphs:[glyph('　',20),...normal]}]
  ])test('refuse '+name,()=>refused(run(options)));
  test('original in-range underline rule unchanged without source evidence',()=>success(run({glyphs:null,from:40})));
});

describe('Underline glyph boundaries and variation selectors', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const { makePage } = _m2;
  const item=(text='A甲B乙',x=40,width=32)=>({text,x,y:40,width,height:10,dir:'ltr',hasEOL:false,transform:[10,0,0,10,x,40]});
  const glyph=(text,x0,x1,y=40)=>({text,x0,x1,y,operator:2,index:x0});
  const row=[glyph('A',40,46),glyph('甲',46,56),glyph('B',56,62),glyph('乙',62,72)];
  const W=360,H=360,scale=3;
  function run({items=[item()],glyphs=row,from=46,to=62,paint=true}={}){
   const data=new Uint8ClampedArray(W*H*4).fill(255);
   if(paint)for(let x=Math.round(from*scale);x<Math.round(to*scale);x++)for(let k=0;k<3;k++)data[(123*W+x)*4+k]=0;
   return makePage(1,W/scale,H/scale,items,{data,width:W,height:H,scale},[{x0:from,x1:to,y0:41,y1:41+1/3}],new Map(),[],()=>glyphs);
  }
  const marked=p=>p.lines[0].parts.filter(x=>x.underline).map(x=>[x.text,x.item,x.start,x.end]);
  test('mixed width original glyphs establish exact partial range',()=>{const p=run();assert.deepEqual(marked(p),[['甲B',0,1,3]]);assert.equal(p.issues.length,0);});
  test('one partial mixed width item followed by a complete item',()=>{const p=run({items:[item('A甲B',40,22),item('乙',62,10)],to:72});assert.deepEqual(marked(p),[['甲B',0,1,3],['乙',1,0,1]]);assert.equal(p.issues.length,0);});
  test('whole glyph includes supplied variation selector without split',()=>{const p=run({items:[item('A甲\u{E0100}B乙')],glyphs:[row[0],{...row[1],text:'甲\u{E0100}'},...row.slice(2)]});assert.deepEqual(marked(p),[['甲\u{E0100}B',0,1,5]]);assert.equal(p.issues.length,0);});
  for(const [name,options] of [
   ['absent proof',{glyphs:null}],['mismatched original text',{glyphs:[row[0],{...row[1],text:'丙'},...row.slice(2)]}],['different item end',{items:[item('A甲B乙',40,33)]}],['overlap',{glyphs:[row[0],{...row[1],x0:45},...row.slice(2)]}],['missing original glyph',{glyphs:[row[0],...row.slice(2)]}],['partial glyph boundary',{from:48}],['wrong baseline',{glyphs:row.map(g=>({...g,y:39}))}],['extra nonwhite outside row',{glyphs:[glyph('丙',30,40),...row]}],['unconfirmed pixels',{paint:false}],['vertical item',{items:[{...item(),dir:'ttb'}]}],['nonhorizontal matrix',{items:[{...item(),transform:[10,1,0,10,40,40]}]}]
  ])test('no speculative underline: '+name,()=>{const p=run(options);assert.deepEqual(marked(p),[]);assert.ok(p.issues.some(x=>x.includes('下線')));});
});

describe('Underline across restored and literal spaces', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const { makePage,documentBlocks,documentItems,html,markdown } = _m2;
  const item=(text,x,width,y=40)=>({text,x,y,width,height:10,dir:'ltr',hasEOL:false,transform:[10,0,0,10,x,y]});
  const W=360,H=360,scale=3;
  function run(items,bounds=[[40,70]],paint=true){
   const data=new Uint8ClampedArray(W*H*4).fill(255),bands=bounds.map(([x0,x1])=>({x0,x1,y0:41,y1:41+1/3}));
   if(paint)for(const [a,b] of bounds)for(let x=Math.round(a*scale);x<Math.round(b*scale);x++)for(let k=0;k<3;k++)data[(123*W+x)*4+k]=0;
   return makePage(1,W/scale,H/scale,items,{data,width:W,height:H,scale},bands);
  }
  const marks=p=>p.lines.flatMap(l=>l.parts).filter(p=>p.underline).map(p=>p.text).join('');
  const markedSpace=p=>p.lines.flatMap(l=>l.parts).filter(p=>p.underline&&!p.text.trim()).map(p=>p.text).join('');
  const explicit=[item('甲',40,10),item(' ',50,10),item('乙',60,10)];
  const implicit=[explicit[0],explicit[2]];
  test('continuous original underline includes explicit restored space',()=>{const p=run(explicit);assert.equal(marks(p),'甲　乙');assert.equal(markedSpace(p),'　');});
  test('continuous original underline includes implicit geometric gap',()=>assert.equal(marks(run(implicit)),'甲　乙'));
  test('continuous original underline includes half-em space',()=>assert.equal(marks(run([item('甲',40,10),item(' ',50,5),item('乙',55,10)],[[40,65]])),'甲 乙'));
  test('continuous original underline includes contiguous space parts',()=>assert.equal(marks(run([item('甲',40,10),item(' ',50,5),item(' ',55,5),item('乙',60,10)])),'甲  乙'));
  test('separate bands never bridge whitespace',()=>{const p=run(explicit,[[40,50],[60,70]]);assert.equal(marks(p),'甲乙');assert.equal(markedSpace(p),'');});
  test('band stops inside whitespace',()=>assert.equal(markedSpace(run(explicit,[[40,55]])),''));
  test('band starts inside whitespace',()=>assert.equal(markedSpace(run(explicit,[[55,70]])),''));
  test('band covers gap but not both neighboring characters',()=>assert.equal(markedSpace(run(explicit,[[50,60]])),''));
  test('unpainted path does not add underline',()=>assert.equal(marks(run(explicit,[[40,70]],false)),''));
  test('unknown space width and noncontiguous coordinates not asserted',()=>assert.equal(markedSpace(run([item('甲',40,10),item(' ',50,6),item('乙',60,10)])),''));
  test('line-leading and trailing spaces not marked',()=>assert.equal(markedSpace(run([item(' ',30,10),item('甲',40,10),item(' ',50,10)],[[30,60]])),''));
  test('same underlying raw space keeps underline in all settings',()=>{const p=run(explicit);for(const leading of [false,true])for(const internal of [false,true])for(const paragraph of [false,true]){const pages=structuredClone([p]);const blocks=documentBlocks(pages,new Map(),{leading,internal,paragraph});const items=documentItems(blocks,pages);const s=internal?'甲　乙':'甲 乙';assert.ok(html(items).includes('<u>'+s+'</u>'));assert.ok(markdown(items).includes('<u>'+s+'</u>'));}});
  test('space at a different original baseline is not proved by adjacent text',()=>assert.equal(markedSpace(run([item('甲',40,10),item(' ',50,10,40.3),item('乙',60,10)])),''));
});

describe('Underline on leading whitespace runs', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const { documentBlocks,documentItems,html,markdown } = _m2;
  const W='\u3000',long='長い文章の続きを確認するために本文を記載している。';
  const row=(text,x0,y,x1=x0+Array.from(text).length*10,kind='body')=>({x0,x1,y,height:10,kind,bands:[],parts:[{text,underline:false,origin:'extracted',item:0,start:0,end:text.length,page:0,line:0}]});
  const page=(number,lines,extra={})=>({number,width:400,height:500,raw:[],paths:[],issues:[],lines:lines.map((l,i)=>({...l,parts:l.parts.map(p=>({...p,page:number,line:i+1,item:i}))})),...extra});
  const head=()=>page(1,[row('事件番号',20,20),row('言渡日',20,40),row('判　決',185,60,215),row('主　文',185,80,215,'heading'),row('１　請求。',30,100),row('理由',190,120,210,'heading'),row('第１　事案',20,140)]);
  function fixture(change={}){
   const p=page(2,[row('前の文章。',20,20,100),row(long,30,40,360),row('次の文章。',20,60,100),row('別の文章。',20,80,120)],change.page??{});
   const line=p.lines[1];line.parts[0].underline=change.marked??true;line.bands=change.bands??[{x0:20,x1:360,y0:41,y1:41.3}];
   const run=change.run===null?null:change.run??{x0:20,x1:30,advances:[10]};
   return {pages:[head(),p],runs:new Map([[2,new Map(run?[[2,run]]:[])]])};
  }
  const settings=Array.from({length:8},(_,i)=>({leading:!!(i&1),internal:!!(i&2),paragraph:!!(i&4)}));
  const parts=(b)=>b.flatMap(b=>b.parts.filter(p=>p.page===2&&p.line===2));
  for(const opt of settings)test('proved printed leading underline '+JSON.stringify(opt),()=>{
   const {pages,runs}=fixture();const physical=structuredClone(pages[1].lines),b=documentBlocks(pages,new Map(),opt,runs),ps=parts(b);
   assert.deepEqual(ps.map(p=>[p.text,p.underline]),opt.leading?[[W,true],[long,true]]:[[long,true]]);
   assert.deepEqual(pages[1].lines,physical);assert.ok(html(documentItems(b,pages)).includes('<u>'+(opt.leading?W:'')+long+'</u>'));assert.ok(markdown(documentItems(b,pages)).includes('<u>'+(opt.leading?W:'')+long+'</u>'));
  });
  for(const [name,change] of [
   ['missing run',{run:null}],['run not aligned to indent',{run:{x0:25,x1:30,advances:[5]}}],['invalid run advance',{run:{x0:20,x1:30,advances:[7]}}],['band starts within indent',{bands:[{x0:25,x1:360,y0:41,y1:41.3}]}],['band ends inside body',{bands:[{x0:20,x1:350,y0:41,y1:41.3}]}],['separate bands',{bands:[{x0:20,x1:70,y0:41,y1:41.3},{x0:80,x1:360,y0:41,y1:41.3}]}],['unmarked body',{marked:false}],['unknown page',{page:{issues:['複数段・表の可能性: 読み順未解決']}}],['image page',{page:{image:{width:1,height:1,dataUrl:'data:image/png;base64,AA=='},issues:['画像描画を含むページ']}}]
  ])test('do not assert '+name,()=>{const {pages,runs}=fixture(change),b=documentBlocks(pages,new Map(),undefined,runs);assert.ok(parts(b).filter(p=>p.origin==='geometry').every(p=>!p.underline));});
});
