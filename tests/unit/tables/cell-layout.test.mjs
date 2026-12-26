import { describe } from 'node:test';
import * as _m0 from 'node:test';
import * as _m1 from 'node:assert/strict';
import * as _m2 from '../../../extension/js/layout/core.js';
import * as _m3 from '../../../extension/js/support/navigation.js';
import * as _m4 from '../../../extension/js/pdf/paths.js';
import * as _m5 from '../../../extension/js/tables/table-layout.js';

describe('Cell wrap joining and boundaries', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const { documentItems,html,plainText } = _m2;
  const { buildNavigation,searchNavigation } = _m3;
  const a='位置情報とユーザを誘導するためのコ',b='ンテンツとを関連付けて保持し、';
  function fixture(first=a,next=b,change={}){
   const raw=[{text:first,x:10,y:20,width:160,height:10,dir:'ltr',hasEOL:true,transform:[10,0,0,10,10,20]},{text:next,x:10,y:46,width:140,height:10,dir:'ltr',hasEOL:true,transform:[10,0,0,10,10,46]}];Object.assign(raw[0],change.a);Object.assign(raw[1],change.b);
   const parts=raw.map((r,i)=>({text:r.text,origin:'extracted',page:1,line:i+1,item:i,start:0,end:r.text.length,underline:i===0}));
   const table={xs:[5,180],ys:[5,80],rows:[[[[0],[1]]]],boundarySpaces:[]};
   const page={number:1,width:200,height:100,raw,paths:[],issues:[],lines:raw.map((r,i)=>({kind:'body',parts:[parts[i]],x0:r.x,x1:r.x+r.width,y:r.y,height:r.height,bands:[]})),referenceTables:[table]};return {page,blocks:parts.map(p=>({kind:'paragraph',parts:[p]})),parts};
  }
  const project=(f,on)=>documentItems(f.blocks,[f.page],on);
  test('cell restoration joins only generated breaks, all Parts and underline intact',()=>{
   const f=fixture(),before=JSON.stringify(f),off=project(f,false),on=project(f,true);
   assert.equal(on[0].kind,'table');assert.deepEqual(on[0].rows[0][0].parts,f.parts);assert.equal(off[0].rows[0][0].parts[1].origin,'line-break');assert.equal(JSON.stringify(f),before);
   assert.ok(html(on).includes('<u>'+a+'</u>'+b));assert.ok(plainText(on).includes(a+b));assert.equal(searchNavigation(buildNavigation(on,[f.page]),{property:'statement',text:'コンテ'}).hits.length,1);
  });
  for(const [name,f] of [['sentence',fixture('前の行がここで終わります。')],['list',fixture(a,'（２）　別項')],['indent',fixture(a,'　字下げ')],['short',fixture(a,b,{a:{width:50}})],['offset',fixture(a,b,{b:{x:21}})],['gap',fixture(a,b,{b:{y:60}})],['font',fixture(a,b,{b:{height:12}})]])test('retain '+name,()=>{const on=project(f,true);assert.equal(on[0].kind,'table');assert.equal(on[0].rows[0][0].parts[1].origin,'line-break');});

  test('nonhorizontal raw ownership is not promoted',()=>{const f=fixture(a,b,{b:{dir:'ttb'}});assert.ok(project(f,true).every(i=>i.kind!=='table'));});
  test('complete clock time followed by elapsed duration remains separate',()=>{const f=fixture('同１１時３７分頃','２時間２７分');const on=project(f,true);assert.equal(on[0].rows[0][0].parts[1].origin,'line-break');});
});

