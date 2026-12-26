import { describe } from 'node:test';
import * as _m0 from 'node:test';
import * as _m1 from 'node:assert/strict';
import * as _m2 from '../../../extension/js/layout/core.js';
import * as _m3 from '../../../extension/js/support/navigation.js';
import * as _m4 from '../../../extension/js/tables/table-series.js';
import * as _m5 from '../../../extension/js/tables/table-glyphs.js';
import * as _m6 from '../../../extension/js/pdf/paths.js';
import * as _m7 from '../../../extension/js/tables/table-proof.js';

describe('Body table grid promotion and Find scoping', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const { documentItems,html,markdown,plainText } = _m2;
  const { buildNavigation,searchNavigation } = _m3;
  const { tablePagePlacements } = _m4;
  function fixture(){
   const raw=(text,x,y,width=8)=>({text,x,y,width,height:5,dir:'ltr',hasEOL:false,transform:[5,0,0,5,x,y]});
   const rawItems=[raw('前文',10,10),raw('甲',15,25),raw('乙',55,25),raw('丙',15,33),raw('丁',15,50),raw('戊',55,50),raw('後文',10,75),raw(' ',30,25,24)];
   const part=(i,line,underline=false)=>({text:rawItems[i].text,origin:'extracted',page:1,line,item:i,start:0,end:rawItems[i].text.length,underline});
   const layout={origin:'geometry',page:1,line:2,text:'　',underline:false,x0:23,x1:55};
   const rows=[[part(0,1)],[part(1,2,true),part(7,2),layout,part(2,2)],[part(3,3)],[part(4,4),part(5,4)],[part(6,5)]];
   const lines=rows.map((parts,i)=>({x0:10,x1:90,y:[10,25,33,50,75][i],height:5,kind:'body',parts,bands:[]}));
   const table={xs:[10,50,90],ys:[15,40,65],rows:[[[[1],[3]],[[2]]],[[[4]],[[5]]]],boundarySpaces:[7]};
   const page={number:1,width:100,height:100,raw:rawItems,lines,paths:[],issues:[],referenceTables:[table]};
   const blocks=rows.map(parts=>({kind:'paragraph',parts}));return {page,table,blocks};
  }
  const projection=({page,blocks})=>documentItems(blocks,[page]);
  const text=p=>p.map(x=>x.text).join('');
  test('R073 A: complete grid replaces only its contiguous raw interval and keeps cell-local text and mark',()=>{
   const f=fixture(),before=JSON.stringify(f),items=projection(f);assert.deepEqual(items.map(x=>x.kind),['paragraph','table','paragraph']);
   assert.equal(text(items[0].parts),'前文');assert.equal(text(items[2].parts),'後文');const t=items[1];
   assert.equal(t.reference,true);assert.deepEqual(t.rows.map(r=>r.map(c=>c&&text(c.parts))),[['甲\n丙','乙'],['丁','戊']]);
   assert.equal(t.rows[0][0].parts[0].underline,true);assert.equal(JSON.stringify(f),before);
   assert.match(html(items),/<table\b/);assert.match(html(items),/<u>甲<\/u>/);assert.match(markdown(items),/<table\b/);assert.match(plainText(items),/"甲\\n丙"\t"乙"/);assert.equal(tablePagePlacements(items,[f.page]).length,0);
  });
  test('R073 A: merged cells retain their spans, covered slots have no second owner; preview remains',()=>{
   const f=fixture();f.table.spans=[{row:1,col:0,rowspan:1,colspan:2}];f.table.rows[1]=[[[4,5]],[]];f.page.tablePreview=true;
   const items=projection(f);assert.equal(items[1].kind,'table');assert.equal(items[1].rows[1][0].colspan,2);assert.equal(items[1].rows[1][1],null);assert.match(html(items),/colspan="2"/);assert.match(plainText(items),/"丁戊"\t""/);
   const placements=tablePagePlacements(items,[f.page]);assert.equal(placements.length,1);assert.equal(placements[0].tables.length,0);assert.equal(placements[0].preview,true);
  });
  for(const [name,alter] of [
   ['missing raw ownership',f=>f.table.rows[0][0]=[[1]]],['duplicate owner',f=>f.table.rows[0][1]=[[2,1]]],['out of bounds span',f=>f.table.spans=[{row:0,col:1,rowspan:1,colspan:2}]],['overlap spans',f=>f.table.spans=[{row:0,col:0,rowspan:2,colspan:1},{row:1,col:0,rowspan:1,colspan:2}]],['unowned outside text in interval',f=>{f.blocks.splice(2,0,f.blocks.pop());}],['marked boundary whitespace',f=>{f.blocks[1].parts[1].underline=true;}],['duplicate projected raw address',f=>{f.blocks[2].parts.push({...f.blocks[2].parts[0]});}],['missing projected raw address',f=>{f.blocks[2].parts=[];}],['raw text changed in projection',f=>{f.blocks[1].parts[0].text='異';}],['overlapping candidate',f=>{f.page.referenceTables.push(structuredClone(f.table));}]
  ])test('R073 A: no promotion with '+name,()=>{const f=fixture();alter(f);const items=projection(f);assert.ok(items.every(i=>i.kind!=='table'));assert.deepEqual(items.flatMap(i=>i.parts),f.blocks.flatMap(b=>b.parts));});
  test('R073 A: Find binds within the original cell and does not concatenate cells',()=>{
   const f=fixture(),items=projection(f);assert.equal(items[1].kind,'table');const nav=buildNavigation(items,[f.page]);
   const found=searchNavigation(nav,{property:'statement',text:'甲丙'});assert.equal(found.mode,'find');assert.equal(found.hits.length,1);assert.deepEqual(found.hits[0].spans,[{item:1,cell:[0,0],start:0,end:3}]);
   assert.equal(searchNavigation(nav,{property:'statement',text:'丙乙'}).hits.length,0);assert.equal(searchNavigation(nav,{property:'statement',text:'甲乙'}).hits.length,0);
   assert.equal(searchNavigation(nav,{property:'statement',text:'前文甲'}).hits.length,0);
  });
});

