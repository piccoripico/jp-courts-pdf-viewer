import { describe } from 'node:test';
import * as _m0 from 'node:test';
import * as _m1 from 'node:assert/strict';
import * as _m2 from '../../../extension/js/pdf/paths.js';
import * as _m3 from '../../../extension/js/tables/table-series.js';

describe('Ruled table boundary detection', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const { extractPaths } = _m2;
  const ops={save:10,restore:11,transform:12,constructPath:91,stroke:20,fill:22,paintFormXObjectBegin:74,paintFormXObjectEnd:75,beginGroup:76,endGroup:77,beginAnnotation:80,endAnnotation:81};
  const path=(paint,pts)=>[paint,[new Float32Array(pts)],new Float32Array([0,0,200,200])];
  const line=(x,y,a,b)=>path(20,[0,x,y,1,a,b]);
  const rect=(paint,x,y,w,h)=>path(paint,[0,x,y,1,x+w,y,1,x+w,y+h,1,x,y+h,4]);
  const inspect=paths=>extractPaths({fnArray:paths.map(()=>91),argsArray:paths},ops,(x,y)=>[x,y]);
  const hasGrid=v=>v.issues.some(s=>s.includes('格子'));
  test('narrow ruled tables: intersecting vertical and horizontal boundaries warn even without large text gaps',()=>{
   for(const grid of [[rect(20,10,10,80,40),line(10,30,90,30)],[rect(20,10,10,80,40),line(50,10,50,50)]])assert.ok(hasGrid(inspect(grid)));
  });
  test('separate cell strokes combine along shared boundaries',()=>{
   assert.ok(hasGrid(inspect([rect(20,10,10,40,20),rect(20,50,10,40,20),rect(20,10,30,40,20),rect(20,50,30,40,20)])));
  });
  test('thin filled strips forming a ruled table are detected',()=>{
   assert.ok(hasGrid(inspect([rect(22,10,10,80,.6),rect(22,10,30,80,.6),rect(22,10,50,80,.6),rect(22,10,10,.6,40),rect(22,90,10,.6,40)])));
  });
  test('plain frame, nonintersecting rules, underlines and solid shading are not grid evidence',()=>{
   for(const shapes of [[rect(20,10,10,80,40)],[line(10,10,80,10),line(10,30,80,30),line(10,50,80,50),line(100,10,100,50),line(120,10,120,50)],[rect(22,10,10,80,40),line(20,30,70,30)],[line(10,10,80,10),line(10,20,80,20),line(10,30,80,30)]])assert.deepEqual(inspect(shapes).issues,[]);
  });
  test('R072 filled background inside a single wide header frame is not an internal rail',()=>{
   const background=rect(22,10,10,450,55),frame=rect(20,10,10,450,55);
   const colors={...ops,setFillRGBColor:59};
   const scan=shapes=>extractPaths({fnArray:[59,...shapes.map(()=>91)],argsArray:[['#ffffff'],...shapes]},colors,(x,y)=>[x,y]);
   assert.equal(hasGrid(scan([background,frame])),false);
   assert.equal(hasGrid(scan([background,frame,line(10,37.5,460,37.5)])),true);
  });
});

