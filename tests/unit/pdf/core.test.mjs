import { describe } from 'node:test';
import * as _m0 from 'node:test';
import * as _m1 from 'node:assert/strict';
import * as _m2 from '../../../extension/js/layout/core.js';

describe('Core extraction, underline, and URL scope', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const { pdfId,makePage,documentBlocks,markdown,html,scanBands } = _m2;
  const item=(text,x,y,width=Array.from(text).length*10,height=10)=>({text,x,y,width,height,dir:'ltr',hasEOL:false,transform:[10,0,0,10,x,y]});
  function raster(width=200,height=200,rects=[]){const scale=3,w=width*scale,h=height*scale,data=new Uint8ClampedArray(w*h*4).fill(255);for(const [x,y,x1,y1] of rects){for(let j=Math.round(y*scale);j<Math.round(y1*scale);j++)for(let i=Math.round(x*scale);i<Math.round(x1*scale);i++){const p=(j*w+i)*4;data[p]=data[p+1]=data[p+2]=0;}}return {data,width:w,height:h,scale};}
  const page=(number,items,rects=[])=>makePage(number,200,200,items,raster(200,200,rects),rects.map(([x0,y0,x1,y1])=>({x0,y0,x1,y1})));
  const strong=p=>p.lines.flatMap(l=>l.parts.filter(s=>s.underline).map(s=>s.text));
  test('strict court URL scope',()=>{assert.equal(pdfId('https://www.courts.go.jp/assets/hanrei/hanrei-pdf-95223.pdf'),'95223');for(const url of ['https://evil.example/assets/hanrei/hanrei-pdf-95223.pdf','http://www.courts.go.jp/assets/hanrei/hanrei-pdf-95223.pdf','https://www.courts.go.jp/assets/hanrei/other.pdf'])assert.equal(pdfId(url),null);});
  test('reading order and raw source order remain distinct',()=>{const p=page(1,[item('後',20,60),item('頭',20,20),item('続',30,60)]);assert.equal(p.raw[0].text,'後');assert.deepEqual(p.lines.map(l=>l.parts.map(s=>s.text).join('')),['頭','後続']);});
  test('partial start and end on fullwidth run',()=>{const p=page(1,[item('甲乙丙丁戊',20,40)],[[30,42,60,43]]);assert.deepEqual(strong(p),['乙丙丁']);assert.equal(p.issues.length,0);assert.deepEqual(p.lines[0].parts.map(s=>[s.start,s.end,s.underline]),[[0,1,false],[1,4,true],[4,5,false]]);});
  test('four-line underline joins without printing line breaks',()=>{const p=page(3,[item('先甲乙',20,20),item('丙丁戊',20,40),item('己庚辛',20,60),item('壬癸後',20,80)],[[30,22,50,23],[20,42,50,43],[20,62,50,63],[20,82,40,83]]);assert.equal(markdown(documentBlocks([p],new Map())),'先<u>甲乙丙丁戊己庚辛壬癸</u>後\n');assert.equal(p.lines.flatMap(l=>l.parts).filter(s=>s.underline).length,4);});
  test('mixed-width partial coverage is not guessed',()=>{const p=page(1,[item('A甲B乙',20,40,30)],[[30,42,50,43]]);assert.deepEqual(strong(p),[]);assert.ok(p.issues.some(i=>i.includes('下線')));});
  test('boundary ambiguity does not produce approximate underline',()=>{const p=page(1,[item('甲乙丙',20,40)],[[35,42,50,43]]);assert.deepEqual(strong(p),[]);assert.ok(p.issues.length);});
  test('frame far from glyphs is not underline',()=>{const p=page(1,[item('甲乙',20,40)],[[10,20,80,21],[10,60,80,61]]);assert.deepEqual(strong(p),[]);});
  test('frame passing underline zone is warned',()=>{const p=page(1,[item('甲乙',20,40)],[[10,42,80,43]]);assert.deepEqual(strong(p),[]);assert.ok(p.issues.length);});
  test('heading, paragraph indent, footer and unproved disposition page break',()=>{const p1=page(1,[item('主 文',70,20,40),item('甲乙',20,40),item('丙丁',20,60),item('- 1 -',85,190,30)]),p2=page(2,[item('戊己',20,20),item('次段',30,40),item('- 2 -',85,190,30)]);const blocks=documentBlocks([p1,p2],new Map());assert.equal(p1.lines.at(-1).kind,'footer');assert.equal(markdown(blocks),'## 主 文\n\n甲乙丙丁\n\n戊己\n\n　次段\n');assert.equal(p1.raw.at(-1).text,'- 1 -');});
  test('empty or rotated pages explicitly warn',()=>{assert.ok(page(1,[]).issues.length);const p=page(1,[{...item('縦',20,20),dir:'ttb'}]);assert.ok(p.issues.length);});
  test('HTML/Markdown injection characters escape; source retained',()=>{const p=page(1,[item('<&>*',20,40)]);const b=documentBlocks([p],new Map());assert.ok(html(b).includes('&lt;&amp;&gt;*'));assert.ok(markdown(b).includes('&lt;&amp;&gt;\\*'));assert.equal(p.raw[0].text,'<&>*');});
  test('raster bands require thin horizontal geometry',()=>{const r=raster(200,200,[[20,42,60,43],[70,41,90,44]]);const found=scanBands(r,{x0:20,x1:90,y:40,height:10});assert.equal(found.length,1);assert.ok(Math.abs(found[0].x0-20)<.4);});
  test('front matter retains separate physical rows',()=>{const p=page(1,[item('事件番号',20,20),item('裁判年月日',20,40),item('主 文',70,70,40),item('判決',20,90)]);assert.equal(markdown(documentBlocks([p],new Map())),'事件番号\n\n裁判年月日\n\n## 主 文\n\n判決\n');});

  test('independent rendered Japanese PDF fixture: exact four-line underlined range',async()=>{const {readFile}=await import('node:fs/promises');const {gunzipSync}=await import('node:zlib');const fixture=JSON.parse(gunzipSync(await readFile(new URL('../../fixtures/underline.json.gz',import.meta.url))));const p=makePage(1,fixture.width,fixture.height,fixture.items,{...fixture.raster,data:Uint8ClampedArray.from(fixture.raster.data)},fixture.paths);assert.deepEqual(strong(p),['乙丙丁戊','己庚辛壬癸','子丑寅卯辰','巳午未']);assert.equal(p.issues.length,0);assert.equal(markdown(documentBlocks([p],new Map())),'甲<u>乙丙丁戊己庚辛壬癸子丑寅卯辰巳午未</u>申酉戌亥天地玄\n');});
  test('standalone horizontal glyph-like pixels without vector evidence never underline',()=>{const p=makePage(1,200,200,[item('酉',20,40)],raster(200,200,[[20,41,30,42]]),[]);assert.deepEqual(strong(p),[]);});
  test('vector candidate without matching painted pixels is unresolved',()=>{const p=makePage(1,200,200,[item('甲乙丙',20,40)],raster(),[{x0:20,x1:50,y0:42,y1:42}]);assert.deepEqual(strong(p),[]);assert.ok(p.issues.length);});

  test('PDF.js pinned constructPath contract: transformed stroke and fill, not frame',async()=>{const {extractPaths}=await import('../../../extension/js/pdf/paths.js');const ops={save:10,restore:11,transform:12,constructPath:91,stroke:20,fill:22,paintFormXObjectBegin:74,paintFormXObjectEnd:75,beginGroup:76,endGroup:77,beginAnnotation:80,endAnnotation:81};const path=(paint,points,bounds)=>[paint,[new Float32Array(points)],new Float32Array(bounds)];const vector=extractPaths({fnArray:[10,12,91,11,74,91,75,91],argsArray:[[],[2,0,0,2,10,20],path(20,[0,5,10,1,15,10],[5,10,15,10]),[],[[1,0,0,1,20,10],null],path(22,[0,0,0,1,30,0,1,30,1,1,0,1,4],[0,0,30,1]),[],path(20,[0,0,0,1,30,0,1,30,20,1,0,20,4],[0,0,30,20])]},ops,(x,y)=>[x,100-y]);assert.deepEqual(vector.paths,[{x0:20,x1:40,y0:60,y1:60},{x0:20,x1:50,y0:89,y1:90}]);assert.deepEqual(vector.issues,[]);});
  test('PDF.js group path uncertainty is explicit, not an inferred underline',async()=>{const {extractPaths}=await import('../../../extension/js/pdf/paths.js');const ops={save:10,restore:11,transform:12,constructPath:91,stroke:20,fill:22,paintFormXObjectBegin:74,paintFormXObjectEnd:75,beginGroup:76,endGroup:77,beginAnnotation:80,endAnnotation:81};const v=extractPaths({fnArray:[76,91,77],argsArray:[[],[20,[new Float32Array([0,20,30,1,40,30])],[20,30,40,30]],[]]},ops,(x,y)=>[x,y]);assert.equal(v.paths.length,0);assert.equal(v.issues.length,1);});

  test('boxed front matter, unproved page breaks and four-line underline in one layout',()=>{
   const p1=page(1,[item('前頁末尾',20,160),item('主　文',80,60,30),item('事件番号',22,25),item('裁判年月日',22,40),item('棄却する。',45,80),item('理　由',80,100,30),item('　第一段',30,120,40),item('続きの文',20,140),item('- 1 -',85,190,30)],[[10,12,120,13],[10,50,120,51]]);
   const p2=page(2,[item('第二頁続き',20,20),item('第三頁へ',20,40),item('- 2 -',85,190,30)]);
   const p3=page(3,[item('先甲乙',20,20),item('丙丁戊',20,40),item('己庚辛',20,60),item('壬癸後',20,80),item('　次の段落',30,100),item('- 3 -',85,190,30)],[[30,22,50,23],[20,42,50,43],[20,62,50,63],[20,82,40,83]]);
   assert.equal(markdown(documentBlocks([p1,p2,p3],new Map())),'事件番号\n\n裁判年月日\n\n## 主　文\n\n棄却する。\n\n## 理　由\n\n　第一段続きの文前頁末尾\n\n第二頁続き第三頁へ\n\n先<u>甲乙丙丁戊己庚辛壬癸</u>後\n\n　次の段落\n');assert.deepEqual(strong(p1),[]);assert.deepEqual(strong(p2),[]);assert.equal(p1.raw[0].text,'前頁末尾');assert.equal(p3.raw.at(-1).text,'- 3 -');
  });
});