describe('Table cell literal glyph lines', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const glyphs = _m5;
  const ops=Object.fromEntries(['beginText','endText','setTextMatrix','setFont','setCharSpacing','setWordSpacing','setHScale','setTextRise','setTextRenderingMode','showText','save','restore','transform','paintFormXObjectBegin','paintFormXObjectEnd','setGState','dependency','constructPath','eoClip','setFillRGBColor','setStrokeRGBColor','setLineWidth','paintImageXObject','setLeading'].map((n,i)=>[n,i+1]));
  const list=commands=>({fnArray:commands.map(c=>ops[c[0]]),argsArray:commands.map(c=>c[1]??[])});
  const f={fontMatrix:[.001,0,0,.001,0,0],vertical:false,isType3Font:false,isInvalidPDFjsFont:false};
  const g=(unicode,width=1000)=>({unicode,width,isSpace:unicode===' '});
  const matrix=(x,y)=>['setTextMatrix',[[1,0,0,1,x,y]]];
  const text=(x,y,items)=>[['beginText'],matrix(x,y),['showText',[items]],['endText']];
  const r=(text,x,y,width=10)=>({text,x,y,width,height:10,dir:'ltr',hasEOL:false,transform:[10,0,0,10,x,y],fontName:'f'});
  const table=(rows)=>({xs:[0,100,200],ys:[0,50],rows:[rows],boundarySpaces:[]});
  const proof=(raw,t,commands,lookup=()=>f)=>glyphs.tableGlyphLines(t,raw,list([['setFont',['f',10]],...commands]),ops,(x,y)=>[x,y],lookup);
  test('literal glyph lines distinguish TJ layout gaps from literal and terminal spaces; raw remains unchanged',()=>{
   const raw=[r('A B',10,20,24),r('C D',110,20,25)];const t=table([[[0]],[[1]]]);
   const a=proof(raw,t,[...text(10,20,[g('A'),-400,g('B')]),...text(110,20,[g('C'),g(' ',500),g('D')]),...text(135,20,[g(' ',500)])]);
   assert.deepEqual(a[0][0][0].text,'AB');assert.equal(a[0][1][0].text,'C D ');
   assert.deepEqual(a[0][1][0].runs,[{operator:7,start:0,end:3},{operator:11,start:0,end:1}]);assert.equal(raw[0].text,'A B');
  });
  test('absolute glyph coordinates apply text state, nested transform and restoration; preserve empty cells',()=>{
   const raw=[r('甲',20,20),r('乙',110,20)];const t=table([[[0]],[[1]]]);
   const a=proof(raw,t,[['save'],['transform',[1,0,0,1,10,0]],...text(10,20,[g('甲')]),['restore'],...text(110,20,[g('乙')])]);
   assert.equal(a[0][0][0].text,'甲');assert.equal(a[0][1][0].text,'乙');
   assert.deepEqual(proof([raw[0]],table([[[0]],[]]),text(20,20,[g('甲')]))[0][1],[]);
  });
  test('reject content, position, boundary and unmatched nonwhite row without declaring literal lines',()=>{
   const raw=[r('甲',10,20)];const t=table([[[0]],[]]);
   assert.equal(proof(raw,t,text(10,20,[g('乙')])),null);
   assert.equal(proof(raw,t,text(12,20,[g('甲')])),null);
   assert.equal(proof(raw,t,[...text(10,20,[g('甲')]),...text(99,20,[g(' ',500)])]),null);
   assert.equal(proof(raw,t,[...text(10,20,[g('甲')]),...text(20,35,[g('乙')])]),null);
  });
  test('reject unsupported font, invisible rendering and unknown text operations',()=>{
   const raw=[r('甲',10,20)];const t=table([[[0]],[]]);
   assert.equal(proof(raw,t,text(10,20,[g('甲')]),()=>({...f,vertical:true})),null);
   assert.equal(proof(raw,t,[['setTextRenderingMode',[3]],...text(10,20,[g('甲')])]),null);
   assert.equal(proof(raw,t,[['unknown'],...text(10,20,[g('甲')])]),null);
  });

  test('unrounded baseline correspondence is unique across half-point rounding boundary',()=>{
   const raw=[r('甲',10,20.25001)];const t=table([[[0]],[]]);
   const a=proof(raw,t,text(10,20.24999,[g('甲')]));assert.equal(a[0][0][0].text,'甲');assert.equal(a[0][0][0].rawLine,0);
   assert.equal(proof(raw,t,text(10,20.10,[g('甲')])),null);
   const ambiguous=[r('甲',10,20.24999),r('乙',10,20.25001)];assert.equal(proof(ambiguous,table([[[0],[1]],[]]),[...text(10,20.24999,[g('甲')]),...text(10,20.25001,[g('乙')])]),null);
  });
  test('explicit source-only whitespace row has provenance and is not silently dropped or assigned to a text row',()=>{
   const raw=[r('甲',10,20)];const t=table([[[0]],[]]);
   const a=proof(raw,t,[...text(10,20,[g('甲')]),...text(20,35,[g(' ',500)])]);
   assert.deepEqual(a[0][0].map(l=>[l.y,l.rawLine,l.text]),[[20,0,'甲'],[35,null,' ']]);
   assert.deepEqual(a[0][0][1].runs,[{operator:7,start:0,end:1}]);
   assert.equal(raw.length,1);
  });
});