describe('Closed physical grids and painted connectors', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const paths = _m2;
  const ops={save:10,restore:11,transform:12,constructPath:91,stroke:20,fill:22,paintFormXObjectBegin:74,paintFormXObjectEnd:75,beginGroup:76,endGroup:77,beginAnnotation:80,endAnnotation:81,setFillRGBColor:59,setStrokeRGBColor:58};
  const path=(paint,pts)=>[91,[paint,[new Float32Array(pts)],new Float32Array([0,0,200,200])]];
  const line=(x,y,a,b)=>path(20,[0,x,y,1,a,b]);
  const rect=(x,y,w,h)=>path(22,[0,x,y,1,x+w,y,1,x+w,y+h,1,x,y+h,4]);
  const grid=(x=10,y=10)=>[line(x,y,x+80,y),line(x,y+20,x+80,y+20),line(x,y+40,x+80,y+40),line(x,y,x,y+40),line(x+40,y,x+40,y+40),line(x+80,y,x+80,y+40)];
  const inspect=commands=>paths.extractPaths({fnArray:commands.map(c=>c[0]),argsArray:commands.map(c=>c[1])},ops,(x,y)=>[x,y]);
  const item=(text,x,y,width=5,height=5)=>({text,x,y,width,height,dir:'ltr',hasEOL:false,transform:[1,0,0,1,x,y]});
  function raster(grids,scale=3){const width=200*scale,height=200*scale,data=new Uint8ClampedArray(width*height*4).fill(255);for(const r of grids)for(let a=Math.floor(r.start*scale);a<Math.ceil(r.end*scale);a++){const b=Math.round(r.axis*scale),i=4*(r.horizontal?b*width+a:a*width+b);data.fill(0,i,i+3);}return{width,height,scale,read(x,y,w,h){const out=new Uint8ClampedArray(w*h*4);for(let row=0;row<h;row++){const offset=4*((y+row)*width+x);out.set(data.subarray(offset,offset+w*4),row*w*4);}return out;}};}
  const tables=(commands,raw=[],visible=true)=>{const g=inspect(commands);assert.ok(Array.isArray(g.tableRails),'table rail extraction contract');return paths.physicalTables(g.tableRails,raw,raster(visible?g.tableRails:[]));};
  test('closed regular grid identifies four cells and retains exact raw item references and empty cell',()=>{
   const raw=[item('AB',15,20),item('C',55,20),item(' D ',15,40),item(' ',25,20,30),item('outside',105,20)];
   const result=tables(grid(),raw);assert.equal(result.length,1);assert.deepEqual(result[0],{xs:[10,50,90],ys:[10,30,50],rows:[[[[0]],[[1]]],[[[2]],[]]],boundarySpaces:[3]});
  });
  test('a missing or crossing nonwhite boundary rejects the physical grid without changing broad warnings',()=>{
   assert.equal(tables(grid().slice(0,-1)).length,0);
   assert.equal(tables(grid(),[item('cross',48,20,5)]).length,0);
   assert.equal(tables([...grid(),line(30,10,30,30)]).length,0);
   assert.ok(inspect(grid()).issues.some(s=>s.includes('格子')));
  });
  test('dark filled strips are distinct from light background and restore graphics color',()=>{
   const strips=[rect(10,10,80,.6),rect(10,30,80,.6),rect(10,50,80,.6),rect(10,10,.6,40),rect(50,10,.6,40),rect(90,10,.6,40)];
   const commands=[[10,[]],[59,['#bdc0bf']],rect(11,12,78,.5),[11,[]],...strips];
   const g=inspect(commands);assert.equal(g.tableRails.length,6);assert.equal(tables(commands).length,1);
  });
  test('disconnected complete grids are separate; unpainted grid is never presented as physical structure',()=>{
   assert.equal(tables([...grid(),...grid(10,90)]).length,2);
   assert.equal(tables(grid(),[],false).length,0);
   assert.equal(tables(grid().slice(0,2)).length,0);
  });
  test('sub-four-point painted connector is verified as part of a full rail, not discarded',()=>{
   const cmds=[rect(10,10,80,.24),rect(10,30,80,.24),rect(10,50,80,.24),rect(10,10,.24,40),rect(50,10,.24,3.96),rect(50,13.96,.24,36.04),rect(90,10,.24,40)];
   assert.equal(tables(cmds).length,1);
   const noConnector=cmds.filter((_,i)=>i!==4);assert.equal(tables(noConnector).length,0);
  });
  test('PDF integration retains reference tables separately from body and normal export contract',async()=>{
   const {readFileSync}=await import('node:fs');
   const read=f=>readFileSync(new URL('../../../'+f,import.meta.url),'utf8');
   assert.match(read('src/pdf/pdf.ts'),/parsed\.physicalTables\s*=/);
   assert.doesNotMatch(read('extension/viewer.html'),/id="physical-tables"/);
   assert.match(read('src/viewer.ts'),/tablePagePlacements\(items,\s*pages\)/);
   assert.match(read('src/tables/table-series.ts'),/page\.physicalTables/);
  });
});