describe('Fidelity and physical rows', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const core = _m2;
  const item=(text,x,y,width=Array.from(text).length*10)=>({text,x,y,width,height:10,dir:'ltr',hasEOL:false,transform:[10,0,0,10,x,y]});
  const page=(number,items,paths=[])=>core.makePage(number,240,240,items,{data:new Uint8ClampedArray(720*720*4).fill(255),width:720,height:720,scale:3},paths);
  const texts=pages=>core.documentBlocks(pages,new Map()).map(b=>b.parts.map(p=>p.text).join(''));
  test('geometry restores paragraph indent and fullwidth numbered gap without changing raw',()=>{const p=page(1,[item('本文の続き',20,20),item('１',30,40),item(' ',40,40,10),item('新段落',50,40)]);const b=core.documentBlocks([p],new Map());assert.equal(b[1].parts.map(p=>p.text).join(''),'　１　新段落');assert.equal(p.raw[2].text,' ');assert.equal(b[1].parts[0].origin,'geometry');assert.equal(b[1].parts[2].origin,'geometry');assert.equal(b[1].parts[2].item,2);assert.equal(b[1].parts[1].origin,'extracted');assert.match(core.html(b),/white-space:pre-wrap/);});
  test('halfwidth geometric gap and literal fullwidth indentation',()=>{const p=page(1,[item('甲',20,20),item('A',30,40,5),item('B',40,40,5),item('　原文',30,60)]);assert.deepEqual(texts([p]),['甲','　A B','　原文']);assert.equal(p.raw[3].text,'　原文');});
  test('unresolved gap and replacement character are reported',()=>{const p=page(1,[item('甲',20,20),item(' ',30,20,10),item('乙',35,20),item('\ufffd',20,40)]);assert.ok(p.issues.some(s=>s.includes('空白')));assert.ok(p.issues.some(s=>s.includes('置換文字')));assert.equal(core.canExportText([p]),true);});
  test('signature rows separate from the preceding decision',()=>{const p=page(1,[item('決定する。',20,20),item('(裁判長裁判官 甲',20,40),item('裁判官 乙)',25,60)]);assert.deepEqual(texts([p]),['決定する。','(裁判長裁判官 甲\n 裁判官 乙)']);});
  test('short completed line at a page boundary begins new paragraph',()=>{const a=page(1,[item('長い本文の途中で次の行へ',20,20),item('終わり。',20,40)]),b=page(2,[item('別の段落',20,20)]);assert.deepEqual(texts([a,b]),['長い本文の途中で次の行へ終わり。','別の段落']);});
  test('unresolved Latin line boundary is preserved and warned',()=>{const p=page(1,[item('first',20,20,25),item('word',20,40,20)]);assert.deepEqual(texts([p]),['first\nword']);assert.ok(p.issues.some(s=>s.includes('英数')));});
  test('repeated large interior gaps and near-band underline candidate are flagged',()=>{const p=page(1,[item('甲乙',20,20),item('丙丁',120,20),item('戊己',20,40),item('庚辛',120,40)], [{x0:20,x1:40,y0:24,y1:24}]);assert.ok(p.issues.some(s=>s.includes('複数段')));assert.ok(p.issues.some(s=>s.includes('下線')));});
});