describe('Multi-page physical table series grouping', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const group=async pages=>(await import('../../../extension/js/tables/table-series.js')).groupPhysicalTables(pages);
  const row=(a,b)=>[[{y:15,rawLine:0,text:a,runs:[{operator:0,start:0,end:1}]}],[{y:15,rawLine:0,text:b,runs:[{operator:1,start:0,end:1}]}]];
  const page=(n,extra={})=>({number:n,width:100,height:120,raw:[{text:'A ',y:15},{text:'B',y:15},{text:'x',y:35},{text:String(n),y:110}],lines:[{kind:'footer',parts:[{origin:'extracted',item:3,text:String(n)}]}],issues:['grid'],physicalTables:[{xs:[10,30,90],ys:[10,20,50],rows:[[[[0]],[[1]]],[[[2]],[]]],boundarySpaces:[],literalRows:[row('A ','B'),[[{y:35,rawLine:0,text:'x',runs:[{operator:2,start:0,end:1}]}],[]]]}],...extra});
  const numbers=groups=>groups.map(g=>g.map(r=>r.page.number));
  test('continuous physically equivalent tables are grouped by reference without dropping repeated headers or mutating pages',async()=>{
   const a=page(23),b=page(24),c=page(25);const pages=[a,b,c];const before=JSON.stringify(pages);const result=await group(pages);
   assert.deepEqual(numbers(result),[[23,24,25]]);assert.equal(result[0][1].page,b);assert.equal(result[0][1].table,b.physicalTables[0]);assert.equal(JSON.stringify(pages),before);assert.equal(result[0][2].table.literalRows[0][0][0].text,'A ');
  });
  test('gaps, changed header whitespace, changed column or header row boundaries separate groups',async()=>{
   const a=page(1),b=page(3),c=page(4),d=page(5),e=page(6);
   c.physicalTables[0].literalRows[0]=row('A','B');d.physicalTables[0].literalRows[0]=row('A','B');d.physicalTables[0].xs[1]+=.1;e.physicalTables[0].literalRows[0]=row('A','B');e.physicalTables[0].xs[1]+=.1;e.physicalTables[0].ys[1]+=.1;
   assert.deepEqual(numbers(await group([a,b,c,d,e])),[[1],[3],[4],[5],[6]]);
  });
  test('table dimensions are compared to first page, not accumulated tolerance',async()=>{
   const a=page(1),b=page(2),c=page(3);b.physicalTables[0].xs[1]+=.03;c.physicalTables[0].xs[1]+=.06;
   assert.deepEqual(numbers(await group([a,b,c])),[[1,2],[3]]);
  });
  test('nonblank intervening raw text or unconfirmed footer prevents grouping; outside text on nonjoining sides is retained',async()=>{
   const a=page(1),b=page(2);a.raw.push({text:'intro',y:5});b.raw.push({text:'tail',y:60});
   assert.deepEqual(numbers(await group([a,b])),[[1,2]]);
   a.raw.push({text:'between',y:55});assert.deepEqual(numbers(await group([a,b])),[[1],[2]]);a.raw.pop();
   b.raw.push({text:'before',y:6});assert.deepEqual(numbers(await group([a,b])),[[1],[2]]);b.raw.pop();
   a.lines=[];assert.deepEqual(numbers(await group([a,b])),[[1],[2]]);
  });
  test('unproved or multiple tables and blank first cells remain separate, never disappear',async()=>{
   const a=page(1),b=page(2),c=page(3),d=page(4);delete b.physicalTables[0].literalRows;c.physicalTables.push(structuredClone(c.physicalTables[0]));d.physicalTables[0].literalRows[0]=row(' ','B');
   const result=await group([a,b,c,d]);assert.deepEqual(numbers(result),[[1],[2],[3],[3],[4]]);assert.equal(result[3][0].table,c.physicalTables[1]);
  });
  test('empty input, intervening page without table, and unequal page sizes preserve isolated table references',async()=>{
   assert.deepEqual(await group([]),[]);const a=page(1),b=page(2,{physicalTables:[]}),c=page(3),d=page(4,{width:101});
   assert.deepEqual(numbers(await group([a,b,c,d])),[[1],[3],[4]]);
  });
});