describe('Fractional rail raster readback', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const { physicalTables } = _m2;
  // Independent full-image oracle: original R027 coordinate and RGBA predicate.
  function oldVisible(r, data, width, height, scale) {
    if (scale < 3) return false;
    const start=Math.ceil(r.start*scale), end=Math.floor(r.end*scale);
    if(end<=start)return false;
    const min=Math.ceil((r.axis-.5)*scale-.5),max=Math.floor((r.axis+.5)*scale-.5);
    for(let a=start;a<end;a++){
      let visible=false;
      for(let b=min;b<=max;b++){
        const x=r.horizontal?a:b,y=r.horizontal?b:a;
        if(x<0||x>=width||y<0||y>=height)continue;
        const k=4*(y*width+x);
        if(data[k+3]===255&&data[k]<=51&&data[k+1]<=51&&data[k+2]<=51){visible=true;break;}
      }
      if(!visible)return false;
    }
    return true;
  }
  function grid(x0=2.25,y0=3.125,x1=22.25,y1=19.125){
    return [...[y0,(y0+y1)/2,y1].map(axis=>({horizontal:true,axis,start:x0,end:x1})),
      ...[x0,(x0+x1)/2,x1].map(axis=>({horizontal:false,axis,start:y0,end:y1}))];
  }
  function fixture(rails,scale=9,width=270,height=216){
    const data=new Uint8ClampedArray(width*height*4).fill(255),reads=[];
    const paint=(x,y,rgba)=>{if(x>=0&&x<width&&y>=0&&y<height)data.set(rgba,4*(y*width+x));};
    for(const r of rails)for(let a=Math.ceil(r.start*scale);a<Math.floor(r.end*scale);a++){
      const b=Math.floor(r.axis*scale);paint(r.horizontal?a:b,r.horizontal?b:a,[51,51,51,255]);
    }
    const raster={width,height,scale,read(x,y,w,h){
      assert.ok([x,y,w,h].every(Number.isInteger));assert.ok(x>=0&&y>=0&&w>0&&h>0&&x+w<=width&&y+h<=height,'read inside canvas');
      reads.push([x,y,w,h]);const output=new Uint8ClampedArray(w*h*4);
      for(let row=0;row<h;row++){const offset=4*((y+row)*width+x);output.set(data.subarray(offset,offset+w*4),row*w*4);}
      return output;
    }};
    return {data,raster,reads,paint};
  }
  function verify(rails,f,expected){
    const {width,height,scale}=f.raster;
    assert.equal(rails.every(r=>oldVisible(r,f.data,width,height,scale)),expected,'full-image oracle');
    const result=physicalTables(rails,[],f.raster);
    assert.equal(result.length,expected?1:0);
    if(expected){assert.equal(result[0].rows.length,2);assert.equal(result[0].rows[0].length,2);}
  }
  test('fractional rails use exactly the necessary integer pixel rectangles at both original scales',()=>{
    const rails=grid();
    for(const scale of [3,9]){
      const f=fixture(rails,scale);verify(rails,f,true);
      const expected=rails.map(r=>{
        const a=Math.ceil(r.start*scale),z=Math.floor(r.end*scale),b=Math.ceil((r.axis-.5)*scale-.5),e=Math.floor((r.axis+.5)*scale-.5)+1;
        return r.horizontal?[a,b,z-a,e-b]:[b,a,e-b,z-a];
      });
      assert.deepEqual(f.reads,expected);assert.ok(f.reads.reduce((sum,[,,w,h])=>sum+w*h,0)<f.raster.width*f.raster.height);
    }
  });
  test('clipped perpendicular strip preserves full-image result; primary position outside the canvas rejects',()=>{
    const rails=grid(0,0,22.25,19.125);let f=fixture(rails);verify(rails,f,true);assert.ok(f.reads.some(([x,y])=>x===0&&y===0));
    const outside=grid(-1,0,22.25,19.125);f=fixture(outside);verify(outside,f,false);
  });
  test('opacity, RGB boundary and a missing primary position are not relaxed by cropped reads',()=>{
    const rails=grid();
    for(const rgba of [[52,51,51,255],[51,52,51,255],[51,51,52,255],[51,51,51,254],[255,255,255,255]]){
      const f=fixture(rails);const r=rails[0];const x=Math.ceil(r.start*9)+5,y=Math.floor(r.axis*9);f.paint(x,y,rgba);verify(rails,f,false);
    }
  });
  test('fragmented original rail retains every piece, including a short connector',()=>{
    const rails=grid();const r=rails.shift();const split=r.start+2.75;rails.unshift({...r,end:split},{...r,start:split});
    const f=fixture(rails);verify(rails,f,true);assert.equal(f.reads.length,7);
    const missing=fixture(rails);missing.paint(Math.ceil(r.start*9)+4,Math.floor(r.axis*9),[255,255,255,255]);verify(rails,missing,false);
  });
});