describe('Repeated cell first-line wraps', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const { tableFromCells } = _m4;
  const { documentItems } = _m2;
  const { tableWrap,tableCellText } = _m5;
  const long='位置情報とユーザを誘導するためのコ',end='ンテンツとを関連付ける。';
  function fixture(mode='number',change={}){
   const raw=[],rows=[],blocks=[],lines=[];
   const add=(text,x,width,y)=>{const item=raw.length;raw.push({text,x,y,width,height:10,dir:'ltr',hasEOL:false,transform:[10,0,0,10,x,y]});return item;};
   for(let i=0;i<4;i++){
    const y=20+20*i,first=i%2===0,n=i/2+1;
    const x=mode==='number'?10:20,base=mode==='number'?26:10;
    const ids=first?(mode==='number'?[add(`${n}.`,x,10,y),add(' ',x+10,6,y),add(long,base,144,y)]:[add(long,x,150,y)]):[add(end,base,100,y)];
    rows.push(ids);const parts=ids.map(item=>({origin:'extracted',page:1,line:i+1,item,start:0,end:raw[item].text.length,text:raw[item].text,underline:i===0}));blocks.push({kind:'paragraph',parts});lines.push({kind:'body',parts,x0:raw[ids[0]].x,x1:raw[ids.at(-1)].x+raw[ids.at(-1)].width,y,height:10,bands:[]});
   }
   const table={xs:[5,175],ys:[5,90],rows:[[rows]],boundarySpaces:[]};const page={number:1,width:200,height:100,raw,lines,paths:[],issues:[],referenceTables:[table]};
   const text=i=>rows[i].map(k=>raw[k].text).join('');
   return {page,table,rows,blocks,text};
  }
  const wrap=(f,i)=>tableWrap(f.page,f.table,0,0,{rawLine:i,text:f.text(i)},{rawLine:i+1,text:f.text(i+1)});
  for(const mode of ['number','indent'])test(`repeated ${mode} first-line wrap preserves independent starts and Parts`,()=>{
   const f=fixture(mode),snapshot=JSON.stringify(f.page);assert.deepEqual(tableFromCells(f.table.xs,f.table.ys,[{row:0,col:0,rowspan:1,colspan:1}],f.page.raw),f.table);assert.equal(wrap(f,0),true);assert.equal(wrap(f,1),false);assert.equal(wrap(f,2),true);
   const on=documentItems(f.blocks,[f.page],true)[0],off=documentItems(f.blocks,[f.page],false)[0];assert.equal(on.kind,'table');assert.equal(off.kind,'table');
   const text=x=>x.rows[0][0].parts.map(p=>p.text).join('');assert.equal(text(on),f.text(0)+f.text(1)+'\n'+f.text(2)+f.text(3));assert.equal(text(off),[0,1,2,3].map(f.text).join('\n'));
   assert.deepEqual(on.rows[0][0].parts.filter(p=>p.origin!=='line-break'),f.blocks.flatMap(b=>b.parts));assert.equal(JSON.stringify(f.page),snapshot);
   f.table.literalRows=[[[...f.rows.map((_,i)=>({rawLine:i,text:f.text(i),runs:[]}))]]];f.table.marksResolved=true;
   assert.equal(tableCellText(f.page,f.table,0,0,true),text(on));assert.equal(tableCellText(f.page,f.table,0,0,false),text(off));
  });
  for(const mode of ['number','indent'])for(const why of ['not repeated','wrong column','pitch','short first row','font','numbered successor','numbered peer successor','completed peer'])test(`${mode}: do not infer ${why}`,()=>{
   const f=fixture(mode),a=f.page.raw[f.rows[0].at(-1)],b=f.page.raw[f.rows[1][0]],peer=f.page.raw[f.rows[3][0]];
   if(why==='not repeated')f.table.rows[0][0]=f.rows.slice(0,2);
   if(why==='wrong column')peer.x+=5;
   if(why==='pitch')peer.y+=5;
   if(why==='short first row')a.width=50;
   if(why==='font')b.height=12;
   if(why==='numbered successor')b.text='３　別項';
   if(why==='numbered peer successor')peer.text='３　別項';
   if(why==='completed peer')f.page.raw[f.rows[2].at(-1)].text+='。';
   assert.equal(wrap(f,0),false);
  });
});