describe('Chronological reference table continuity', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const { documentItems } = _m2;
  const series = _m4;
  function fixture(n,date,extra=''){
   const raw=[{text:date,x:15,y:25,width:30,height:5,dir:'ltr',hasEOL:true,transform:[5,0,0,5,15,25]},{text:'本文',x:60,y:25,width:10,height:5,dir:'ltr',hasEOL:true,transform:[5,0,0,5,60,25]},{text:String(n+2),x:95,y:195,width:10,height:5,dir:'ltr',hasEOL:true,transform:[5,0,0,5,95,195]}];if(extra)raw.push({...raw[1],text:extra,y:120});
   const parts=raw.map((r,i)=>({text:r.text,origin:'extracted',item:i,start:0,end:r.text.length,underline:false,page:n,line:i+1}));
   const table={xs:[10,50,100],ys:[10,100],rows:[[[[0]],[[1]]]],boundarySpaces:[]};
   const page={number:n,width:200,height:200,raw,lines:raw.map((r,i)=>({kind:i===2?'footer':'body',parts:[parts[i]],x0:r.x,x1:r.x+r.width,y:r.y,height:r.height,bands:[]})),paths:[],issues:[],referenceTables:[table]};return {page,blocks:parts.filter((_,i)=>i!==2).map(p=>({kind:'paragraph',parts:[p]}))};
  }
  const project=fs=>documentItems(fs.flatMap(f=>f.blocks),fs.map(f=>f.page),true).filter(i=>i.kind==='table');
  test('chronological reference table continues across consecutive dates without merging cells or pages',()=>{const fs=[fixture(1,'1月31日'),fixture(2,'2月1日'),fixture(3,'2月2日')];const before=JSON.stringify(fs);const items=project(fs);assert.equal(items.length,3);assert.deepEqual(items.map(i=>i.series),[[1,3],[1,3],[1,3]]);assert.equal(JSON.stringify(fs),before);});
  test('reference borders alone, date gap, intervening prose, and unproved footer are not continuity',()=>{for(const fs of [[fixture(1,'甲'),fixture(2,'乙')],[fixture(1,'1月1日'),fixture(2,'1月3日')],[fixture(1,'1月1日','別記'),fixture(2,'1月2日')]])assert.ok(project(fs).every(i=>!i.series));const a=fixture(1,'1月1日'),b=fixture(2,'1月2日');a.page.lines[2].kind='body';assert.ok(project([a,b]).every(i=>!i.series));});
});