describe('Diagonal stroke detection in tables', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const p = _m2;
  const ops={save:1,restore:2,transform:3,constructPath:4,stroke:5,fill:6,paintFormXObjectBegin:7,paintFormXObjectEnd:8,setStrokeRGBColor:9,setLineWidth:10,endPath:11};
  const table={xs:[10,50,90],ys:[10,30,50],rows:[[[],[]],[[],[]]],boundarySpaces:[]};
  const stroke=(x,y,u,v,color='#000000',width=.5,draw=[0,x,y,1,u,v])=>p.extractPaths({fnArray:[ops.setStrokeRGBColor,ops.setLineWidth,ops.constructPath],argsArray:[[color],[width],[ops.stroke,[draw],[Math.min(x,u),Math.min(y,v),Math.max(x,u),Math.max(y,v)]]]},ops,(x,y)=>[x,y]);
  const raster=(lines,scale=3)=>({width:360,height:240,scale,read(x,y,w,h){const data=new Uint8ClampedArray(w*h*4).fill(255);for(let j=0;j<h;j++)for(let i=0;i<w;i++)for(const l of lines){const [a,b,c,d]=l,dx=c-a,dy=d-b,px=(x+i+.5)/scale,py=(y+j+.5)/scale,t=((px-a)*dx+(py-b)*dy)/(dx*dx+dy*dy);if(t>=0&&t<=1&&Math.hypot(px-a-t*dx,py-b-t*dy)<=.35)data.fill(0,4*(j*w+i),4*(j*w+i)+3);}return data;}});
  const l=[50,50,89.9,30],mark=()=>stroke(...l);
  test('R065 independent diagonal stroke in a table triggers original preview, with actual raster evidence',()=>{const e=mark();assert.deepEqual(e.diagonalLines,[{from:[50,50],to:[89.9,30]}]);assert.equal(p.hasTableDiagonal(e.diagonalLines,[table],raster([l])),true);});
  test('R065 orientation-independent diagonal confirmation, both long axes',()=>{for(const line of [[49,11,10,29],[15,10,25,50],[89,31,50,49]])assert.equal(p.hasTableDiagonal(stroke(...line).diagonalLines,[table],raster([line])),true);});
  test('R065 horizontal, vertical, near-axis, pale/unknown, thick or multi-segment paths do not become diagonal evidence',()=>{for(const q of [stroke(10,10,90,10),stroke(10,10,10,50),stroke(10,10,90,10.1),stroke(...l,'#ffffff'),stroke(...l,'unknown'),stroke(...l,'#000000',2),stroke(...l,'#000000',.5,[0,50,50,1,70,40,1,89.9,30])])assert.deepEqual(q.diagonalLines,[]);});
  test('R065 missing raster, missing table, outside table, or inadequate resolution do not add preview',()=>{const e=mark();assert.equal(p.hasTableDiagonal(e.diagonalLines,[table],raster([])),false);assert.equal(p.hasTableDiagonal(e.diagonalLines,[],raster([l])),false);assert.equal(p.hasTableDiagonal(e.diagonalLines,[table],raster([l],2)),false);const outside=[15,60,50,75];assert.equal(p.hasTableDiagonal(stroke(...outside).diagonalLines,[table],raster([outside])),false);});
  test('R065 partially absent visible stroke is not a positive',()=>{const e=mark();assert.equal(p.hasTableDiagonal(e.diagonalLines,[table],raster([[50,50,60,45]])),false);});
});