describe('Geometry and column gap diagnostics', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const { makePage,documentBlocks,canExportText } = _m2;
  const item=(text,x,y,width=Array.from(text).length*10)=>({text,x,y,width,height:10,dir:'ltr',hasEOL:false,transform:[10,0,0,10,x,y]});
  const page=(raw,paths=[])=>makePage(1,200,200,raw,{data:new Uint8ClampedArray(600*600*4).fill(255),width:600,height:600,scale:3},paths);
  test('overlapping text is retained without claiming complete conversion',()=>{
   const raw=[item('甲乙',20,40),item('丙丁',30,40)];const p=page(raw);const blocks=documentBlocks([p],new Map());
   assert.equal(blocks.flatMap(b=>b.parts).map(p=>p.text).join(''),'甲乙丙丁');assert.deepEqual(p.raw,raw);
   assert.ok(p.issues.some(s=>s.includes('重複')));assert.equal(canExportText([p]),true);
  });
  test('unresolved thick independent horizontal mark is not silently omitted',()=>{
   const p=page([item('甲乙丙丁',20,40)],[{x0:20,x1:60,y0:41,y1:44}]);
   assert.ok(p.issues.some(s=>s.includes('下線')));assert.equal(canExportText([p]),true);assert.equal(p.lines[0].parts.some(x=>x.underline),false);
  });
  test('ordinary adjacent text and remote heavy frame remain usable',()=>{
   const p=page([item('甲乙',20,40),item('丙丁',40,40)],[{x0:10,x1:100,y0:10,y1:14}]);assert.deepEqual(p.issues,[]);assert.equal(canExportText([p]),true);
  });
  test('wide synthetic PDF.js space items cannot hide repeated columns',()=>{
   const p=page([item('左一',20,40),item(' ',40,40,80),item('右一',120,40),item('左二',20,60),item(' ',40,60,80),item('右二',120,60)]);
   assert.ok(p.issues.some(s=>s.includes('複数段')));assert.equal(canExportText([p]),true);
   assert.equal(p.lines[0].parts.map(x=>x.text).join(''),'左一'+'　'.repeat(8)+'右一');
  });
  test('independent heading spacing is not a repeated body column gap',()=>{
   const p=page([item('主',20,20),item(' ',30,20,80),item('文',110,20),item('通常本文',20,40),item('理',20,60),item(' ',30,60,80),item('由',110,60),item('理由本文',20,80)]);
   assert.deepEqual(p.issues,[]);assert.equal(canExportText([p]),true);
  });
});