describe('Partial and unresolved table previews', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const paths = _m6;
  const { tablePagePlacements } = _m4;
  const h=(axis,start=10,end=90)=>({horizontal:true,axis,start,end});
  const v=(axis,start=10,end=50)=>({horizontal:false,axis,start,end});
  const table={xs:[10,50,90],ys:[10,30,50],rows:[[[],[]],[[],[]]],boundarySpaces:[]};
  const complete=[h(10),h(30),h(50),v(10),v(50),v(90)];
  const insufficient=[h(70),h(90,50,90),h(110),v(10,70,110),v(50,90,110),v(90,70,110)];
  // Complete crossing witness between outer horizontal rails; the interior
  // horizontal rail does not cover the left column. Not a complete regular grid.
  const second=[h(70),h(90,50,90),h(110),v(10,70,110),v(50,70,110),v(90,70,110)];
  test('R064 a separate unresolved ruled region retains a preview beside a recovered table',()=>{
   assert.equal(paths.hasUnrepresentedGrid([...complete,...second],[table]),true);
   const pages=[{number:1,raw:[],lines:[],issues:[],physicalTables:[table],tablePreview:true}];
   const p=tablePagePlacements([],pages);assert.equal(p.length,1);assert.equal(p[0].preview,true);assert.equal(p[0].tables[0].reference.table,table);
  });
  test('R064 represented rails, including the existing contact envelope, need no additional preview',()=>{
   assert.equal(paths.hasUnrepresentedGrid([...complete,h(9.6),v(9.6)],[table]),false);
  });
  test('R064 a separate single frame or disconnected rules are not a ruled-grid witness',()=>{
   assert.equal(paths.hasUnrepresentedGrid([...complete,h(70),h(90),v(10,70,90),v(90,70,90)],[table]),false);
   assert.equal(paths.hasUnrepresentedGrid([...complete,h(70),h(90),v(10,120,150),v(50,120,150),v(90,120,150)],[table]),false);
  });
  test('R064 insufficient witness is not promoted from the initial invalid fixture',()=>{
   assert.equal(paths.hasUnrepresentedGrid([...complete,...insufficient],[table]),false);
  });
  test('R064 two recovered grids do not acquire an unresolved preview',()=>{
   const other={...table,ys:[70,90,110]};assert.equal(paths.hasUnrepresentedGrid([...complete,h(70),h(90),h(110),v(10,70,110),v(50,70,110),v(90,70,110)],[table,other]),false);
  });
});