describe('Painted table cell envelopes and spans', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const paths = _m2;
  const series = _m3;
  const h=(y,x0=10,x1=90)=>({x0,x1,y0:y,y1:y+1,kind:'rectangle',color:'#000000',strokeWidth:0});
  const v=(x,y0=10,y1=70)=>({x0:x,x1:x+1,y0,y1,kind:'rectangle',color:'#000000',strokeWidth:0});
  const paint=(p,scale=3)=>{const width=330,height=270;return {width,height,scale,read(x,y,w,h){const d=new Uint8ClampedArray(w*h*4).fill(255);for(let i=0;i<h;i++)for(let j=0;j<w;j++){const a=(x+j+.5)/scale,b=(y+i+.5)/scale;if(p.some(r=>a>=r.x0&&a<=r.x1&&b>=r.y0&&b<=r.y1))d.fill(0,4*(i*w+j),4*(i*w+j)+3);}return d;}};};
  const item=(text,x,y,width=8,height=7)=>({text,x,y,width,height,dir:'ltr',hasEOL:true,transform:[1,0,0,1,x,y]});
  const grid=[h(10),h(30),h(50),h(69),v(10),v(49),v(89)];
  const merged=[h(10),h(30),h(50,49,90),h(69),v(10),v(49,30,70),v(89)];
  function prove(ps,raw=[],visible=ps){return paths.filledTableProofs(ps,raw,paint(visible));}
  test('R045 actual painted envelopes prove rectangular horizontal and vertical cell spans with exact ownership',()=>{
   const raw=[item('上段',20,22),item('左結合',20,45),item('右上',60,43),item('右下',60,63),item(' ',48,63,3)];const p=prove(merged,raw);assert.equal(p.length,1);const t=p[0].table;assert.ok(t);assert.deepEqual(t.xs,[10.5,49.5,89.5]);assert.deepEqual(t.ys,[10.5,30.5,50.5,69.5]);assert.deepEqual(t.spans,[{row:0,col:0,rowspan:1,colspan:2},{row:1,col:0,rowspan:2,colspan:1}]);assert.deepEqual(t.rows,[[[[0]],[]],[[[1]],[[2]]],[[],[[3]]]]);assert.deepEqual(t.boundarySpaces,[4]);assert.equal(t.marksResolved,undefined);
  });
  test('R045 complete regular filled grid remains a rectangular grid; visible rail required',()=>{
   assert.equal(prove(grid)[0].table.rows.length,3);assert.equal(prove(grid)[0].table.spans,undefined);assert.equal(prove(grid,[],[])[0].table,null);
  });
  test('R045 partial edge, L-shaped cell, and text crossing cell reject rather than fabricate',()=>{
   const partial=[...grid.slice(0,1),h(30,10,32),...grid.slice(2)];assert.equal(prove(partial)[0].table,null);
   const l=[h(10),h(30,49,90),h(50),h(69),v(10),v(49,30,70),v(89)];assert.equal(prove(l)[0].table,null);
   assert.equal(prove(grid,[item('cross',47,24,9)])[0].table,null);
  });
  test('R045 frame, unrelated rules and distinct grid do not fabricate cells',()=>{
   assert.deepEqual(prove([h(10),h(69),v(10),v(89)]),[]);
   assert.deepEqual(prove([h(10),h(30),h(69),v(95),v(99)]),[]);
  });
  test('R045 unproven reference uses page-local disclosure without adding document items',()=>{
   const pages=[{number:1,issues:[],raw:[],lines:[]},{number:2,issues:['罫線付きの表・格子構造: 行列関係未解決'],raw:[],lines:[]},{number:3,issues:[],raw:[],lines:[]}];const items=[{kind:'paragraph',parts:[{page:1,text:'甲'}]},{kind:'paragraph',parts:[{page:3,text:'乙'}]}];const snapshot=JSON.stringify({pages,items});const p=series.tablePagePlacements(items,pages);assert.deepEqual(p.map(x=>[x.page,x.before,x.preview,x.tables.length]),[[2,1,true,0]]);assert.equal(JSON.stringify({pages,items}),snapshot);
  });
  test('R045 reference-only cells are placed without promoting them into the legacy export/paragraph tables',()=>{
   const table=prove(grid)[0].table;const p={number:1,issues:[],raw:[],lines:[],referenceTables:[table]};const items=[{kind:'paragraph',parts:[{page:1,text:'甲'}]}];const a=series.tablePagePlacements(items,[p]);assert.equal(a.length,1);assert.equal(a[0].tables[0].reference.table,table);assert.equal(p.physicalTables,undefined);
  });
  test('R045 disjoint simple compound fills are proved only for reference geometry',()=>{
   const ops={save:1,restore:2,transform:3,constructPath:4,stroke:5,fill:6,paintFormXObjectBegin:7,paintFormXObjectEnd:8,eoFill:9,endPath:10};
   const rect=(x,y,w,h)=>[0,x,y,1,x+w,y,1,x+w,y+h,1,x,y+h,4];
   const get=(a,b)=>paths.extractPaths({fnArray:[ops.constructPath],argsArray:[[ops.fill,[[...a,...b]],[0,0,100,100]]]},ops,(x,y)=>[x,y]);
   const good=get(rect(10,10,1,40),rect(30,10,1,40));assert.equal(good.paintUnresolved,true);assert.equal(good.filledPaintUnresolved,false);assert.equal(good.paintedPaths.length,2);
   assert.equal(get(rect(10,10,1,40),rect(10.5,10,1,40)).filledPaintUnresolved,true);
   assert.equal(get(rect(10,10,1,40),[0,30,10,1,31,10,1,31,50,4]).filledPaintUnresolved,true);
  });
});