describe('Single ordinal label cell wraps', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const { documentItems } = _m2;
  const { tableWrap,tableCellText } = _m5;
  const text=['1. ','位置情報とユーザを誘導するためのコ','ンテンツを関連付ける構造と保存情報','との対応を示す。'];
  function fixture(){
   const raw=[],rows=[],blocks=[],lines=[];
   const add=(text,x,width,y)=>{const item=raw.length;raw.push({text,x,y,width,height:10,dir:'ltr',hasEOL:false,transform:[10,0,0,10,x,y]});return item;};
   for(let i=0;i<3;i++){
    const y=20+20*i,ids=i===0?[add('1.',10,10,y),add(' ',20,6,y),add(text[1],26,144,y)]:[add(text[i+1],26,i===1?144:80,y)];
    rows.push(ids);const parts=ids.map(item=>({origin:'extracted',page:1,line:i+1,item,start:0,end:raw[item].text.length,text:raw[item].text,underline:i===0}));blocks.push({kind:'paragraph',parts});lines.push({kind:'body',parts,x0:raw[ids[0]].x,x1:raw[ids.at(-1)].x+raw[ids.at(-1)].width,y,height:10,bands:[]});
   }
   const table={xs:[5,175],ys:[5,90],rows:[[rows]],boundarySpaces:[]},page={number:1,width:200,height:100,raw,lines,paths:[],issues:[],referenceTables:[table]};
   const get=i=>({rawLine:i,text:rows[i].map(k=>raw[k].text).join('')});return {page,table,rows,blocks,get};
  }
  const wraps=f=>tableWrap(f.page,f.table,0,0,f.get(0),f.get(1));
  test('single printed ordinal with two regular aligned continuations proves first wrap',()=>{
   const f=fixture(),before=structuredClone(f.page);assert.equal(wraps(f),true);
   const on=documentItems(f.blocks,[f.page],true)[0],off=documentItems(f.blocks,[f.page],false)[0];assert.equal(on.kind,'table');assert.equal(off.kind,'table');assert.deepEqual(on.rows[0][0].parts,f.blocks.flatMap(b=>b.parts));assert.equal(off.rows[0][0].parts.filter(p=>p.origin==='line-break').length,2);assert.deepEqual(f.page,before);
   f.table.literalRows=[[[...f.rows.map((_,i)=>({...f.get(i),runs:[]}))]]];f.table.marksResolved=true;assert.equal(tableCellText(f.page,f.table,0,0,true),text.join(''));assert.equal(tableCellText(f.page,f.table,0,0,false),[text[0]+text[1],text[2],text[3]].join('\n'));
  });
  for(const [name,mutate] of [
   ['two rows only',f=>f.table.rows[0][0]=f.rows.slice(0,2)],
   ['second continuation column',f=>f.page.raw[4].x+=5],
   ['irregular pitch',f=>f.page.raw[4].y+=3],
   ['short witness',f=>f.page.raw[3].width=90],
   ['short first',f=>f.page.raw[2].width=90],
   ['different height',f=>f.page.raw[4].height=12],
   ['missing literal separator',f=>f.page.raw[1].text='甲'],
   ['first completed',f=>f.page.raw[2].text+='。'],
   ['witness completed',f=>f.page.raw[3].text+='。'],
   ['new item at third row',f=>f.page.raw[4].text='２　別項'],
   ['unresolved Latin boundary',f=>{f.page.raw[3].text+='A';f.page.raw[4].text='BC';}],
   ['different cell',f=>f.table.rows[0]=[f.rows.slice(0,2),f.rows.slice(2)]],
   ['different placement',f=>f.page.raw[3].x+=5],
   ['nonhorizontal witness',f=>f.page.raw[4].dir='ttb'],
  ])test('single label refuses '+name,()=>{const f=fixture();mutate(f);assert.equal(wraps(f),false);});
});