describe('Physical table decoration and strict proof', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const paths = _m6;
  const { strictTableCandidates } = _m7;
  const { canExportText } = _m2;
  const ops=Object.fromEntries(['save','restore','transform','constructPath','stroke','fill','paintFormXObjectBegin','paintFormXObjectEnd','beginGroup','endGroup','beginAnnotation','endAnnotation','setFillRGBColor','setStrokeRGBColor','setLineWidth'].map((k,i)=>[k,i+1]));
  const path=(paint,points)=>[ops.constructPath,[ops[paint],[new Float32Array(points)],[0,0,100,100]]];
  const rect=(x,y,w,h)=>path('fill',[0,x,y,1,x+w,y,1,x+w,y+h,1,x,y+h,4]);
  const line=(x,y,x1,y1)=>path('stroke',[0,x,y,1,x1,y1]);
  const vector=commands=>paths.extractPaths({fnArray:commands.map(x=>x[0]),argsArray:commands.map(x=>x[1])},ops,(x,y)=>[x,y]);
  const t=()=>({xs:[10,30,70],ys:[10,40,60],rows:[[[[0]],[[1]]],[[],[[2]]]],boundarySpaces:[3],literalRows:[[[{y:20,rawLine:0,text:' 甲　 ',runs:[{operator:1,start:0,end:4}]}],[{y:20,rawLine:0,text:'<>&|"',runs:[{operator:2,start:0,end:5}]}]],[[],[{y:50,rawLine:0,text:'乙',runs:[{operator:3,start:0,end:1}]},{y:55,rawLine:null,text:' ',runs:[{operator:4,start:0,end:1}]}]]]});
  const grid=[line(10,10,70,10),line(10,40,70,40),line(10,60,70,60),line(10,10,10,60),line(30,10,30,60),line(70,10,70,60)];
  const color=c=>[ops.setFillRGBColor,[c]];
  const proof=(commands,table=t())=>paths.tableMarksResolved(table,vector(commands));
  test('physical-table decoration proof accepts known grid rails and same-color complete backgrounds only',()=>{
   assert.equal(proof(grid),true);
   assert.equal(proof([...grid,color('#eeeeee'),rect(10.2,10.2,19.6,29.6),rect(12,12,14,3)]),true);
   assert.equal(proof([...grid,color('#eeeeee'),rect(12,18,14,2)]),false);
   assert.equal(proof([...grid,color('#eeeeee'),rect(10.2,10.2,19.6,29.6),color('#cccccc'),rect(12,12,14,3)]),false);
  });
  test('independent strokes, thick rails, colored underlines, unknown paint and clipped shapes are not assumed to be grid',()=>{
   assert.equal(proof([...grid,line(12,22,28,22)]),false);
   assert.equal(proof([[ops.setLineWidth,[4]],...grid]),false);
   assert.equal(proof([...grid,color('#ff0000'),rect(12,22,12,.2)]),false);
   assert.equal(proof([...grid,[ops.constructPath,[ops.fill,[new Float32Array([0,12,20,2,18,22,24,20,28,22])],[12,20,28,22]]]]),false);
  });
  const raw=(text,x,y,width=5)=>({text,x,y,width,height:5,dir:'ltr',hasEOL:false,transform:[5,0,0,5,x,y]});
  const page=(number,extra={})=>({number,width:100,height:100,raw:[raw('甲',15,20),raw('<>&|"',35,20),raw('乙',35,50),raw(' ',29,20,2),raw('outside',75,20)],paths:[],lines:[],issues:['罫線付きの表・格子構造: 行列関係未解決'],physicalTables:[{...t(),marksResolved:true}],...extra});
  const get=p=>strictTableCandidates(p);
  test('strict physical table proof retains source references without changing evidence',()=>{
   const p=page(1),before=JSON.stringify(p),proof=get(p);assert.equal(canExportText([p]),false);assert.equal(JSON.stringify(p),before);assert.equal(proof.size,1);assert.deepEqual(proof.get(p.physicalTables[0]),[0,1,2,3]);assert.equal(p.physicalTables[0].literalRows[0][0][0].text,' 甲　 ');assert.equal(p.physicalTables[0].literalRows[0][1][0].text,'<>&|"');
  });
  test('missing source proof, duplicated raw or glyph references, bad dimensions, invalid raw and omitted tables stay out',()=>{
   for(const mutate of [t=>delete t.marksResolved,t=>delete t.literalRows,t=>t.rows[1][1][0].push(0),t=>t.literalRows[1][1][0].runs=t.literalRows[0][0][0].runs,t=>t.xs[1]=t.xs[0],t=>t.rows[1][1][0]=[999],t=>t.literalRows[1][1][0].text='異',t=>t.literalRows[1][1].pop()&&t.literalRows[1][1].pop(),t=>t.boundarySpaces=[0]]){const p=page(1);mutate(p.physicalTables[0]);assert.equal(get(p).size,0);}
   const a=page(1),b=page(2);delete b.physicalTables[0].marksResolved;assert.equal(get(a).size,1);assert.equal(get(b).size,0);assert.equal(get(page(1,{physicalTables:[]})).size,0);
   const overlap=page(1);overlap.physicalTables.push(structuredClone(overlap.physicalTables[0]));assert.equal(get(overlap).size,0);
   const missing=page(1);missing.raw.push(raw('丙',35,26));assert.equal(get(missing).size,0);
   const image=page(1,{issues:['画像描画を含むページ']});assert.equal(get(image).size,0);
  });
});
