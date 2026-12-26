import { describe } from 'node:test';
import * as _m0 from 'node:test';
import * as _m1 from 'node:assert/strict';
import * as _m2 from '../../../extension/js/pdf/source-glyphs.js';
import * as _m3 from '../../../extension/js/layout/core.js';
import * as _m4 from 'node:fs';

describe('Quoted hanging wraps', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const { sourceLayoutEvidence } = _m2;
  const { documentBlocks } = _m3;
  const ops=Object.fromEntries(['beginText','endText','setFont','setTextMatrix','showText'].map((x,i)=>[x,i+1]));
  const font={fontMatrix:[.001,0,0,.001,0,0],vertical:false,isType3Font:false,isInvalidPDFjsFont:false};
  const ordinary=[['「会議の資料',40,30],['甲乙　確認した。',70,50],['丙丁　さらに詳しい事情を示すための説明をここに記載し',70,70],['その続きを示す。」',90,90]];
  function fixture(rows=ordinary,opts={}){
   const page={number:2,width:500,height:600,raw:[],paths:[],lines:[],issues:[],...opts};
   const commands=[['beginText'],['setFont',['f',10]]];
   for(const [i,[text,x,y,source=text]] of rows.entries()){
    const w=Array.from(text).length*10;
    page.raw.push({text,x,y,width:w,height:10,dir:'ltr',hasEOL:true,transform:[10,0,0,10,x,600-y],fontName:'f'});
    page.lines.push({x0:x,x1:x+w,y,height:10,kind:'body',bands:[],parts:[{text,underline:false,origin:'extracted',item:i,start:0,end:text.length,page:2,line:i+1}]});
    commands.push(['setTextMatrix',[[1,0,0,1,x,600-y]]],['showText',[Array.from(source,unicode=>({unicode,width:1000,isSpace:unicode===' '}))]]);
   }
   commands.push(['endText']);const list={fnArray:commands.map(([n])=>ops[n]),argsArray:commands.map(([,a])=>a??[])};
   return {page,list};
  }
  const proof=({page,list})=>sourceLayoutEvidence(page,list,ops,(x,y)=>[x,600-y],()=>font);
  const edit=(i,fn)=>ordinary.map((r,j)=>j===i?fn(r):r);
  test('source glyphs prove the hanging column at the start of the literal separator',()=>{const f=fixture();assert.equal(proof(f).labelColumns.get(3),90);});
  test('translation preserves the original-relative column',()=>{const f=fixture(ordinary.map(([s,x,y])=>[s,x+11,y+23]));assert.equal(proof(f).labelColumns.get(3),101);});
  for(const [name,rows] of [
   ['missing quote close',edit(3,([s,x,y])=>[s.slice(0,-1),x,y])],
   ['extra content after quote close',edit(3,([s,x,y])=>[s+'続く',x,y])],
   ['different pitch',edit(3,([s,x,y])=>[s,x,y+.1])],
   ['different separator column',edit(3,([s,x,y])=>[s,x+.1,y])],
   ['no source literal whitespace',edit(2,([s,x,y])=>[s,x,y,s.replace('　','')])],
   ['same label',edit(2,([s,x,y])=>[s.replace('丙丁','甲乙'),x,y])],
   ['first field not finished',edit(1,([s,x,y])=>[s.replace('。',''),x,y])],
   ['second field already finished',edit(2,([s,x,y])=>[s+'。',x,y])],
   ['no opening quote',edit(0,([s,x,y])=>[s.slice(1),x,y])],
   ['heading not left of label fields',edit(0,([s,x,y])=>[s,100,y])]
  ])test('refuse '+name,()=>assert.equal(proof(fixture(rows)).labelColumns.size,0));
  test('existing product projection joins only the evidenced hanging line with paragraph ON',()=>{
   const f=fixture(),e=proof(f);assert.equal(e.labelColumns.get(3),90);
   for(let i=0;i<8;i++){
    const page=structuredClone(f.page),options={leading:!!(i&1),internal:!!(i&2),paragraph:!!(i&4)};
    const blocks=documentBlocks([page],new Map(),options,new Map(),new Map(),new Map([[2,e.labelColumns]]));
    const block=line=>blocks.findIndex(b=>b.parts.some(p=>p.line===line&&p.page===2&&p.origin==='extracted'));
    assert.ok(block(3)>=0&&block(4)>=0);assert.equal(block(3)===block(4),options.paragraph);
    assert.notEqual(block(2),block(3));assert.deepEqual(blocks.flatMap(b=>b.parts.filter(p=>p.origin==='extracted')),f.page.lines.flatMap(l=>l.parts));
   }
  });
});

describe('Completed-row wrap continuations', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const { documentBlocks } = _m3;
  const row=(text,x0,x1,y)=>({x0,x1,y,height:10,kind:'body',bands:[],parts:[{text,underline:false,origin:'extracted',item:0,start:0,end:text.length,page:1,line:0}]});
  function fixture(){
   const lines=[row('ここでは事情の全体を詳細に述べている',40,350,20),row('前の事情を踏まえて判断することはできない。',40,350,40),row('また、別の事情についてもその証拠に照らして',40,350,60),row('検討したことを明らかにする。',40,210,80),row('　',40,50,100),row('次の段落の冒頭からその事情を詳細に述べる',50,350,120),row('その事情を踏まえて検討する。',40,220,140)];
   // This is a visible short nonempty row rather than a blank paragraph marker.
   lines[4]=row('別の見出し',40,90,100);
   for(const [i,r] of lines.entries()){r.parts[0].line=i+1;r.parts[0].item=i;}
   const page={number:1,width:400,height:500,raw:lines.map(r=>({text:r.parts[0].text})),lines,paths:[],issues:[]};
   return page;
  }
  function join(p,opt){const blocks=documentBlocks([p],new Map(),opt);return blocks.some(b=>b.parts.some(x=>x.line===2)&&b.parts.some(x=>x.line===3));}
  const settings=Array.from({length:8},(_,i)=>({leading:!!(i&1),internal:!!(i&2),paragraph:!!(i&4)}));
  test('R073 C: repeated full-row wrap and distinct first-line return proves completed-row continuation',()=>{for(const opt of settings)assert.equal(join(fixture(),opt),opt.paragraph);});
  for(const [name,alter] of [ ['no indent evidence',p=>p.lines[5].x0=40],['short preceding row',p=>p.lines[1].x1=200],['next is numbered',p=>p.lines[2].parts[0].text='１　別の事項'],['uneven pitch',p=>p.lines[2].y+=5],['no repeated wrap',p=>{p.lines[0].x1=100;p.lines[2].x1=120;}],['generic unresolved order',p=>p.issues.push('複数段・表の可能性: 読み順未解決')],['target row warning',p=>p.issues.push('行3: 文字項目の重複・読み順未解決')],['unknown row address',p=>p.issues.push('行99: 文字項目の重複・読み順未解決')]])test('R073 C: remain separate with '+name,()=>{const p=fixture();alter(p);assert.equal(join(p,settings[7]),false);});
});

describe('Framed case title and unnumbered disposition wraps', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const { readFileSync } = _m4;
  const { documentBlocks } = _m3;
  const fixtures=JSON.parse(readFileSync(new URL('../../fixtures/boundary-layout-078.json',import.meta.url),'utf8'));
  function page(id){const f=fixtures[id];return {number:1,width:f.width,height:f.height,paths:f.paths,issues:[],raw:f.rows.map(r=>({text:r.text,x:r.x0,y:r.y,width:r.x1-r.x0,height:r.height,dir:'ltr',hasEOL:true,transform:[r.height,0,0,r.height,r.x0,r.y]})),lines:f.rows.map(({text,...r},i)=>({...r,bands:[],parts:[{text,underline:false,origin:'extracted',item:i,start:0,end:text.length,page:1,line:i+1}]})),...(f.imageBands?{image:{width:1,height:1,dataUrl:'data:image/png;base64,AA=='}}:{})};}
  function check(id,a,b,join,edit=()=>{},bands=fixtures[id].imageBands){for(let mask=0;mask<8;mask++){const p=page(id);edit(p);const before=structuredClone(p),opt={leading:!!(mask&1),internal:!!(mask&2),paragraph:!!(mask&4)};const blocks=documentBlocks([p],new Map(),opt,new Map(),new Map(bands?[[1,bands]]:[]));const at=n=>blocks.findIndex(block=>block.parts.some(x=>x.origin==='extracted'&&x.line===n));assert.ok(at(a)>-1&&at(b)>-1);assert.equal(at(a)===at(b),join&&opt.paragraph,`${id} ${a}:${b}, mask ${mask}`);assert.deepEqual(blocks.flatMap(b=>b.parts.filter(x=>x.origin==='extracted')),before.lines.flatMap(l=>l.parts));assert.deepEqual(p.raw,before.raw);}}
  for(const id of ['89036','82557'])test('framed case title continuation '+id,()=>{check(id,1,2,true);check(id,2,3,false);});
  test('case title requires actual frame and alignment',()=>{check('89036',1,2,false,p=>{p.paths=[];});check('82557',1,2,false,p=>{p.lines[1].x0+=30;});});
  test('single-stroke rectangle frame (97107 pattern) joins wrapped case title lines including 4-line frames',async()=>{
    const {extractPaths}=await import('../../../extension/js/pdf/paths.js');
    const ops={save:10,restore:11,transform:12,constructPath:91,stroke:20,closeStroke:21,fill:22,setStrokeRGBColor:58,setLineWidth:2,paintFormXObjectBegin:74,paintFormXObjectEnd:75,beginGroup:76,endGroup:77,beginAnnotation:80,endAnnotation:81};
    const rect=(x,y,w,h)=>[ops.stroke,[new Float32Array([0,x,y,1,x+w,y,1,x+w,y+h,1,x,y+h,4])],new Float32Array([x,y,x+w,y+h])];
    const vec=extractPaths({fnArray:[ops.setLineWidth,ops.setStrokeRGBColor,ops.constructPath],argsArray:[[0.5],['#000000'],rect(85.05,663.97,454.05,78.7)]},ops,(x,y)=>[x,841.92-y]);
    assert.equal(vec.frames.length,1);
    const openVec=extractPaths({fnArray:[ops.setLineWidth,ops.setStrokeRGBColor,ops.constructPath],argsArray:[[0.5],['#000000'],[ops.stroke,[new Float32Array([0,85.05,663.97,1,539.1,663.97,1,539.1,742.67,1,85.05,742.67])],new Float32Array([85.05,663.97,539.1,742.67])]]},ops,(x,y)=>[x,841.92-y]);
    assert.equal(openVec.frames.length,0);
    const make97107=(rows,frames)=>({number:1,width:595.32,height:841.92,paths:[],frames,issues:[],raw:rows.map(r=>({text:r.text,x:r.x0,y:r.y,width:r.x1-r.x0,height:12,dir:'ltr',hasEOL:true,transform:[12,0,0,12,r.x0,r.y]})),lines:rows.map((r,i)=>({x0:r.x0,x1:r.x1,y:r.y,height:12,kind:r.kind??'body',bands:[],parts:[{text:r.text,underline:false,origin:'extracted',item:i,start:0,end:r.text.length,page:1,line:i+1}]}))});
    const rows3=[
      {x0:91.224,x1:532.57,y:117.38,text:'令和７年（許）第２３号　手数料還付申立て却下決定に対する抗告棄却決定に対'},
      {x0:91.224,x1:188.90,y:142.94,text:'する許可抗告事件'},
      {x0:91.224,x1:299.33,y:168.62,text:'令和８年９月３０日　第二小法廷決定 '},
      {x0:232.25,x1:317.69,y:220.70,kind:'heading',text:'主　　　　　文'},
      {x0:170.78,x1:391.14,y:246.38,text:'原決定を破棄し、原々決定を取り消す。'},
    ];
    for(let mask=0;mask<8;mask++){
      const opt={leading:!!(mask&1),internal:!!(mask&2),paragraph:!!(mask&4)};
      const bs=documentBlocks([make97107(rows3,vec.frames)],new Map(),opt);
      const at=n=>bs.findIndex(b=>b.parts.some(x=>x.origin==='extracted'&&x.line===n));
      assert.equal(at(1)===at(2),opt.paragraph,`97107 join mask ${mask}`);
      assert.notEqual(at(2),at(3),`97107 date separate mask ${mask}`);
      const noFrame=documentBlocks([make97107(rows3,[])],new Map(),opt);
      const atN=n=>noFrame.findIndex(b=>b.parts.some(x=>x.origin==='extracted'&&x.line===n));
      assert.notEqual(atN(1),atN(2),`97107 without frame mask ${mask}`);
    }
    const vec4=extractPaths({fnArray:[ops.setLineWidth,ops.setStrokeRGBColor,ops.constructPath],argsArray:[[0.5],['#000000'],rect(85.05,638.0,454.05,104.67)]},ops,(x,y)=>[x,841.92-y]);
    assert.equal(vec4.paths.length,0);assert.equal(vec4.frames.length,1);
    const rows4=[
      {x0:91.224,x1:532.57,y:117.38,text:'令和７年（許）第２３号　手数料還付申立て却下決定に対する抗告棄却決定に対'},
      {x0:91.224,x1:532.57,y:142.94,text:'する特別抗告及び許可抗告事件の申立て却下決定に対するさらなる抗告棄却決定'},
      {x0:91.224,x1:200.00,y:168.50,text:'に対する許可抗告事件'},
      {x0:91.224,x1:299.33,y:194.06,text:'令和８年９月３０日　第二小法廷決定'},
      {x0:232.25,x1:317.69,y:245.00,kind:'heading',text:'主　　　　　文'},
    ];
    const bs4=documentBlocks([make97107(rows4,vec4.frames)],new Map(),{leading:true,internal:true,paragraph:true});
    const at4=n=>bs4.findIndex(b=>b.parts.some(x=>x.origin==='extracted'&&x.line===n));
    assert.equal(at4(1),at4(2));assert.equal(at4(2),at4(3));assert.notEqual(at4(3),at4(4));
  });
  for(const id of ['88206','93104'])test('unnumbered disposition wrap '+id,()=>check(id,4,5,true));
  test('completed distinct disposition orders stay distinct',()=>{check('93104',5,6,false);check('93104',6,7,false);});
  test('disposition scope excludes unknown image bands and intersecting image',()=>{check('93104',4,5,false,()=>{},[]);check('93104',4,5,false,()=>{},[{x0:170,x1:220,y0:205,y1:220}]);});
});

describe('Parenthetic and terminal disposition wraps', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const { readFileSync } = _m4;
  const { documentBlocks } = _m3;
  const fixtures=JSON.parse(readFileSync(new URL('../../fixtures/wrap-079.json',import.meta.url),'utf8'));
  function replay(id,mask,edit=()=>{}){const f=structuredClone(fixtures[id]);edit(f.pages,f.maps);const map=(k,nested=false)=>new Map(nested?f.maps[k].map(([p,r])=>[p,new Map(r)]):f.maps[k]);return documentBlocks(f.pages,map('CPV_SOURCE_FONT_WIDTHS'),{leading:!!(mask&1),internal:!!(mask&2),paragraph:!!(mask&4)},map('CPV_SOURCE_LEADING',true),map('CPV_IMAGE_BANDS'),map('CPV_LABEL_COLUMNS',true));}
  const at=(blocks,p,l)=>blocks.findIndex(b=>b.parts.some(x=>x.origin==='extracted'&&x.page===p&&x.line===l&&/\S/u.test(x.text)));
  function check(id,a,b,join,edit){for(let mask=0;mask<8;mask++){const bs=replay(id,mask,edit);const x=at(bs,...a),y=at(bs,...b);assert.ok(x>=0&&y>=0);assert.equal(x===y,join&&!!(mask&4),`${id} ${a} -> ${b} mask ${mask}`);}}
  test('dependent phrase after parenthetic note stays in paragraph',()=>check('94080',[1,10],[1,11],true));
  test('parenthetic continuation cannot override reading-order warning',()=>check('94080',[1,10],[1,11],false,p=>p[0].issues.push('行11: 文字項目の重複・読み順未解決')));
  test('terminal numbered disposition follows proved siblings',()=>check('90053',[1,17],[1,18],true));
  test('numbered disposition continues across physical page edge and all hanging rows',()=>{check('92198',[2,24],[3,12],true);check('92198',[3,12],[3,13],false);});
  test('numbered terminal item with uncertain target row stays separate',()=>check('90053',[1,17],[1,18],false,p=>p[0].issues.push('行18: 文字項目の重複・読み順未解決')));

  test('R081 ordinary numbered body continuation is proved locally only on a page-wide column-warning page',()=>{
   for(let mask=0;mask<8;mask++){
    const joined=at(replay('94080',mask),2,3),continued=at(replay('94080',mask),2,4);
    assert.ok(joined>=0&&continued>=0);
    assert.equal(joined===continued,!!(mask&4),`94080 mask ${mask}`);
    const withoutPageWarning=at(replay('94080',mask,(pages)=>{pages[1].issues=pages[1].issues.filter(issue=>issue!=='複数段・表の可能性: 読み順未解決');}),2,3);
    const withoutPageWarningNext=at(replay('94080',mask,(pages)=>{pages[1].issues=pages[1].issues.filter(issue=>issue!=='複数段・表の可能性: 読み順未解決');}),2,4);
    assert.notEqual(withoutPageWarning,withoutPageWarningNext,`no page-wide warning mask ${mask}`);
   }
  });
  test('R081 ordinary numbered body continuation retains row-specific and physical barriers',()=>{
   const edits=[
    pages=>pages[1].issues.push('行4: 文字項目の重複・読み順未解決'),
    pages=>{pages[1].image={width:1,height:1,dataUrl:'data:image/png;base64,AA=='};},
    pages=>{pages[1].physicalTables=[{xs:[],ys:[],rows:[],boundarySpaces:[]}];}
   ];
   for(const edit of edits){
    const blocks=replay('94080',4,(pages)=>edit(pages));
    assert.notEqual(at(blocks,2,3),at(blocks,2,4));
   }
  });
  test('R082 proved numbered continuation is not an in-paragraph indentation',()=>{
   for(let mask=0;mask<8;mask++){
    const blocks=replay('94080',mask),a=at(blocks,2,3),b=at(blocks,2,4);
    assert.ok(a>=0&&b>=0);
    assert.equal(a===b,!!(mask&4),`paragraph mask ${mask}`);
    const spaces=blocks[b].parts.filter(p=>p.page===2&&p.line===4&&p.origin==='geometry'&&p.item===undefined).map(p=>p.text).join('');
    assert.equal(spaces,(mask&1)&&!(mask&4)?'　　':'',`physical indentation must not become internal space, mask ${mask}`);
    if(mask&4)assert.match(blocks[a].parts.map(p=>p.text).join(''),/認容することとして/);
   }
  });
});

describe('Terminal enumeration source proof', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const { readFileSync } = _m4;
  const { documentBlocks } = _m3;
  const fixture=JSON.parse(readFileSync(new URL('../../fixtures/terminal-enumeration-086.json',import.meta.url),'utf8'));
  const nested=v=>new Map(v.map(([p,r])=>[p,new Map(r)]));
  function project(mask,alter=()=>{}){
   const pages=structuredClone(fixture.pages),v=fixture.maps;
   const leading=nested(v.CPV_SOURCE_LEADING);alter(pages,leading);
   return documentBlocks(pages,new Map(v.CPV_SOURCE_FONT_WIDTHS),{leading:!!(mask&1),internal:!!(mask&2),paragraph:!!(mask&4)},leading,new Map(v.CPV_IMAGE_BANDS),nested(v.CPV_LABEL_COLUMNS));
  }
  function joined(blocks,page,a,b){const at=r=>blocks.findIndex(x=>x.parts.some(t=>t.page===page&&t.line===r&&t.origin==='extracted'&&t.text.trim()));const i=at(a),j=at(b);assert.ok(i>=0&&j>=0);return i===j;}
  for(let mask=0;mask<8;mask++)test(`terminal item source proof ${mask}`,()=>{
   const blocks=project(mask);assert.equal(joined(blocks,2,28,29),!!(mask&4));assert.equal(joined(blocks,4,15,16),false);
   if(mask&4){const parts=blocks.find(b=>b.parts.some(p=>p.page===2&&p.line===29&&p.origin==='extracted')).parts;assert.match(parts.map(p=>p.text).join(''),/数パーセントの配当金/);}
  });
  const negatives=[
   ['row warning',(p)=>p[1].issues.push('行29: 文字項目の重複・読み順未解決')],
   ['start warning',(p)=>p[1].issues.push('行28: 文字項目の重複・読み順未解決')],
   ['sibling warning',(p)=>p[1].issues.push('行26: 文字項目の重複・読み順未解決')],
   ['different label endpoint',(p)=>{p[1].raw[51].width+=1;}],
   ['wrong ordinal',(p)=>{p[1].lines[24].parts[0].text='⑴';p[1].raw[46].text='⑴';}],
   ['different pitch',(p)=>{p[1].lines[25].y+=3;}],
   ['explicit leading',(_p,l)=>{l.get(2).set(29,{x0:106.1,x1:118.1,advances:[12]});}],
   ['unproved footer',(p)=>{p[1].lines[29].kind='body';p[1].lines[29].parts[0].text='別の本文';}],
   ['incomplete final sentence',(p)=>{p[1].lines[28].parts[0].text=p[1].lines[28].parts[0].text.slice(0,-1)+'と';}],
  ];
  for(const [name,alter] of negatives)test(`terminal proof rejects ${name}`,()=>assert.equal(joined(project(7,alter),2,28,29),false));
});

describe('Multi-case framed title, terminal appendix hanging, cross-page naming, and pitch-backed disposition', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const { documentBlocks } = _m3;
  const W = '　';
  const textOf = (b) => b.parts.map((p) => p.text).join('');
  const makeLine = (pageNum, idx, { x0, x1, y, height = 12, kind = 'body', text, fontName = 'f1' }) => ({
    x0,
    x1,
    y,
    height,
    kind,
    bands: [],
    parts: [{ text, underline: false, origin: 'extracted', item: idx, start: 0, end: text.length, page: pageNum, line: idx + 1 }],
    _raw: { text, x: x0, y, width: x1 - x0, height, dir: 'ltr', hasEOL: true, transform: [height, 0, 0, height, x0, y], fontName },
  });
  const makePageObj = (number, specs, extra = {}) => {
    const built = specs.map((s, i) => makeLine(number, i, s));
    return {
      number,
      width: 595.32,
      height: 841.92,
      paths: [],
      issues: [],
      raw: built.map((l) => l._raw),
      lines: built.map(({ _raw, ...l }) => l),
      ...extra,
    };
  };

  test('97313 p1: framedTitleWraps joins comma-separated multiple case numbers inside single-stroke frame', () => {
    const p1 = makePageObj(
      1,
      [
        { x0: 91.22, x1: 532.76, y: 137.5, text: '令和６年（行ツ）第１９３号、同年（行ヒ）第２３０号　受刑者選挙権確認等請' },
        { x0: 91.22, x1: 127.7, y: 163.06, text: '求事件' },
        { x0: 91.22, x1: 287.09, y: 188.62, text: '令和８年１１月１８日　大法廷判決' },
        { x0: 232.25, x1: 317.69, y: 241.5, kind: 'heading', text: '主　　　　　文' },
        { x0: 170.9, x1: 476.88, y: 267.1, text: '１　上告を棄却する。' },
      ],
      { frames: [{ x0: 85.05, x1: 539.1, y0: 119.35, y1: 198.05 }] },
    );
    for (let mask = 0; mask < 8; mask++) {
      const opt = { leading: !!(mask & 1), internal: !!(mask & 2), paragraph: !!(mask & 4) };
      const bs = documentBlocks([structuredClone(p1)], new Map(), opt);
      const texts = bs.map(textOf);
      assert.equal(
        texts.some((t) => t.includes('受刑者選挙権確認等請求事件')),
        opt.paragraph,
        `97313 title mask ${mask}`,
      );
      assert.ok(texts.some((t) => t === '令和８年１１月１８日　大法廷判決'));
    }
    // Negative control: without frame, must not join
    const noFrame = structuredClone(p1);
    delete noFrame.frames;
    assert.ok(!documentBlocks([noFrame], new Map()).map(textOf).some((t) => t.includes('受刑者選挙権確認等請求事件')));
  });

  test('97206 p14 & 97204 p15: document-end numbered hanging item joins with and without hanging siblings', () => {
    const p97206 = makePageObj(14, [
      { x0: 85.1, x1: 534.58, y: 116.4, text: '３　神戸市長田福祉事務所長が平成２７年３月２６日付けで上告人Ｘ３に対してし' },
      { x0: 97.34, x1: 182.78, y: 142.0, text: 'た保護変更決定' },
      { x0: 85.1, x1: 534.55, y: 167.6, text: '４　神戸市須磨福祉事務所長が平成２７年４月１日付けで上告人Ｘ４に対してした' },
      { x0: 97.34, x1: 170.54, y: 193.2, text: '保護変更決定' },
      { x0: 85.1, x1: 534.43, y: 218.8, text: '５　尼崎市福祉事務所長が平成２７年３月１９日付けで上告人Ｘ５に対してした保' },
      { x0: 97.34, x1: 158.3, y: 244.4, text: '護変更決定' },
      { x0: 85.1, x1: 534.43, y: 270.0, text: '７　尼崎市福祉事務所長が平成２７年３月１９日付けで上告人Ｘ７に対してした保' },
      { x0: 97.34, x1: 158.3, y: 295.6, text: '護変更決定' },
      { x0: 294.89, x1: 328.97, y: 785.5, kind: 'footer', text: '- 14 -' },
    ]);
    const t97206 = documentBlocks([p97206], new Map()).map(textOf);
    assert.ok(t97206.some((t) => t.endsWith('上告人Ｘ７に対してした保護変更決定')), `97206 item 7: ${JSON.stringify(t97206)}`);

    const p97204 = makePageObj(15, [
      { x0: 85.1, x1: 473.04, y: 116.4, text: '６　秋田市福祉事務所長が上告人Ｘ６に対してした次の各保護変更決定' },
      { x0: 97.34, x1: 305.25, y: 142.0, text: '⑴　平成２５年７月２６日付けのもの' },
      { x0: 85.1, x1: 473.04, y: 193.2, text: '７　秋田市福祉事務所長が上告人Ｘ７に対してした次の各保護変更決定' },
      { x0: 97.34, x1: 305.25, y: 218.8, text: '⑴　平成２５年７月２６日付けのもの' },
      { x0: 85.1, x1: 538.3, y: 449.2, text: '１０　秋田市福祉事務所長が平成２７年３月２７日付けで上告人Ｘ１０に対してし' },
      { x0: 97.34, x1: 182.78, y: 474.8, text: 'た保護変更決定' },
      { x0: 294.89, x1: 328.97, y: 785.5, kind: 'footer', text: '- 15 -' },
    ]);
    const t97204 = documentBlocks([p97204], new Map()).map(textOf);
    assert.ok(t97204.some((t) => t.endsWith('上告人Ｘ１０に対してした保護変更決定')), `97204 item 10: ${JSON.stringify(t97204)}`);

    // Negative control: sentence-ending final paragraph without hanging siblings must NOT join
    const pNeg = makePageObj(15, [
      { x0: 85.1, x1: 473.04, y: 116.4, text: '６　秋田市福祉事務所長が上告人Ｘ６に対してした次の各保護変更決定' },
      { x0: 85.1, x1: 473.04, y: 142.0, text: '７　秋田市福祉事務所長が上告人Ｘ７に対してした次の各保護変更決定' },
      { x0: 85.1, x1: 538.3, y: 167.6, text: '１０　秋田市福祉事務所長が平成２７年３月２７日付けで上告人Ｘ１０に対してし' },
      { x0: 97.34, x1: 240.0, y: 193.2, text: 'これは独立した末尾文である。' },
      { x0: 294.89, x1: 328.97, y: 785.5, kind: 'footer', text: '- 15 -' },
    ]);
    const tNeg = documentBlocks([pNeg], new Map()).map(textOf);
    assert.ok(!tNeg.some((t) => t.includes('対してしこれは独立')), `sentence-ending tail must stay separate: ${JSON.stringify(tNeg)}`);
  });

  test('97313 p44-45: cross-page multi-line parenthesized judge signature strips Tc spaces and joins across page', async () => {
    const { sourceLayoutEvidence } = await import('../../../extension/js/pdf/source-glyphs.js');
    const ops = Object.fromEntries(
      ['save', 'restore', 'transform', 'beginText', 'endText', 'setFont', 'setTextMatrix', 'setCharSpacing', 'showText'].map((n, i) => [n, i + 1]),
    );
    const font = () => ({ fontMatrix: [0.001, 0, 0, 0.001, 0, 0], vertical: false, isType3Font: false, isInvalidPDFjsFont: false });
    const view = (x, y) => [x, 841.92 - y];
    const glyph = (unicode, width = unicode === ' ' ? 500 : 1000) => ({ unicode, width, isSpace: unicode === ' ' });
    const rowOps = (x, pdfY, text, tc = 0) => [
      ['beginText', []],
      ['setFont', ['f1', 12]],
      ['setCharSpacing', [tc]],
      ['setTextMatrix', [[1, 0, 0, 1, x, pdfY]]],
      ['showText', [Array.from(text, (c) => glyph(c))]],
      ['endText', []],
    ];
    const mkList = (cmds) => ({ fnArray: cmds.map(([n]) => ops[n]), argsArray: cmds.map(([, a]) => a) });

    // Page 44 bottom: 1.56 Tc causes synthetic spaces in raw text; ends with trailing spaces
    const raw44 = '( 裁 判 長 裁 判 官　 今 崎 幸 彦　 裁 判 官　 三 浦　 守　 裁 判 官';
    const src44 = '(裁判長裁判官 今崎幸彦 裁判官 三浦 守 裁判官  ';
    const p44 = makePageObj(44, [
      { x0: 85.1, x1: 538.39, y: 730.9, text: '以上によれば、本件規定は過剰な制限であって違憲であると考える。' },
      { x0: 85.1, x1: 538.54, y: 756.46, text: raw44 },
      { x0: 294.89, x1: 328.97, y: 785.5, kind: 'footer', text: '- 44 -' },
    ]);
    // Page 45 top: 3 lines closing with )
    const src45a = '岡村和美 裁判官 安浪亮介 裁判官 ';
    const src45b = '尾島 明 裁判官 宮川美津子 裁判官 ';
    const src45c = '中村 愼 裁判官 阿多博文)';
    const p45 = makePageObj(45, [
      { x0: 85.1, x1: 538.54, y: 116.42, text: '岡村和美　裁判官　安浪亮介　裁判官' },
      { x0: 85.1, x1: 538.54, y: 141.98, text: '尾島　明　裁判官　宮川美津子　裁判官' },
      { x0: 85.1, x1: 471.34, y: 167.66, text: '中村　愼　裁判官　阿多博文)' },
      { x0: 294.89, x1: 328.97, y: 785.5, kind: 'footer', text: '- 45 -' },
    ]);

    const namingState = { active: false, proved: true, run: [] };
    sourceLayoutEvidence(p44, mkList(rowOps(85.1, 841.92 - 756.46, src44, 1.56)), ops, view, font, false, undefined, namingState);
    assert.equal(namingState.active, true);
    assert.equal(p44.lines[1].sourceGlyphs, undefined, 'unclosed page-end naming waits for closing page');
    sourceLayoutEvidence(
      p45,
      mkList([
        ...rowOps(85.1, 841.92 - 116.42, src45a, 0.6),
        ...rowOps(85.1, 841.92 - 141.98, src45b, 0.6),
        ...rowOps(85.1, 841.92 - 167.66, src45c, 0.24),
      ]),
      ops,
      view,
      font,
      false,
      undefined,
      namingState,
    );
    assert.equal(namingState.active, false);
    assert.ok(p44.lines[1].sourceGlyphs && p45.lines[0].sourceGlyphs && p45.lines[2].sourceGlyphs);

    const joined = documentBlocks([structuredClone(p44), structuredClone(p45)], new Map()).map(textOf);
    assert.equal(joined.length, 2, `expected 2 blocks (body + single naming), got ${JSON.stringify(joined)}`);
    assert.match(joined[1], /^\(裁判長裁判官.+今崎幸彦.+岡村和美.+尾島.+阿多博文\)$/u);
    assert.ok(!joined[1].includes('裁 判'), 'Tc intra-word spaces must be removed');
    assert.ok(!joined[1].includes('\n'), 'proved cross-page & multi-line naming must join without line breaks');

    const offPara = documentBlocks([structuredClone(p44), structuredClone(p45)], new Map(), { leading: true, internal: true, paragraph: false }).map(textOf);
    assert.equal(offPara.length, 5, 'paragraph OFF must retain 4 separate naming rows');
    assert.ok(!offPara[1].includes('裁 判'), 'internal ON must still clean Tc spaces even when paragraph OFF');
  });

  test('97650 & 97635: pitch-backed disposition indent and unnumbered disposition wrap inside numbered disposition', () => {
    const bodyPitchLines = [
      { x0: 97.34, x1: 538.39, y: 310, text: '検察官の上告趣意のうち、判例違反をいう点は事案を異にする判例を引用するものであ' },
      { x0: 85.1, x1: 538.39, y: 335.6, text: 'って本件に適切でなく、その余は単なる法令違反、事実誤認の主張にすぎない。' },
      { x0: 97.34, x1: 538.39, y: 361.2, text: '検察官及び弁護人の各所論に鑑み、原判決が本件各詐欺及び各窃盗につき無罪と' },
      { x0: 85.1, x1: 513.91, y: 386.8, text: 'した点に関し職権で判断する。' },
      { x0: 97.34, x1: 538.39, y: 412.4, text: '本件各公訴事実の要旨は、被告人が共謀の上、各被害者らからキャッシュカードを' },
      { x0: 85.1, x1: 513.91, y: 438.0, text: 'だまし取り現金を引き出したというものである。' },
    ];
    // 97650: single unnumbered disposition at x0=170.90 (7 * 12.24 from 85.104) with fontSpaceWidths={'f1': 12}
    const p97650 = makePageObj(1, [
      { x0: 91.22, x1: 532.59, y: 117.4, text: '令和８年（あ）第４７３号　組織的な犯罪の処罰及び犯罪収益の規制等に関する' },
      { x0: 91.22, x1: 262.61, y: 143.0, text: '法律違反、詐欺、窃盗被告事件' },
      { x0: 91.22, x1: 311.57, y: 168.6, text: '令和８年１２月１４日　第二小法廷決定' },
      { x0: 232.25, x1: 317.69, y: 220.7, kind: 'heading', text: '主　　　　　文' },
      { x0: 170.9, x1: 305.52, y: 246.3, text: '本件各上告を棄却する。' },
      { x0: 232.25, x1: 317.69, y: 271.9, kind: 'heading', text: '理　　　　　由' },
      ...bodyPitchLines,
    ]);
    const t97650 = documentBlocks([p97650], new Map([['f1', 1000]])).map(textOf);
    assert.ok(t97650.includes(W.repeat(7) + '本件各上告を棄却する。'), `97650 indent: ${JSON.stringify(t97650)}`);

    // 97635: mixed numbered + unnumbered disposition with 12.24pt pitch and L06->L07 wrap
    const p97635 = makePageObj(1, [
      { x0: 91.22, x1: 348.46, y: 117.4, text: '令和６年（受）第２４３３号　求償金請求事件' },
      { x0: 91.22, x1: 311.57, y: 143.0, text: '令和８年１２月１５日　第三小法廷判決' },
      { x0: 232.25, x1: 317.69, y: 193.2, kind: 'heading', text: '主　　　　　文' },
      { x0: 170.9, x1: 476.88, y: 218.8, text: '１　原判決主文第４項のうち被上告人の上告人に対する' },
      { x0: 195.38, x1: 427.92, y: 244.4, text: '請求に関する部分を次のとおり変更する。' },
      { x0: 195.38, x1: 476.88, y: 270.0, text: '第１審判決主文第２項のうち上記請求に関する部分' },
      { x0: 195.38, x1: 330.0, y: 295.6, text: 'を次のとおり変更する。' },
      { x0: 183.14, x1: 476.92, y: 321.2, text: '⑴　上告人は、被上告人に対し、９２５万８０４２円' },
      { x0: 207.65, x1: 452.53, y: 346.8, text: '及びこれに対する遅延損害金を支払え。' },
      { x0: 183.14, x1: 476.92, y: 372.4, text: '⑵　被上告人の上告人に対するその余の請求を棄却す' },
      { x0: 207.65, x1: 231.89, y: 398.0, text: 'る。' },
      { x0: 170.9, x1: 476.88, y: 423.6, text: '２　訴訟の総費用は上告人の負担とする。' },
      { x0: 232.25, x1: 317.69, y: 449.2, kind: 'heading', text: '理　　　　　由' },
      ...bodyPitchLines.map((l, i) => ({ ...l, y: 480 + i * 25.6 })),
    ]);
    const sl97635 = new Map([[1, new Map([[6, { x0: 170.9, x1: 195.38, advances: [12.24, 12.24] }]])]]);
    const t97635 = documentBlocks([p97635], new Map([['f1', 1000]]), undefined, sl97635).map(textOf);
    assert.ok(
      t97635.some((t) => t.endsWith('請求に関する部分を次のとおり変更する。') && !t.includes('第１審判決主文第２項')),
      `97635 L05 and L06 must remain separate: ${JSON.stringify(t97635)}`,
    );
    assert.ok(
      t97635.includes(W.repeat(9) + '第１審判決主文第２項のうち上記請求に関する部分を次のとおり変更する。'),
      `97635 indent+join: ${JSON.stringify(t97635)}`,
    );
    const t97635Off = documentBlocks([structuredClone(p97635)], new Map([['f1', 1000]]), { leading: true, internal: true, paragraph: false }, sl97635).map(textOf);
    assert.ok(t97635Off.includes(W.repeat(9) + '第１審判決主文第２項のうち上記請求に関する部分'));
    assert.ok(t97635Off.includes(W.repeat(9) + 'を次のとおり変更する。'));
  });
});

describe('IP decision 97715 layout patterns: distributed parties, bracket kerning, subheadings, and quote boundaries', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const { documentBlocks } = _m3;
  const W = '　';
  const textOf = (b) => b.parts.map((p) => p.text).join('');
  const mkLine = (pageNum, idx, { x0, x1, y, height = 12, kind = 'body', text, parts, sourceGlyphs }) => ({
    x0,
    x1,
    y,
    height,
    kind,
    bands: [],
    parts: parts ?? [{ text, underline: false, origin: 'extracted', item: idx, start: 0, end: text.length, page: pageNum, line: idx + 1 }],
    ...(sourceGlyphs ? { sourceGlyphs } : {}),
    _raw: { text, x: x0, y, width: x1 - x0, height, dir: 'ltr', hasEOL: true, transform: [height, 0, 0, height, x0, y], fontName: 'f1' },
  });
  const mkPage = (number, specs, extra = {}) => {
    const built = specs.map((s, i) => mkLine(number, i, s));
    return {
      number,
      width: 595.32,
      height: 841.92,
      paths: [],
      issues: [],
      raw: built.map((l) => l._raw),
      lines: built.map(({ _raw, ...l }) => l),
      ...extra,
    };
  };
  const head97715 = () =>
    mkPage(1, [
      { x0: 98.66, x1: 247.33, y: 148.63, text: '令和８年１２月１７日判決言渡' },
      { x0: 98.66, x1: 389.47, y: 172.11, text: '令和７年（行ケ）第１０１０９号　審決取消請求事件' },
      { x0: 98.66, x1: 304.63, y: 196.35, text: '口頭弁論終結日　令和８年９月１５日' },
      { x0: 256.25, x1: 377.35, y: 220.5, text: '判　　　決' },
      { x0: 256.25, x1: 377.35, y: 510.92, kind: 'heading', text: '主　　　文' },
      { x0: 155.54, x1: 543.36, y: 535.19, text: '１　特許庁が無効２０２４－８００１０７号事件について令和７年１０' },
      { x0: 162.53, x1: 332.09, y: 559.43, text: '月８日にした審決を取り消す。' },
      { x0: 155.42, x1: 349.25, y: 583.55, text: '２　訴訟費用は被告の負担とする。' },
      { x0: 256.25, x1: 378.67, y: 607.79, kind: 'heading', text: '事　実　及　び　理　由' },
      { x0: 98.66, x1: 159.14, y: 632.03, text: '第１　請求' },
      { x0: 135.26, x1: 183.62, y: 656.15, text: '主文同旨' },
      { x0: 98.66, x1: 195.5, y: 680.41, text: '第２　事案の概要' },
      { x0: 110.78, x1: 292.46, y: 704.65, text: '１　特許庁における手続の経緯等' },
      { x0: 122.9, x1: 195.5, y: 728.77, text: '⑴　設定登録' },
      { x0: 147.14, x1: 547.08, y: 753.01, text: '被告は、平成２２年（２０１０年）３月２９日の優先権（米国）を主張し' },
      { x0: 319.51, x1: 326.18, y: 778.5, kind: 'footer', text: '1' },
    ]);

  test('97715 A/D/E: shallow disposition wrap, p1->p2 return, bracket-kerning quotes, and オ(ｱ) compound label', () => {
    const p2 = mkPage(2, [
      { x0: 135.02, x1: 547.08, y: 147.87, text: 'て、平成２３年３月２８日、国際出願をし、設定登録を受けた。' },
      { x0: 122.9, x1: 231.86, y: 559.43, text: '⑶　本件訴訟の提起' },
      { x0: 147.02, x1: 546.94, y: 583.55, text: '原告は、令和７年１１月１３日、審決の取消しを求めて本件訴訟を提' },
      { x0: 134.9, x1: 468.22, y: 607.79, text: '起した。' },
      { x0: 122.9, x1: 195.5, y: 728.77, text: '【請求項２】' },
      { x0: 148.22, x1: 546.86, y: 753.01, text: '絶食投与時における最大血中薬物濃度が所定値以下である錠剤。' },
      { x0: 319.51, x1: 326.18, y: 778.5, kind: 'footer', text: '2' },
    ]);
    const p25 = mkPage(3, [
      { x0: 98.66, x1: 219.74, y: 244.74, text: '第４　当裁判所の判断' },
      { x0: 133.22, x1: 205.82, y: 341.58, text: 'ア　技術分野' },
      { x0: 145.34, x1: 546.6, y: 365.7, text: '「本発明は、有効成分と配合成分を組み合わせ、有効成分の放出速度を制' },
      { x0: 148.22, x1: 546.98, y: 389.96, text: '御することにより、通常錠で見られた食餌の影響の低減した放出制御医薬' },
      { x0: 148.22, x1: 329.89, y: 414.2, text: '組成物に関する。」（【０００１】）' },
      { x0: 134.18, x1: 546.72, y: 486.8, text: 'オ(ｱ)　これに対し、被告は、ミラベグロンが薬効を発揮するために必要な投与' },
      { x0: 162.53, x1: 547.06, y: 510.92, text: '量（用量）である最小有効量は本件各発明が解決しようとする課題とは' },
      { x0: 162.53, x1: 271.49, y: 535.19, text: '無関係である。' },
      { x0: 319.51, x1: 326.18, y: 778.5, kind: 'footer', text: '3' },
    ]);
    const texts = documentBlocks([head97715(), p2, p25], new Map()).map(textOf);
    assert.ok(texts.some((t) => t.includes('令和７年１０月８日にした審決を取り消す。')), `shallow disposition wrap: ${JSON.stringify(texts)}`);
    assert.ok(texts.some((t) => t.includes('優先権（米国）を主張して、平成２３年３月２８日')), `p1->p2 return: ${JSON.stringify(texts)}`);
    assert.ok(texts.includes(W.repeat(2) + '【請求項２】'), `【請求項２】 indent: ${JSON.stringify(texts)}`);
    assert.ok(
      texts.includes(W.repeat(4) + '「本発明は、有効成分と配合成分を組み合わせ、有効成分の放出速度を制御することにより、通常錠で見られた食餌の影響の低減した放出制御医薬組成物に関する。」（【０００１】）'),
      `bracket-kerning quote indent+join: ${JSON.stringify(texts)}`,
    );
    assert.ok(
      texts.includes(W.repeat(3) + 'オ(ｱ)　これに対し、被告は、ミラベグロンが薬効を発揮するために必要な投与量（用量）である最小有効量は本件各発明が解決しようとする課題とは無関係である。'),
      `オ(ｱ) indent+join: ${JSON.stringify(texts)}`,
    );
  });

  test('97715 B/C/F: 〔被告の主張〕/〔原告の主張〕 split & indent, quote boundaries, citation tail, and leading-space return', () => {
    const p19 = mkPage(2, [
      { x0: 133.94, x1: 545.9, y: 220.5, text: '度の要件についての規定がない本件発明６も、サポート要件を欠いている。' },
      { x0: 110.78, x1: 195.5, y: 244.74, text: '〔被告の主張〕' },
      { x0: 110.78, x1: 547.01, y: 268.98, text: '４　取消事由４－１（進歩性欠如に関する判断の誤りのうち、甲１１を主引例と' },
      { x0: 120.02, x1: 180.53, y: 293.1, text: 'するもの）' },
      { x0: 110.78, x1: 195.5, y: 317.34, text: '〔原告の主張〕' },
      { x0: 145.34, x1: 546.6, y: 365.7, text: '「なお、技術的には全く相違するものである。詳細を以下に示すものである。」' },
      { x0: 148.22, x1: 232.76, y: 389.96, text: '（【０００９】）' },
      { x0: 145.34, x1: 546.6, y: 414.2, text: '「本発明によれば、食餌の影響の低減した放出制御医薬組成物を提供する' },
      { x0: 148.22, x1: 300.0, y: 438.32, text: 'ことができる。」（【００１０】）' },
      { x0: 145.34, x1: 332.97, y: 462.56, text: '「（５）膨潤性高分子を用いた製剤' },
      { x0: 145.34, x1: 546.7, y: 486.8, text: '本発明の放出制御医薬組成物の一態様である膨潤性高分子を用いた製剤は、' },
      { x0: 148.22, x1: 310.0, y: 510.92, text: '水溶性のポリマーを含む放出制御製剤である。」（【０１０８】）' },
      {
        x0: 133.22,
        x1: 547.06,
        y: 559.43,
        text: '　　化合物Ａ 400g、ポリエチレンオキサイド 100g、ポリエチレングリコー',
        parts: [
          { text: '　　', underline: false, origin: 'geometry', x0: 133.22, x1: 157.46, page: 2, line: 13 },
          { text: '化合物Ａ 400g、ポリエチレンオキサイド 100g、ポリエチレングリコー', underline: false, origin: 'extracted', item: 12, start: 0, end: 36, page: 2, line: 13 },
        ],
      },
      { x0: 148.22, x1: 340.0, y: 583.55, text: 'ル 291.2g を秤量し混合した。' },
      { x0: 319.51, x1: 326.18, y: 778.5, kind: 'footer', text: '2' },
    ]);
    const texts = documentBlocks([head97715(), p19], new Map()).map(textOf);
    assert.ok(texts.includes(W + '〔被告の主張〕'), `〔被告の主張〕 split+indent: ${JSON.stringify(texts)}`);
    assert.ok(!texts.some((t) => t.includes('欠いている。〔被告の主張〕')), 'must not glue 〔被告の主張〕');
    assert.ok(texts.includes(W + '４　取消事由４－１（進歩性欠如に関する判断の誤りのうち、甲１１を主引例とするもの）'), `４ heading join: ${JSON.stringify(texts)}`);
    assert.ok(texts.includes(W + '〔原告の主張〕'), `〔原告の主張〕 split+indent: ${JSON.stringify(texts)}`);
    assert.ok(texts.some((t) => t.endsWith('である。」（【０００９】）')), `citation tail joins: ${JSON.stringify(texts)}`);
    assert.ok(!texts.some((t) => t.includes('（【０００９】）「本発明')), 'quoteBoundary must split before 「本発明');
    assert.ok(texts.some((t) => t.endsWith('「（５）膨潤性高分子を用いた製剤')), `quoted heading stays separate: ${JSON.stringify(texts)}`);
    assert.ok(texts.some((t) => t.includes('ポリエチレングリコール 291.2g')), `leading-space paragraph return joins: ${JSON.stringify(texts)}`);
  });

  test('97715 G: distributedPartyParts collapses uniform role/org tracking and aligns short person names cleanly', () => {
    const makeGlyphRow = (y, xs, str) =>
      Array.from(str, (ch, idx) => ({ text: ch, x0: xs[idx], x1: xs[idx] + 12, y, operator: Math.round(y * 100), index: idx }));
    const p1 = mkPage(1, [
      { x0: 98.66, x1: 247.33, y: 148.63, text: '令和８年１２月１７日判決言渡' },
      { x0: 98.66, x1: 389.47, y: 172.11, text: '令和７年（行ケ）第１０１０９号　審決取消請求事件' },
      { x0: 256.25, x1: 377.35, y: 220.5, text: '判　　　決' },
      {
        x0: 183.29, x1: 533.52, y: 268.98, text: '原告日新製薬株式会社',
        sourceGlyphs: makeGlyphRow(268.98, [183.29, 303.31, 376.63, 397.26, 418.01, 438.63, 459.46, 480.21, 500.84, 521.52], '原告日新製薬株式会社'),
      },
      {
        x0: 183.29, x1: 534.0, y: 293.1, text: '同訴訟代理人弁護士牧野知彦',
        sourceGlyphs: makeGlyphRow(293.1, [183.29, 198.29, 213.29, 228.29, 243.29, 258.29, 273.29, 288.29, 303.31, 376.63, 425.1, 473.45, 522.0], '同訴訟代理人弁護士牧野知彦'),
      },
      {
        x0: 183.89, x1: 535.2, y: 317.34, text: '同　平井佑希',
        sourceGlyphs: makeGlyphRow(317.34, [183.89, 377.83, 426.3, 474.65, 523.2], '同平井佑希'),
      },
      {
        x0: 183.53, x1: 533.88, y: 389.96, text: '被告アステラス製薬株式会社',
        sourceGlyphs: makeGlyphRow(389.96, [183.53, 303.55, 376.87, 391.38, 405.89, 420.27, 434.78, 449.29, 463.8, 478.31, 492.81, 507.32, 521.88], '被告アステラス製薬株式会社'),
      },
      { x0: 256.25, x1: 377.35, y: 510.92, kind: 'heading', text: '主　　　文' },
      { x0: 155.42, x1: 349.25, y: 583.55, text: '１　棄却する。' },
    ]);
    const texts = documentBlocks([p1], new Map()).map(textOf);
    assert.ok(texts.some((t) => t.endsWith('原' + W.repeat(9) + '告' + W.repeat(5) + '日新製薬株式会社')), `原告 row: ${JSON.stringify(texts)}`);
    assert.ok(texts.some((t) => t.endsWith('同訴訟代理人弁護士' + W.repeat(7) + '牧' + W.repeat(3) + '野' + W.repeat(3) + '知' + W.repeat(3) + '彦')), `弁護士 row: ${JSON.stringify(texts)}`);
    assert.ok(texts.some((t) => t.endsWith('同' + W.repeat(15) + '平' + W.repeat(3) + '井' + W.repeat(3) + '佑' + W.repeat(3) + '希')), `同 row: ${JSON.stringify(texts)}`);
    assert.ok(texts.some((t) => t.endsWith('被' + W.repeat(9) + '告' + W.repeat(5) + 'アステラス製薬株式会社')), `被告 row: ${JSON.stringify(texts)}`);
  });
});

describe('Point summary tables/headings, superscripts/subscripts, synthetic spaces, and 97715 remaining polish', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const { documentBlocks, documentItems, makePage, html, markdown, plainText } = _m3;
  const W = '　';
  const textOf = (b) => b.parts.map((p) => p.text).join('');
  const raster = { data: new Uint8ClampedArray(600 * 900 * 4).fill(255), width: 600, height: 900, scale: 3 };
  const rawItem = (text, x, y, width = Array.from(text).length * 11, height = 11.04) => ({
    text,
    x,
    y,
    width,
    height,
    dir: 'ltr',
    hasEOL: true,
    transform: [height, 0, 0, height, x, y],
    fontName: 'f1',
  });

  test('Word corner-square header table (97715/86192 summary) proves spans and projects into body table while keeping body ordinary', async () => {
    const paths = await import('../../../extension/js/pdf/paths.js');
    const r = (x0, y0, w, h) => ({ x0, x1: x0 + w, y0, y1: y0 + h, kind: 'rectangle', color: '#000000', strokeWidth: 0 });
    // 3x4 merged header grid (86192 geometry) with 0.48x0.48 corner squares & 0.01pt Word rounding
    const paints = [
      // top horizontal segments (y0=70.92..71.40) + corner caps
      r(76.704, 70.92, 0.48, 0.48), r(77.184, 70.92, 71.88, 0.48), r(149.06, 70.92, 0.48, 0.48),
      r(149.54, 70.92, 174.14, 0.48), r(323.69, 70.92, 0.48, 0.48), r(324.17, 70.92, 23.66, 0.48),
      r(347.83, 70.92, 0.48, 0.48), r(348.31, 70.92, 198.26, 0.48), r(546.58, 70.92, 0.48, 0.48),
      // mid horizontal (cols 0..1 only, cols 2..3 rowspan=2)
      r(76.704, 91.2, 0.48, 0.48), r(77.184, 91.2, 71.88, 0.48), r(149.06, 91.2, 0.48, 0.48),
      r(149.54, 91.2, 174.14, 0.48), r(323.69, 91.2, 0.48, 0.48),
      // row 2 top horizontal
      r(76.704, 121.46, 0.48, 0.48), r(77.184, 121.46, 71.88, 0.48), r(149.06, 121.46, 0.48, 0.48),
      r(149.54, 121.46, 174.14, 0.48), r(323.69, 121.46, 0.48, 0.48), r(324.17, 121.46, 23.66, 0.48),
      r(347.83, 121.46, 0.48, 0.48), r(348.31, 121.46, 198.26, 0.48), r(546.58, 121.46, 0.48, 0.48),
      // bottom horizontal (colspan=4)
      r(76.704, 165.0, 0.48, 0.48), r(77.184, 165.0, 469.39, 0.48), r(546.58, 165.0, 0.48, 0.48),
      // vertical rails
      r(76.704, 71.4, 0.48, 19.8), r(76.704, 91.68, 0.48, 29.78), r(76.704, 121.94, 0.48, 43.06),
      r(149.06, 71.4, 0.48, 19.8), r(149.06, 91.68, 0.48, 29.78),
      r(323.69, 71.4, 0.48, 19.8), r(323.69, 91.68, 0.48, 29.78),
      r(347.83, 71.4, 0.48, 19.8), r(347.83, 91.68, 0.48, 29.78),
      r(546.58, 71.4, 0.48, 19.8), r(546.58, 91.68, 0.48, 29.78), r(546.58, 121.94, 0.48, 43.06),
    ];
    const paint = {
      width: 1800,
      height: 2700,
      scale: 3,
      read(x, y, w, h) {
        const d = new Uint8ClampedArray(w * h * 4).fill(255);
        for (let i = 0; i < h; i++)
          for (let j = 0; j < w; j++) {
            const a = (x + j + 0.5) / 3, b = (y + i + 0.5) / 3;
            if (paints.some((q) => a >= q.x0 - 0.1 && a <= q.x1 + 0.1 && b >= q.y0 - 0.1 && b <= q.y1 + 0.1))
              d.fill(0, 4 * (i * w + j), 4 * (i * w + j) + 3);
          }
        return d;
      },
    };
    const raw = [
      rawItem('判決年月日', 79.6, 86, 55),
      rawItem('平成２８年１０月１２日', 180, 86, 120),
      rawItem('担', 326.5, 86, 11),
      rawItem('当', 326.5, 98, 11),
      rawItem('知財高裁第２部', 360, 98, 80),
      rawItem('部', 326.5, 110, 11),
      rawItem('事件番号', 79.6, 114, 55),
      rawItem('平成27年(行ケ)10176号', 180, 114, 120),
      rawItem('○明確性要件及びサポート要件についての審決の判断に誤りがあるとして、審', 79.6, 140, 463),
      rawItem('決を取り消した事例。', 79.6, 158, 120),
      rawItem('（事件類型）審決（無効）取消', 70.94, 190, 160),
      rawItem('（関連条文）特許法２９条２項、３６条６項１号及び２号に関する非常に長い', 70.94, 210, 479),
      rawItem('条文一覧の続き', 70.94, 230, 80),
      rawItem('判　決　要　旨', 266, 265, 88),
      rawItem('１　原告は、本件特許の無効審判を請求したところ、特許庁は無効審判請求を不成立とす', 70.94, 290, 479),
      rawItem('る審決をした。', 70.94, 310, 77),
      rawItem('２　特許庁は、本件発明１ないし４につき無効理由はいずれも理由がないとして不成立と', 70.94, 330, 479),
      rawItem('する審決をした。', 70.94, 350, 88),
    ];
    const proofs = paths.filledTableProofs(paints, raw, paint, true);
    assert.equal(proofs.length, 1);
    assert.ok(proofs[0].table, 'Word corner-cap header table must prove');
    const page = makePage(1, 595.32, 841.92, raw, raster, paints.filter((p) => p.y1 - p.y0 <= 1));
    page.referenceTables = [proofs[0].table];
    page.issues.push('罫線付きの表・格子構造: 行列関係未解決');
    const blocks = documentBlocks([page], new Map());
    const items = documentItems(blocks, [page]);
    assert.equal(items[0].kind, 'table', `header must project as table: ${JSON.stringify(items.map((x) => x.kind))}`);
    const cellSummary = items[0].rows[2][0].parts.map((p) => p.text).join('');
    assert.equal(cellSummary, '○明確性要件及びサポート要件についての審決の判断に誤りがあるとして、審決を取り消した事例。');
    const texts = items.filter((x) => x.kind !== 'table').map(textOf);
    assert.ok(texts.includes('（事件類型）審決（無効）取消'), `separate metadata: ${JSON.stringify(texts)}`);
    assert.ok(texts.includes('（関連条文）特許法２９条２項、３６条６項１号及び２号に関する非常に長い条文一覧の続き'), `wrapped metadata: ${JSON.stringify(texts)}`);
    assert.ok(items.some((x) => x.kind === 'heading' && textOf(x) === '判　決　要　旨'), '判決要旨 must be heading');
    assert.ok(texts.includes('１　原告は、本件特許の無効審判を請求したところ、特許庁は無効審判請求を不成立とする審決をした。'), `body 1 wrap: ${JSON.stringify(texts)}`);
    assert.ok(texts.includes('２　特許庁は、本件発明１ないし４につき無効理由はいずれも理由がないとして不成立とする審決をした。'), `body 2 separate+wrap: ${JSON.stringify(texts)}`);
  });

  test('Superscript and subscript grouping attaches sup/sub tags and rejects ruby overlap', () => {
    const raw = [
      rawItem('濃度を１０', 70.94, 200, 55, 11.04),
      rawItem('１８', 126.9, 195.44, 13.9, 6.48),
      rawItem('ｃｍ', 141.8, 200, 23, 11.04),
      rawItem('－３', 165.8, 195.44, 13.9, 6.48),
      rawItem('以下とし、ＩｎＧａＯ', 180.7, 200, 110, 11.04),
      rawItem('３', 291.7, 202.04, 6.48, 6.48),
      rawItem('を用いる。', 299.2, 200, 55, 11.04),
      // Ruby directly above base kanji (100% horizontal overlap) must NOT attach as sup
      rawItem('かんじ', 70.94, 240, 22, 5.5),
      rawItem('漢字の本文である。', 70.94, 248, 99, 11.04),
    ];
    const p = makePage(1, 595.32, 841.92, raw, raster, []);
    const blocks = documentBlocks([p], new Map());
    const h = html(blocks), md = markdown(blocks), txt = plainText(blocks);
    assert.ok(h.includes('濃度を１０<sup>１８</sup>ｃｍ<sup>－３</sup>以下とし、ＩｎＧａＯ<sub>３</sub>を用いる。'), `HTML sup/sub: ${h}`);
    assert.ok(md.includes('<sup>１８</sup>') && md.includes('<sub>３</sub>'), `MD sup/sub: ${md}`);
    assert.ok(txt.includes('濃度を１０１８ｃｍ－３以下とし、ＩｎＧａＯ３を用いる。'), `TXT plain: ${txt}`);
    assert.ok(!h.includes('<sup>かんじ</sup>'), `ruby must not become sup: ${h}`);
  });

  test('Synthetic CJK justification spaces are suppressed when sourceGlyphs proves no space glyph and restored when internal=false', () => {
    const raw = [rawItem('し た 状 態の キ ャリ ア', 70.94, 100, 110, 11.04)];
    const chars = Array.from('した状態のキャリア');
    const glyphs = chars.map((ch, idx) => ({
      text: ch,
      x0: 70.94 + idx * (11.04 + 1.19),
      x1: 70.94 + idx * (11.04 + 1.19) + 11.04,
      y: 100,
      operator: 1,
      index: idx,
    }));
    const p = makePage(1, 595.32, 841.92, raw, raster, [], new Map(), [], () => glyphs);
    const on = documentBlocks([structuredClone(p)], new Map(), { leading: true, internal: true, paragraph: true }).map(textOf);
    const off = documentBlocks([structuredClone(p)], new Map(), { leading: true, internal: false, paragraph: true }).map(textOf);
    assert.deepEqual(on, ['した状態のキャリア']);
    assert.deepEqual(off, ['し た 状 態の キ ャリ ア']);
  });

  test('97715 remaining polish: 【請求項１】 p2->p3 return, page-top 「【表１８】 before blockImage, and （７４４～７４５頁） tail', () => {
    const mkLine = (pageNum, idx, { x0, x1, y, height = 12, kind = 'body', text }) => ({
      x0, x1, y, height, kind, bands: [],
      parts: [{ text, underline: false, origin: 'extracted', item: idx, start: 0, end: text.length, page: pageNum, line: idx + 1 }],
      _raw: { text, x: x0, y, width: x1 - x0, height, dir: 'ltr', hasEOL: true, transform: [height, 0, 0, height, x0, y], fontName: 'f1' },
    });
    const mkP = (n, specs, extra = {}) => {
      const built = specs.map((s, i) => mkLine(n, i, s));
      return { number: n, width: 595.32, height: 841.92, paths: [], issues: [], raw: built.map((l) => l._raw), lines: built.map(({ _raw, ...l }) => l), ...extra };
    };
    const p1 = mkP(1, [
      { x0: 98.66, x1: 247.33, y: 148.63, text: '令和８年１２月１７日判決言渡' },
      { x0: 98.66, x1: 389.47, y: 172.11, text: '令和７年（行ケ）第１０１０９号　審決取消請求事件' },
      { x0: 256.25, x1: 377.35, y: 220.5, text: '判　　　決' },
      { x0: 256.25, x1: 377.35, y: 510.92, kind: 'heading', text: '主　　　文' },
      { x0: 155.42, x1: 349.25, y: 583.55, text: '１　棄却する。' },
      { x0: 256.25, x1: 378.67, y: 607.79, kind: 'heading', text: '事　実　及　び　理　由' },
      { x0: 98.66, x1: 159.14, y: 632.03, text: '第１　請求' },
      { x0: 319.51, x1: 326.18, y: 778.5, kind: 'footer', text: '1' },
    ]);
    const p2 = mkP(2, [
      { x0: 122.9, x1: 195.5, y: 728.77, text: '【請求項１】' },
      { x0: 148.22, x1: 546.98, y: 753.01, text: '心拍数の上昇を抑制するための、１製剤当たり１０ｍｇ以上２００ｍｇ以' },
      { x0: 319.51, x1: 326.18, y: 778.5, kind: 'footer', text: '2' },
    ]);
    const p3 = mkP(3, [
      { x0: 134.06, x1: 546.67, y: 147.87, text: '下の化合物を含有する放出制御錠剤であって、所定の溶出率を満たすもの。' },
      { x0: 122.9, x1: 195.5, y: 510.92, text: '【請求項２】' },
      { x0: 148.22, x1: 546.86, y: 535.19, text: '絶食投与時における最大血中薬物濃度（Ｃｍａｘ）が３００ｎｇ／ｍＬ以' },
      { x0: 134.06, x1: 376.34, y: 559.43, text: '下である、請求項１に記載の放出制御錠剤。' },
      { x0: 147.38, x1: 547.06, y: 607.79, text: '「薬物血中モニタリングに関する記載であり、以下の条件があるならば有用で' },
      { x0: 155.3, x1: 553.08, y: 632.03, text: 'ある。最高血中濃度付近（Ｃｍａｘ：投与１～２時間後）の２回採る．」' },
      { x0: 155.3, x1: 276.41, y: 656.15, text: '（７４４～７４５頁）' },
      { x0: 319.51, x1: 326.18, y: 778.5, kind: 'footer', text: '3' },
    ]);
    const p4 = mkP(
      4,
      [
        { x0: 147.14, x1: 213.57, y: 147.87, text: '「【表１８】' },
        { x0: 472.66, x1: 559.12, y: 244.74, text: '」（【０１８７】）' },
        { x0: 145.34, x1: 544.68, y: 268.98, text: '「《試験例９：速放性製剤（カプセル製剤）のヒト薬物動態（PK）試験》' },
        { x0: 319.51, x1: 326.18, y: 778.5, kind: 'footer', text: '4' },
      ],
      { blockImages: [{ width: 340, height: 67, dataUrl: 'data:image/png;base64,AA==', afterLine: 1 }] },
    );
    const texts = documentBlocks([p1, p2, p3, p4], new Map()).map(textOf);
    assert.ok(texts.some((t) => t.includes('２００ｍｇ以下の化合物を含有する')), `【請求項１】 p2->p3 join: ${JSON.stringify(texts)}`);
    assert.ok(texts.some((t) => t.endsWith('２回採る．」（７４４～７４５頁）')), `page citation tail: ${JSON.stringify(texts)}`);
    assert.ok(texts.includes(W.repeat(4) + '「【表１８】'), `page-top 「【表１８】 indent: ${JSON.stringify(texts)}`);
  });
});

describe('Table-border underline guard, corner-clipped tables, script/reverse spaces, and 97651 patterns', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const { documentBlocks, documentItems, makePage, endsSentence } = _m3;
  const W = '　';
  const textOf = (b) => b.parts.map((p) => p.text).join('');
  const raster = { data: new Uint8ClampedArray(600 * 900 * 4).fill(255), width: 600, height: 900, scale: 3 };
  const rawItem = (text, x, y, width = Array.from(text).length * 11, height = 11.04) => ({
    text, x, y, width, height, dir: 'ltr', hasEOL: true, transform: [height, 0, 0, height, x, y], fontName: 'f1',
  });

  test('10483 corner-clipped outer rails prove cleanly inside table bounds while unvisible rails still reject', async () => {
    const paths = await import('../../../extension/js/pdf/paths.js');
    const r = (x0, y0, x1, y1) => ({ x0, x1, y0, y1, kind: 'rectangle', color: '#000000', strokeWidth: 0 });
    // Overhanging clipped corner rects (x=60..93.84 clipped at x=76.68, x=529.8..563.64 clipped at x=547.08)
    const paints = [
      r(60, 76.11, 93.84, 76.71), r(82.56, 76.11, 541.2, 76.71), r(529.8, 76.11, 563.64, 76.71),
      r(77.16, 96.03, 323.64, 96.63),
      r(77.16, 115.83, 546.48, 116.43),
      r(60.12, 175.35, 93.96, 175.95), r(82.56, 175.35, 541.2, 175.95), r(529.92, 175.35, 563.76, 175.95),
      r(76.68, 59.19, 77.28, 93.75), r(76.68, 82.11, 77.28, 170.07), r(76.68, 158.79, 77.28, 192.63),
      r(148.92, 76.71, 149.52, 115.83), r(323.64, 76.71, 324.24, 115.83), r(347.76, 76.71, 348.36, 115.83),
      r(546.48, 59.07, 547.08, 93.63), r(546.48, 82.11, 547.08, 170.07), r(546.48, 158.67, 547.08, 192.51),
    ];
    // Raster paints ONLY inside the clipped box [76.68, 547.08] x [76.11, 175.95] (white outside!)
    const clippedPaint = {
      width: 1800,
      height: 2700,
      scale: 3,
      read(x, y, w, h) {
        const d = new Uint8ClampedArray(w * h * 4).fill(255);
        for (let i = 0; i < h; i++)
          for (let j = 0; j < w; j++) {
            const a = (x + j + 0.5) / 3, b = (y + i + 0.5) / 3;
            if (a >= 76.6 && a <= 547.15 && b >= 76.0 && b <= 176.05 &&
                paints.some((q) => a >= q.x0 - 0.1 && a <= q.x1 + 0.1 && b >= q.y0 - 0.1 && b <= q.y1 + 0.1))
              d.fill(0, 4 * (i * w + j), 4 * (i * w + j) + 3);
          }
        return d;
      },
    };
    const proofs = paths.filledTableProofs(paints, [rawItem('判決年月日', 82.9, 90, 55)], clippedPaint, true);
    assert.equal(proofs.length, 1);
    assert.ok(proofs[0].table, '10483 clipped-corner header table must prove');
    // Blank raster still rejects
    const blankPaint = { width: 1800, height: 2700, scale: 3, read: (_x, _y, w, h) => new Uint8ClampedArray(w * h * 4).fill(255) };
    assert.equal(paths.filledTableProofs(paints, [], blankPaint, true)[0].table, null);
  });

  test('86192 superscript synthetic spaces and 10483 reverse-order touching space items are suppressed cleanly', () => {
    const rawSup = [
      rawItem('１０', 70.94, 200, 22, 11.04),
      rawItem('１ ８', 93.9, 195.44, 15.0, 6.48),
      rawItem('ｃｍ', 109.8, 200, 22, 11.04),
      rawItem('－ ３', 132.8, 195.44, 15.0, 6.48),
    ];
    const glyphsSup = [
      { text: '１', x0: 70.94, x1: 81.98, y: 200, operator: 1, index: 0 },
      { text: '０', x0: 81.98, x1: 93.02, y: 200, operator: 1, index: 1 },
      { text: '１', x0: 93.9, x1: 100.38, y: 195.44, operator: 2, index: 0 },
      { text: '８', x0: 101.58, x1: 108.06, y: 195.44, operator: 2, index: 1 },
      { text: 'ｃ', x0: 109.8, x1: 120.84, y: 200, operator: 3, index: 0 },
      { text: 'ｍ', x0: 120.84, x1: 131.88, y: 200, operator: 3, index: 1 },
      { text: '－', x0: 132.8, x1: 139.28, y: 195.44, operator: 4, index: 0 },
      { text: '３', x0: 140.36, x1: 146.84, y: 195.44, operator: 4, index: 1 },
    ];
    const pSup = makePage(1, 595.32, 841.92, rawSup, raster, [], new Map(), [], () => glyphsSup);
    const outSup = documentBlocks([pSup], new Map()).map(textOf);
    assert.deepEqual(outSup, ['１０１８ｃｍ－３']);

    // 10483 p2 out-of-order touching space items between ず and ， and 「 and ダ
    const rawRev = [
      rawItem('ず', 227.47, 71, 11.03, 11.04),
      rawItem(' ', 238.5, 71, 5.5, 11.04),
      rawItem('，', 239.52, 71, 11.04, 11.04),
      rawItem('「', 244.2, 71, 11.04, 11.04),
      rawItem('  ', 255.24, 71, 22.08, 11.04),
      rawItem('ダミー', 256.32, 71, 33.12, 11.04),
    ];
    const glyphsRev = [
      { text: 'ず', x0: 227.47, x1: 238.5, y: 71, operator: 1, index: 0 },
      { text: '，', x0: 239.52, x1: 250.56, y: 71, operator: 2, index: 0 },
      { text: '「', x0: 244.2, x1: 255.24, y: 71, operator: 2, index: 1 },
      { text: 'ダ', x0: 256.32, x1: 267.36, y: 71, operator: 3, index: 0 },
      { text: 'ミ', x0: 268.4, x1: 279.44, y: 71, operator: 3, index: 1 },
      { text: 'ー', x0: 280.48, x1: 291.52, y: 71, operator: 3, index: 2 },
    ];
    const pRev = makePage(2, 595.32, 841.92, rawRev, raster, [], new Map(), [], () => glyphsRev);
    assert.deepEqual(documentBlocks([pRev], new Map()).map(textOf), ['ず，「ダミー']);
  });

  test('97651 patterns: value-only party rows, parenthetic particle endsSentence, cross-page completed hanging, and appendix catalog', () => {
    const mkLine = (pageNum, idx, { x0, x1, y, height = 12, kind = 'body', text, parts, sourceGlyphs }) => ({
      x0, x1, y, height, kind, bands: [],
      parts: parts ?? [{ text, underline: false, origin: 'extracted', item: idx, start: 0, end: text.length, page: pageNum, line: idx + 1 }],
      ...(sourceGlyphs ? { sourceGlyphs } : {}),
      _raw: { text, x: x0, y, width: x1 - x0, height, dir: 'ltr', hasEOL: true, transform: [height, 0, 0, height, x0, y], fontName: 'f1' },
    });
    const mkP = (n, specs, extra = {}) => {
      const built = specs.map((s, i) => mkLine(n, i, s));
      return { number: n, width: 595.32, height: 841.92, paths: [], issues: [], raw: built.map((l) => l._raw), lines: built.map(({ _raw, ...l }) => l), ...extra };
    };
    const mkGlyphs = (y, xs, str) =>
      Array.from(str, (ch, idx) => ({ text: ch, x0: xs[idx], x1: xs[idx] + 12, y, operator: Math.round(y * 100), index: idx }));

    // 1. parentheticWraps joins numbered hanging （…。） + は、 while respecting reading-order warnings
    const pParenthetic = (withWarn) =>
      mkP(
        2,
        [
          { x0: 133.34, x1: 552.42, y: 311.7, text: 'ア　別紙引用商標目録記載１の登録商標（甲２。以下「引用商標１」という。）' },
          { x0: 145.7, x1: 558.51, y: 335.82, text: 'は、「知育菓子」の文字を横書きしてなるものであるから、「チイクガシ」' },
          { x0: 145.7, x1: 367.34, y: 360.06, text: 'の称呼を生じ、特定の観念は生じない。' },
        ],
        withWarn ? { issues: ['行2: 文字項目の重複・読み順未解決'] } : {},
      );
    const pHeadMini = mkP(1, [
      { x0: 96.38, x1: 268.68, y: 142.23, text: '令和８年１２月１６日判決言渡' },
      { x0: 244.37, x1: 317.99, y: 200, kind: 'heading', text: '事実及び理由' },
      { x0: 96.38, x1: 219.31, y: 240, text: '第１　概要' },
    ]);
    assert.ok(
      documentBlocks([structuredClone(pHeadMini), pParenthetic(false)], new Map()).map(textOf).some((t) => t.includes('という。）は、「知育菓子」')),
      'parentheticWraps must join ア …という。） + は、',
    );
    assert.ok(
      !documentBlocks([structuredClone(pHeadMini), pParenthetic(true)], new Map()).map(textOf).some((t) => t.includes('という。）は、「知育菓子」')),
      'parentheticWraps must respect row reading-order warning',
    );

    // 2. p1 parties + p7->p8 cross-page completed hanging + p12->p13 appendix catalog
    const p1 = mkP(1, [
      { x0: 96.38, x1: 268.68, y: 142.23, text: '令和８年１２月１６日判決言渡' },
      { x0: 96.38, x1: 466.06, y: 166.47, text: '令和８年（行ケ）第１００２８号　商標登録取消決定取消請求事件' },
      { x0: 244.37, x1: 318.07, y: 214.83, text: '判　　決' },
      {
        x0: 182.81, x1: 515.88, y: 263.22, text: '原　告　株式会社ギンビス',
        sourceGlyphs: mkGlyphs(263.22, [182.81, 281.47, 355.51, 376.62, 397.85, 419.08, 440.2, 461.42, 482.53, 503.88], '原告株式会社ギンビス'),
      },
      {
        x0: 182.69, x1: 515.64, y: 384.32, text: '同指定代理人　小俣克巳',
        sourceGlyphs: mkGlyphs(384.32, [182.69, 202.49, 222.29, 242.09, 261.89, 281.83, 355.63, 404.98, 454.3, 503.62], '同指定代理人小俣克巳'),
      },
      {
        x0: 355.39, x1: 515.4, y: 408.44, text: '根岸克弘',
        sourceGlyphs: mkGlyphs(408.44, [355.39, 404.74, 454.06, 503.4], '根岸克弘'),
      },
      { x0: 243.05, x1: 316.63, y: 456.92, kind: 'heading', text: '主　　文' },
      { x0: 182.81, x1: 342.79, y: 481.04, text: '１　原告の請求を棄却する。' },
      { x0: 244.37, x1: 317.99, y: 529.55, kind: 'heading', text: '事実及び理由' },
      { x0: 96.38, x1: 219.31, y: 698.89, text: '第４　当裁判所の判断' },
      { x0: 108.74, x1: 342.75, y: 723.13, text: '１　本件商標と引用商標との類比について' },
      { x0: 120.98, x1: 564.22, y: 747.37, text: '⑴　本件商標と引用商標の指定商品が同一又は類似であることは明らかである。' },
      { x0: 321.67, x1: 327.54, y: 779.9, kind: 'footer', text: '1' },
    ]);
    const p2 = mkP(2, [
      { x0: 133.34, x1: 391.7, y: 142.23, text: 'そこで、以下、商標の類否について検討する。' },
      { x0: 120.98, x1: 552.01, y: 166.47, text: '⑵　本件商標は、「ギンビスの知育菓子」を標準文字で一連一体に表記したもの' },
      { x0: 133.34, x1: 552.44, y: 190.71, text: 'で、「ぎんびすのちいくがし」との称呼を有するもの、引用商標１は、「知育' },
      { x0: 133.34, x1: 420.0, y: 214.83, text: '菓子」を通常の書体で一連一体に表記したものである。' },
      { x0: 321.67, x1: 327.54, y: 779.9, kind: 'footer', text: '2' },
    ]);
    const p3 = mkP(3, [
      { x0: 96.38, x1: 145.31, y: 142.23, text: '（別紙）' },
      { x0: 287.59, x1: 361.21, y: 166.47, text: '引用商標目録' },
      {
        x0: 120.98, x1: 552.21, y: 719.89, text: '商品の区分及び指定商品　　第２９類「乳製品、冷凍野菜、冷凍果実、肉製品、',
        parts: [
          { text: '商品の区分及び指定商品', underline: false, origin: 'extracted', item: 2, start: 0, end: 11, page: 3, line: 3 },
          { text: '　　', underline: false, origin: 'geometry', x0: 256.47, x1: 281.47, page: 3, line: 3 },
          { text: '第２９類「乳製品、冷凍野菜、冷凍果実、肉製品、', underline: false, origin: 'extracted', item: 2, start: 13, end: 36, page: 3, line: 3 },
        ],
      },
      { x0: 281.47, x1: 552.18, y: 744.13, text: '加工水産物、加工野菜及び加工果実、カレー・シ' },
      { x0: 318.79, x1: 330.54, y: 779.9, kind: 'footer', text: '3' },
    ]);
    const p4 = mkP(4, [
      { x0: 281.47, x1: 555.36, y: 142.23, text: 'チュー又はスープのもと、豆、菓子（果物・野菜・' },
      { x0: 281.47, x1: 539.84, y: 166.47, text: '豆類又はナッツを主原料とするものに限る。）」' },
      { x0: 281.47, x1: 552.18, y: 190.71, text: '第３０類「茶、コーヒー、ココア、菓子（果物・' },
      { x0: 281.47, x1: 515.25, y: 214.83, text: '物の加工品、即席菓子のもと、食用粉類」' },
      { x0: 120.98, x1: 268.68, y: 239.1, text: '商標権者　　　異議申立人' },
      { x0: 318.79, x1: 330.54, y: 779.9, kind: 'footer', text: '4' },
    ]);
    const texts = documentBlocks([p1, p2, p3, p4], new Map()).map(textOf);
    assert.ok(texts.some((t) => t.includes('株式会社ギンビス') && !t.includes('株　式')), `ギンビス collapse: ${JSON.stringify(texts)}`);
    assert.ok(texts.some((t) => t.includes('同指定代理人') && !t.includes('同 指 定')), `同指定代理人 collapse: ${JSON.stringify(texts)}`);
    assert.ok(texts.some((t) => t.includes('明らかである。そこで、以下、商標の類否について検討する。')), `p7->p8 completed hanging: ${JSON.stringify(texts)}`);
    assert.ok(texts.some((t) => t.includes('カレー・シチュー又はスープのもと') && t.includes('限る。）」')), `p12->p13 catalog join: ${JSON.stringify(texts)}`);
    assert.ok(texts.some((t) => /^　+ ?第３０類「茶/.test(t)), `p13 第３０類 indent: ${JSON.stringify(texts)}`);
    assert.ok(!texts.some((t) => t.includes('食用粉類」商標権者')), `p13 商標権者 separate: ${JSON.stringify(texts)}`);
  });

  test('Narrow vertical 1-char label cells (特許権 / 担当部) join horizontally when paragraph=true and stay vertical when false', () => {
    const raw = [
      rawItem('特', 82.34, 108.98, 11.04, 11.04),
      rawItem('許', 82.34, 118.94, 11.04, 11.04),
      rawItem('権', 82.34, 128.78, 11.04, 11.04),
      rawItem('判決年月日', 101.9, 108.98, 55.2, 11.04),
      rawItem('担', 413.74, 108.98, 11.04, 11.04),
      rawItem('当', 413.74, 118.94, 11.04, 11.04),
      rawItem('部', 413.74, 128.78, 11.04, 11.04),
      rawItem('知財高裁第３部', 448.66, 118.94, 77.28, 11.04),
    ];
    const table = {
      xs: [79.82, 99.26, 411.22, 425.38, 555.96],
      ys: [90.98, 141.5],
      rows: [[[[0], [1], [2]], [[3]], [[4], [5], [6]], [[7]]]],
      boundarySpaces: [],
    };
    const p = makePage(1, 595.32, 841.92, raw, raster, []);
    p.referenceTables = [table];
    const blocks = documentBlocks([p], new Map());
    const on = documentItems(blocks, [p], true);
    const off = documentItems(blocks, [p], false);
    assert.equal(on[0].kind, 'table');
    assert.equal(on[0].rows[0][0].parts.map((x) => x.text).join(''), '特許権');
    assert.equal(on[0].rows[0][2].parts.map((x) => x.text).join(''), '担当部');
    assert.equal(off[0].rows[0][0].parts.map((x) => x.text).join(''), '特\n許\n権');
    assert.equal(off[0].rows[0][2].parts.map((x) => x.text).join(''), '担\n当\n部');
  });
});

describe('86206 inline-image table, 10483 clipped-corner seam, and 97639 / 97620 layout patterns', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const { documentBlocks, documentItems, makePage, classifyInlineImages, attachInlineImages, html } = _m3;
  const W = '　';
  const textOf = (b) => b.parts.map((p) => p.text).join('');
  const raster = { data: new Uint8ClampedArray(600 * 900 * 4).fill(255), width: 600, height: 900, scale: 3 };
  const rawItem = (text, x, y, width = Array.from(text).length * 11, height = 11.04) => ({
    text, x, y, width, height, dir: 'ltr', hasEOL: true, transform: [height, 0, 0, height, x, y], fontName: 'f1',
  });

  test('86206: wide 1-line inline word bitmap inside a proved header table trims trailing bracket padding and projects into <table>', () => {
    const raw = [
      rawItem('判決年月日', 79.6, 86, 55),
      rawItem('平成２８年１０月１９日', 180, 86, 120),
      rawItem('○ 名称を「', 79.6, 148.34, 69.8),
      rawItem('」とする発明について、審決を取り消した事例', 210.41, 148.34, 240),
    ];
    const p = makePage(1, 595.32, 841.92, raw, raster, []);
    // 72x11.04 inline bitmap overlapping 」's left edge by trailing padding (150.38..222.38 vs 」 at 210.41)
    const classified = classifyInlineImages([{ x0: 150.38, x1: 222.38, y0: 138.86, y1: 149.9 }], p.lines, p.raw);
    assert.ok(classified && classified.length === 1, 'must classify 1-line inline title bitmap');
    assert.equal(classified[0].band.x1, 210.41, 'must clamp trailing white padding to next item x0');
    attachInlineImages(
      p.lines,
      classified.map((c) => ({ ...c, image: { width: 180, height: 33, dataUrl: 'data:image/png;base64,AA==', mono: true } })),
      p.raw,
    );
    p.referenceTables = [
      {
        xs: [76.94, 149.3, 546.82],
        ys: [71.16, 121.7, 211.22],
        spans: [{ row: 1, col: 0, rowspan: 1, colspan: 2 }],
        rows: [
          [[[0]], [[1]]],
          [[[2, 3]], []],
        ],
        boundarySpaces: [],
      },
    ];
    const blocks = documentBlocks([p], new Map());
    const items = documentItems(blocks, [p], true);
    assert.equal(items[0].kind, 'table', '86206 header table must project with inline-image');
    const markup = html(items);
    assert.ok(markup.includes('<img class="inline-image mono"'), 'table cell must render inline image');
    assert.ok(markup.includes('○ 名称を「<img'), 'inline image must sit between 「 and 」');
  });

  test('10483: clipped-corner overhang rail tolerates 1px anti-aliased seam while unclipped rails stay strict', async () => {
    const paths = await import('../../../extension/js/pdf/paths.js');
    const r = (x0, y0, x1, y1) => ({ x0, x1, y0, y1, kind: 'rectangle', color: '#000000', strokeWidth: 0 });
    const paints = [
      r(60, 76.11, 93.84, 76.71), r(82.56, 76.11, 541.2, 76.71), r(529.8, 76.11, 563.64, 76.71),
      r(77.16, 96.03, 323.64, 96.63), r(77.16, 115.83, 546.48, 116.43),
      r(60.12, 175.35, 93.96, 175.95), r(82.56, 175.35, 541.2, 175.95), r(529.92, 175.35, 563.76, 175.95),
      r(76.68, 59.19, 77.28, 93.75), r(76.68, 82.11, 77.28, 170.07), r(76.68, 158.79, 77.28, 192.63),
      r(148.92, 76.71, 149.52, 115.83), r(323.64, 76.71, 324.24, 115.83), r(347.76, 76.71, 348.36, 115.83),
      r(546.48, 59.07, 547.08, 93.63), r(546.48, 82.11, 547.08, 170.07), r(546.48, 158.67, 547.08, 192.51),
    ];
    // Simulate a 1-pixel anti-aliased seam gap at y=82.0 on the clipped-corner vertical rail (scale=3)
    const seamPaint = {
      width: 1800,
      height: 2700,
      scale: 3,
      read(x, y, w, h) {
        const d = new Uint8ClampedArray(w * h * 4).fill(255);
        for (let i = 0; i < h; i++)
          for (let j = 0; j < w; j++) {
            const a = (x + j + 0.5) / 3, b = (y + i + 0.5) / 3;
            if (Math.abs(b - 82.0) < 0.25 && a < 80) continue; // 1px seam gap
            if (a >= 76.6 && a <= 547.15 && b >= 76.0 && b <= 176.05 &&
                paints.some((q) => a >= q.x0 - 0.1 && a <= q.x1 + 0.1 && b >= q.y0 - 0.1 && b <= q.y1 + 0.1))
              d.fill(0, 4 * (i * w + j), 4 * (i * w + j) + 3);
          }
        return d;
      },
    };
    const proofs = paths.filledTableProofs(paints, [rawItem('判決年月日', 82.9, 90, 55)], seamPaint, true);
    assert.ok(proofs[0].table, 'clipped-corner rail with 1px seam must prove');
  });

  test('97639 & 97620: multi-case party indents, shallow numbered hanging, deep nested lists, clause page return, and subheading family return', () => {
    const mkLine = (pageNum, idx, { x0, x1, y, height = 12, kind = 'body', text, sourceGlyphs }) => ({
      x0, x1, y, height, kind, bands: [],
      parts: [{ text, underline: false, origin: 'extracted', item: idx, start: 0, end: text.length, page: pageNum, line: idx + 1 }],
      ...(sourceGlyphs ? { sourceGlyphs } : {}),
      _raw: { text, x: x0, y, width: x1 - x0, height, dir: 'ltr', hasEOL: true, transform: [height, 0, 0, height, x0, y], fontName: 'f1' },
    });
    const mkP = (n, specs) => {
      const built = specs.map((s, i) => mkLine(n, i, s));
      return { number: n, width: 595.32, height: 841.92, paths: [], issues: [], raw: built.map((l) => l._raw), lines: built.map(({ _raw, ...l }) => l) };
    };
    // 97639 p1 party indents + p4 deep nested list + p12 shallow ｂ hanging + p18->p19 （被告の主張） return
    const p1 = mkP(1, [
      { x0: 96.38, x1: 256.33, y: 142.23, text: '令和８年１２月９日判決言渡' },
      { x0: 96.38, x1: 558.56, y: 166.47, text: '令和８年（行ケ）第１００３７号　審決取消請求事件' },
      { x0: 244.37, x1: 318.07, y: 239.1, text: '判　　決' },
      { x0: 182.81, x1: 516.24, y: 287.46, text: '第１事件原告・第２事件被告　明光ホームテック株式会社' },
      { x0: 182.81, x1: 330.28, y: 311.7, text: '（以下「原告」という。）' },
      { x0: 182.81, x1: 515.52, y: 360.06, text: '同訴訟代理人弁護士　三木浩太郎' },
      { x0: 355.51, x1: 515.52, y: 384.32, text: '早川尚志' },
      { x0: 243.05, x1: 316.63, y: 698.89, kind: 'heading', text: '主　　文' },
      { x0: 182.81, x1: 441.46, y: 723.13, text: '１　原告及び被告の請求をいずれも棄却する。' },
      { x0: 243.05, x1: 316.63, y: 747.37, kind: 'heading', text: '事実及び理由' },
      { x0: 321.67, x1: 327.54, y: 779.9, kind: 'footer', text: '1' },
    ]);
    const p2 = mkP(2, [
      { x0: 96.38, x1: 200, y: 142.23, text: '第２　事案の概要' },
      { x0: 145.7, x1: 552.44, y: 166.47, text: '(ｱ)　意匠登録公報には以下の考案（甲１考案）が記載されている。' },
      { x0: 170.45, x1: 256.42, y: 190.71, text: '背もたれ部と、' },
      { x0: 170.45, x1: 453.51, y: 214.83, text: '背もたれ部の下部から後方に延びるストッパーと、' },
      { x0: 170.45, x1: 342.61, y: 239.1, text: 'を備えた背もたれクッション。' },
      { x0: 164.21, x1: 552.11, y: 287.46, text: 'ｂ　相違点４－２について、甲４考案の支柱及びストツパーは、背もた' },
      { x0: 170.45, x1: 552.05, y: 311.7, text: 'れとして荷重を支えるために、背板の中央よりも上部から後方に延び' },
      { x0: 170.45, x1: 400.0, y: 335.82, text: 'ることが明らかである。' },
      { x0: 120.98, x1: 207.05, y: 650.51, text: '（原告の主張）' },
      { x0: 145.7, x1: 552.21, y: 674.75, text: '底面部と肘置き部の配置について、本件明細書には開示や示唆がない' },
      { x0: 133.34, x1: 330.2, y: 698.89, text: 'ため実施可能要件に違反する。' },
      { x0: 120.98, x1: 207.05, y: 723.13, text: '（被告の主張）' },
      { x0: 145.7, x1: 552.35, y: 747.37, text: '本件明細書は、原告が主張する上記①～④の全ての実施形態の記載を要求' },
      { x0: 318.79, x1: 330.54, y: 779.9, kind: 'footer', text: '2' },
    ]);
    const p3 = mkP(3, [
      { x0: 133.34, x1: 552.25, y: 142.23, text: 'されるものではなく、少なくとも上記①に関して複数の実施形態を開示して' },
      { x0: 133.34, x1: 404.05, y: 166.47, text: 'おり、実施可能要件に係る規範に適合している。' },
      { x0: 110.78, x1: 547.08, y: 214.83, text: '４　決定が認定した甲２発明の内容、本件各発明との対比（一致点及び相違点の' },
      { x0: 120.02, x1: 410.78, y: 239.1, text: '認定）並びに甲１及び甲２に記載された各事項の内容' },
      { x0: 122.9, x1: 231.86, y: 263.22, text: '⑴　甲２発明の内容' },
      { x0: 169.61, x1: 547.0, y: 311.7, text: '本件発明１では、「前記制御部は、前記読取装置が前記薬剤識別情報を' },
      { x0: 162.53, x1: 547.12, y: 335.82, text: '再度読取ったときに、一致するかを判定する」のに対し、甲２発明では、' },
      { x0: 162.53, x1: 280.0, y: 360.06, text: 'そのように特定されていない点。' },
      { x0: 148.34, x1: 553.2, y: 408.44, text: '１が運ばれてきた側のカバー１４を開状態にして薬剤を補充する」こと」' },
      { x0: 110.78, x1: 280.34, y: 432.68, text: '５　原告の主張する取消事由等' },
      { x0: 183.65, x1: 486.53, y: 481.04, text: 'めの業務手順書」作成マニュアル（平成３０年改訂版））' },
      { x0: 180.77, x1: 386.69, y: 505.28, text: '「第３章　調剤室における医薬品管理' },
      { x0: 132.26, x1: 546.66, y: 753.01, text: '⑹　取消事由６（本件決定の「特許権者の主張について」「（ア）」に対する判' },
      { x0: 318.79, x1: 330.54, y: 779.9, kind: 'footer', text: '3' },
    ]);
    const p4 = mkP(4, [
      { x0: 148.34, x1: 245.18, y: 147.87, text: '断誤り）について' },
      { x0: 153.26, x1: 546.63, y: 172.11, text: '原告は、甲１装置と甲２装置とでは、備える機構、前提構成及び機能が大' },
      { x0: 141.26, x1: 547.2, y: 196.35, text: 'きく異なるから、動機付けはないと主張する。' },
      { x0: 318.79, x1: 330.54, y: 779.9, kind: 'footer', text: '4' },
    ]);
    const texts = documentBlocks([p1, p2, p3, p4], new Map()).map(textOf);
    assert.ok(texts.some((t) => /^　+第１事件原告/.test(t)), `97639 p1 party indent: ${JSON.stringify(texts)}`);
    assert.ok(texts.some((t) => /^　+（以下「原告」という。）$/.test(t)), `97639 p1 alias indent: ${JSON.stringify(texts)}`);
    assert.ok(texts.some((t) => /^　+背もたれ部の下部から後方に延びるストッパーと、$/.test(t)), `97639 p4 deep list indent: ${JSON.stringify(texts)}`);
    assert.ok(texts.some((t) => t.includes('背もたれとして荷重を支えるために')), `97639 p12 shallow ｂ join: ${JSON.stringify(texts)}`);
    assert.ok(texts.some((t) => t.includes('記載を要求されるものではなく')), `97639 p18->p19 （被告の主張） return: ${JSON.stringify(texts)}`);
    assert.ok(texts.some((t) => t.includes('一致点及び相違点の認定）並びに')), `97620 p5 ４ heading join: ${JSON.stringify(texts)}`);
    assert.ok(texts.some((t) => t.includes('薬剤識別情報を再度読取ったときに')), `97620 p6 -0.59em return: ${JSON.stringify(texts)}`);
    assert.ok(!texts.some((t) => t.includes('こと」５')), `97620 p7 ５ split: ${JSON.stringify(texts)}`);
    assert.ok(!texts.some((t) => t.includes('改訂版））「第３章')), `97620 p25 「第３章 split: ${JSON.stringify(texts)}`);
    assert.ok(texts.some((t) => t.includes('に対する判断誤り）について')), `97620 p31->p32 ⑹ join: ${JSON.stringify(texts)}`);
  });
});

describe('10483 intercell space & cross-page body, and 97620 terminal bullet parenthesis tail', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const { documentBlocks, documentItems, makePage } = _m3;
  const textOf = (b) => b.parts.map((p) => p.text).join('');
  const raster = { data: new Uint8ClampedArray(600 * 900 * 4).fill(255), width: 600, height: 900, scale: 3 };
  const rawItem = (text, x, y, width = Array.from(text).length * 11.04, height = 11.04) => ({
    text, x, y, width, height, dir: 'ltr', hasEOL: true, transform: [height, 0, 0, height, x, y], fontName: 'f1',
  });

  test('10483: intercell geometry space after 担 is not attached to vertical cell, joining 担当部; body below table joins p1->p2', () => {
    const raw1 = [
      rawItem('判決年月日', 82.92, 90.51, 55.2),
      rawItem('平成１６年２月２７日', 198.36, 90.51, 110.4),
      rawItem('担', 329.88, 90.51, 11.04),
      rawItem(' ', 340.92, 90.51, 0),
      rawItem('東京高等裁判所', 357.48, 90.51, 88.32),
      rawItem('当', 329.88, 100.35, 11.04),
      rawItem('事件番号', 82.92, 110.31, 44.16),
      rawItem('平成１５年（ネ）１２２３号', 198.36, 110.31, 120),
      rawItem('部', 329.88, 110.31, 11.04),
      rawItem('（旧　第６民事部）', 357.48, 110.31, 99.36),
      rawItem('○　専用実施権を設定した特許権者についても差止請求権が認められる。', 82.92, 140.07, 396),
      rawItem('○　バイオテクノロジー関連の先端技術に関する特許権侵害が認められた事例', 82.92, 159.99, 420),
      rawItem('本件は，発明の名称を「生体高分子−リガンド分子の安定複合体構造の探索方法」とす', 82.92, 199.59, 469.56),
      rawItem('る特許発明についての特許権者及び専用実施権者が，プログラムを記録した媒体を輸入し', 70.92, 735.47, 481.56),
      rawItem('て販売している相手方に対し，当該発明の技術的範囲に属すると主張して差止めを請求', 70.92, 755.27, 481.56),
      rawItem('すべき理由はない。」として，原判決が根拠とした明細書上の記載は，本件特許発明の最', 70.92, 775.1, 481.46),
      rawItem('- 1 -', 301.8, 795.74, 20.11),
    ];
    const p1 = makePage(1, 595.32, 841.92, raw1, raster, [{ x0: 77.16, x1: 546.48, y0: 175.35, y1: 175.95 }], new Map([[3, { gap: 16.56 }]]));
    p1.referenceTables = [
      {
        xs: [76.98, 149.22, 323.94, 348.06, 546.78],
        ys: [76.38, 96.3, 116.1, 175.62],
        spans: [
          { row: 0, col: 2, rowspan: 2, colspan: 1 },
          { row: 0, col: 3, rowspan: 2, colspan: 1 },
          { row: 2, col: 0, rowspan: 1, colspan: 4 },
        ],
        rows: [
          [[[0]], [[1]], [[2, 3], [5], [8]], [[4], [9]]],
          [[[6]], [[7]], [], []],
          [[[10], [11]], [], [], []],
        ],
        boundarySpaces: [],
      },
    ];
    p1.issues.push('罫線付きの表・格子構造: 行列関係未解決');
    p1.issues.push('複数段・表の可能性: 読み順未解決');
    const raw2 = [
      rawItem('良実施例の構成のものにすぎず，「ダミー原子」をこれに限定して解釈すべき根拠はない，', 70.92, 80.55, 483.6),
      rawItem('と判断した。', 70.92, 100.35, 71.26),
      rawItem('- 2 -', 301.8, 795.74, 20.11),
    ];
    const p2 = makePage(2, 595.32, 841.92, raw2, raster, []);
    const blocks = documentBlocks([p1, p2], new Map());
    const items = documentItems(blocks, [p1, p2], true);
    assert.equal(items[0].kind, 'table');
    assert.equal(items[0].rows[0][2].parts.map((x) => x.text).join(''), '担当部');
    const offItems = documentItems(blocks, [p1, p2], false);
    assert.equal(offItems[0].rows[0][2].parts.map((x) => x.text).join(''), '担\n当\n部');
    const texts = items.filter((x) => x.kind !== 'table').map(textOf);
    assert.ok(texts.some((t) => t.includes('本件特許発明の最良実施例の構成のものにすぎず')), `p1->p2 join: ${JSON.stringify(texts)}`);
  });

  test('97620 p25: shallow 0.52em hanging bullet line closing parenthesis before footer joins cleanly', () => {
    const mkL = (pageNum, idx, x0, x1, y, text, kind = 'body') => ({
      x0, x1, y, height: 12, kind, bands: [],
      parts: [{ text, underline: false, origin: 'extracted', item: idx, start: 0, end: text.length, page: pageNum, line: idx + 1 }],
      _raw: { text, x: x0, y, width: x1 - x0, height: 12, dir: 'ltr', hasEOL: true, transform: [12, 0, 0, 12, x0, y], fontName: 'f1' },
    });
    const mkP = (n, specs) => {
      const built = specs.map((sp, i) => mkL(n, i, ...sp));
      return { number: n, width: 595.32, height: 841.92, paths: [], issues: [], raw: built.map((l) => l._raw), lines: built.map(({ _raw, ...l }) => l) };
    };
    const p1 = mkP(1, [
      [98.66, 236.66, 148.63, '令和８年１２月３日判決言渡'],
      [256.25, 377.35, 220.5, '判　決'],
      [256.25, 377.35, 680.41, '主　文', 'heading'],
      [207.77, 365.21, 704.65, '１　原告の請求を棄却する。'],
      [256.25, 378.67, 753.01, '事 実 及 び 理 由', 'heading'],
      [319.51, 326.18, 778.5, '1', 'footer'],
    ]);
    const p25 = mkP(2, [
      [220.13, 547.01, 680.41, '・調剤者以外の者による確認（調剤者以外の者がいない場合'],
      [226.49, 456.65, 704.65, 'には、時間をおいて確認するなどの工夫）'],
      [220.25, 547.08, 728.77, '・処方監査、疑義照会の再確認」（乙１別添の記載頁数の１６'],
      [226.49, 311.23, 753.01, '頁等から抜粋）'],
      [316.27, 329.66, 778.5, '2', 'footer'],
    ]);
    const texts = documentBlocks([p1, p25], new Map()).map(textOf);
    assert.ok(texts.some((t) => t.includes('記載頁数の１６頁等から抜粋）')), `97620 p25 tail join: ${JSON.stringify(texts)}`);
  });
});

describe('10483 first-line completed wrap, 97620 p26 bullets, 97608 bibliography/party appendix, and 97420 patterns', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const { documentBlocks } = _m3;
  const W = '　';
  const textOf = (b) => b.parts.map((p) => p.text).join('');
  const mkL = (pageNum, idx, x0, x1, y, text, { height = 12, kind = 'body', sourceGlyphs } = {}) => ({
    x0, x1, y, height, kind, bands: [],
    parts: [{ text, underline: false, origin: 'extracted', item: idx, start: 0, end: text.length, page: pageNum, line: idx + 1 }],
    ...(sourceGlyphs ? { sourceGlyphs } : {}),
    _raw: { text, x: x0, y, width: x1 - x0, height, dir: 'ltr', hasEOL: true, transform: [height, 0, 0, height, x0, y], fontName: 'f1' },
  });
  const mkP = (n, specs, extra = {}) => {
    const built = specs.map((sp, i) => mkL(n, i, sp[0], sp[1], sp[2], sp[3], sp[4]));
    return { number: n, width: 595.32, height: 841.92, paths: [], issues: [], raw: built.map((l) => l._raw), lines: built.map(({ _raw, ...l }) => l), ...extra };
  };

  test('10483 p1: first-line-indented sentence-ending row joins returning-left body on proved header-table page', () => {
    const p1 = mkP(
      1,
      [
        [82.92, 552.48, 199.59, '本件は，発明の名称を「探索方法」とする特許発明についての特許権者らが，差止を求', { height: 11.04 }],
        [70.92, 552.48, 219.39, 'めた事案であり，本件特許発明の技術的範囲に属するかどうかが争点となったものである', { height: 11.04 }],
        [70.92, 552.48, 239.19, 'ところ，本件の第一の争点について原判決の判断を維持した上で，第二の争点について', { height: 11.04 }],
        [70.92, 220.0, 258.99, '以下のとおり判断した。', { height: 11.04 }],
        [82.92, 552.48, 278.79, '本件の第二の争点は，ロ号方法が本件特許発明の技術的範囲に属するかどうかである。', { height: 11.04 }],
        [70.92, 552.48, 298.59, '本件特許発明は，いわゆるバイオテクノロジーに関連する発明であり，構造を探索する', { height: 11.04 }],
        [70.92, 220.0, 318.39, '方法である。', { height: 11.04 }],
      ],
      {
        paths: [{ x0: 77.16, x1: 546.48, y0: 175.35, y1: 175.95 }],
        referenceTables: [{ xs: [76.98, 546.78], ys: [76.38, 175.62], rows: [[]], boundarySpaces: [] }],
        issues: ['罫線付きの表・格子構造: 行列関係未解決'],
      },
    );
    const texts = documentBlocks([p1], new Map()).map(textOf);
    assert.ok(texts.some((t) => t.includes('どうかである。本件特許発明は')), `10483 first-line completed wrap: ${JSON.stringify(texts)}`);
  });

  test('97620 p26: ● and 「・ / ・ hanging bullet items join cleanly', () => {
    const p1 = mkP(1, [
      [98.66, 236.66, 148.63, '令和８年１２月３日判決言渡'],
      [256.25, 377.35, 220.5, '判　決'],
      [256.25, 377.35, 680.41, '主　文', { kind: 'heading' }],
      [207.77, 365.21, 704.65, '１　棄却する。'],
      [256.25, 378.67, 753.01, '事実及び理由', { kind: 'heading' }],
      [319.51, 326.18, 778.5, '1', { kind: 'footer' }],
    ]);
    const p26 = mkP(2, [
      [229.73, 546.85, 244.74, '●　機器への医薬品充填時に医薬品バーコードを利用する'],
      [247.73, 547.2, 268.98, 'など充填間違いの防止対策を行うことが望ましい」（乙'],
      [247.73, 453.7, 293.1, '１別添の記載頁数６７頁等から抜粋）'],
      [182.93, 546.79, 365.7, '「・誤って他の薬剤を充填することにより、複数の患者に対する事'],
      [205.13, 289.85, 389.96, '故へと繋がる。'],
      [195.05, 546.67, 414.2, '・充填間違いによっては重大な事故に繋がることもあるので注意'],
      [205.13, 253.49, 438.32, 'が必要。'],
      [195.05, 546.67, 462.56, '・充填間違いを防止するためには、各薬局で充填及びチェック方'],
      [205.13, 459.53, 486.8, '法に関する手順を作成し、事故防止に努める。'],
      [219.17, 455.33, 510.92, '例）複数の薬剤師で確認して充填を行う。」'],
      [316.27, 329.66, 778.5, '2', { kind: 'footer' }],
    ]);
    const texts = documentBlocks([p1, p26], new Map()).map(textOf);
    assert.ok(texts.some((t) => t.includes('バーコードを利用するなど充填間違いの防止対策')), `● join: ${JSON.stringify(texts)}`);
    assert.ok(texts.some((t) => t.includes('患者に対する事故へと繋がる。')), `「・ join: ${JSON.stringify(texts)}`);
    assert.ok(texts.some((t) => t.includes('こともあるので注意が必要。')), `・1 join: ${JSON.stringify(texts)}`);
    assert.ok(texts.some((t) => t.includes('チェック方法に関する手順を作成し')), `・2 join: ${JSON.stringify(texts)}`);
  });

  test('97608: bibliography hanging/URL indent, p11->p12 hanging before child ア, and centered 当事者目録 with party indents', () => {
    const p1 = mkP(1, [
      [96.38, 256.32, 142.23, '令和８年１２月２日判決言渡'],
      [96.38, 392.11, 166.47, '令和８年（行ケ）第１００１５号　審決取消請求事件'],
      [244.37, 318.07, 214.83, '判　決'],
      [243.05, 316.63, 260, '主　文', { kind: 'heading' }],
      [182.81, 342.65, 290, '１　棄却する。'],
      [243.05, 316.63, 330, '事実及び理由', { kind: 'heading' }],
      [132.02, 520.1, 360, '引用文献２：History of Changes for Study: NCT03881852 Clinical'],
      [206.09, 538.09, 384, 'Outcomes in Narcolepsy and Cataplexy: An Evaluation of'],
      [206.09, 464.74, 408, 'Reboxetine Treatment (CONCERT) (CONCERT)，'],
      [206.09, 544.86, 432, 'ClinicalTrials.gov Archive: NCT03881852 on 2019_10_28,'],
      [206.09, 313.75, 456, '2019 年 10 月 28 日,'],
      [206.09, 550.43, 480, 'https://clinicaltrials.gov/ct2/history/NCT03881852?A=11&'],
      [206.09, 551.04, 504, 'B=11&C=merged#StudyPageTop，NCT03881852 (Version 11)（甲'],
      [206.09, 230.45, 528, '２）'],
      [120.98, 552.13, 747.37, '⑵　これに対し、原告は次のとおり主張するが、いずれも採用することができ'],
      [319.03, 330.18, 779.9, '1', { kind: 'footer' }],
    ]);
    const p2 = mkP(2, [
      [133.34, 169.92, 142.23, 'ない。'],
      [133.34, 552.32, 166.47, 'ア　原告は、引用文献１及び２の組合せには示唆がないと主張する。'],
      [148.22, 295.03, 240, '知的財産高等裁判所第４部'],
      [221.81, 515.64, 280, '裁判長裁判官　長谷川　浩　二'],
      [319.03, 330.18, 779.9, '2', { kind: 'footer' }],
    ]);
    const p3 = mkP(
      3,
      [
        [96.38, 145.31, 142.23, '（別紙）'],
        [293.71, 354.98, 166.47, '当事者目録'],
        [195.05, 527.64, 239.1, '原　告　アクスサム　セラピューティクス'],
        [343.15, 466.04, 263.22, 'インコーポレイテッド'],
        [318.79, 330.54, 779.9, '3', { kind: 'footer' }],
      ],
      { issues: ['複数段・表の可能性: 読み順未解決'] },
    );
    const blocks = documentBlocks([p1, p2, p3], new Map());
    const texts = blocks.map(textOf);
    assert.ok(texts.some((t) => t.includes('CONCERT)，ClinicalTrials.gov')), `97608 biblio long-token join: ${JSON.stringify(texts)}`);
    assert.ok(texts.some((t) => /^　+https:\/\/clinicaltrials\.gov/.test(t)), `97608 URL indent: ${JSON.stringify(texts)}`);
    assert.ok(texts.some((t) => t.includes('いずれも採用することができない。')), `97608 p11->p12 join: ${JSON.stringify(texts)}`);
    assert.ok(blocks.some((b) => b.centered && textOf(b) === '当事者目録'), `97608 centered 当事者目録: ${JSON.stringify(blocks.map((b) => [b.centered, textOf(b)]))}`);
    assert.ok(texts.some((t) => /^　+原　告/.test(t)), `97608 appendix party indent: ${JSON.stringify(texts)}`);
    assert.ok(texts.some((t) => /^　+ ?インコーポレイテッド$/.test(t)), `97608 appendix value indent: ${JSON.stringify(texts)}`);
  });

  test('97420: セガ party collapse + trailing space tolerance, p6 parenthetic return, p12 signature pitch fallback, and p13-14 appendix', () => {
    const mkGlyphs = (y, xs, str, trailX) => [
      ...Array.from(str, (ch, idx) => ({ text: ch, x0: xs[idx], x1: xs[idx] + 12, y, operator: Math.round(y * 100), index: idx })),
      ...(trailX !== undefined ? [{ text: ' ', x0: trailX, x1: trailX + 6, y, operator: Math.round(y * 100) + 1, index: 0 }] : []),
    ];
    const p1 = mkP(1, [
      [99.26, 270.49, 142.47, '令和８年１１月３０日判決言渡'],
      [99.26, 392.99, 167.07, '令和８年（行ケ）第２０００７号　審決取消請求事件'],
      [246.29, 368.59, 216.3, '判　決'],
      [172.73, 503.86, 265.5, '原　告　株式会社セガ', { sourceGlyphs: mkGlyphs(265.5, [172.73, 270.77, 344.35, 373.86, 403.37, 432.88, 462.27, 491.86], '原告株式会社セガ', 503.64) }],
      [172.73, 503.38, 314.7, '同訴訟代理人弁護士　田中克郎', { sourceGlyphs: mkGlyphs(314.7, [172.73, 184.96, 197.19, 209.42, 221.77, 234.0, 246.23, 258.46, 270.69, 344.35, 393.34, 442.3, 491.38], '同訴訟代理人弁護士田中克郎') }],
      [172.73, 503.38, 339.3, '同　佐藤力哉', { sourceGlyphs: mkGlyphs(339.3, [172.73, 344.35, 393.34, 442.3, 491.38], '同佐藤力哉') }],
      [246.29, 368.59, 609.95, '主　文', { kind: 'heading' }],
      [135.98, 294.97, 634.55, '１　棄却する。'],
      [246.29, 367.39, 683.77, '事実及び理由', { kind: 'heading' }],
      [323.35, 328.63, 789.36, '1', { kind: 'footer' }],
    ]);
    const p6 = mkP(2, [
      [135.98, 552.6, 265.5, 'そして、本願指定商品（無体物であり、引用指定商品に比し低廉である。）'],
      [123.74, 552.48, 290.1, 'は、主にオンラインストアにおいてダウンロード販売され、パッケージソフト'],
      [123.74, 400.0, 314.7, 'ウェアについても販売されている。'],
      [148.22, 295.03, 388.52, '知的財産高等裁判所第２部'],
      [221.81, 515.64, 437.72, '裁判長裁判官　森冨義明'],
      [258.53, 515.64, 486.92, '裁判官　菊池絵理'],
      [258.53, 515.64, 536.15, '裁判官　頼晋一'],
      [320.71, 331.27, 789.36, '2', { kind: 'footer' }],
    ]);
    const p13 = mkP(3, [
      [99.26, 147.98, 142.47, '（別紙）'],
      [302.23, 350.95, 167.07, '商標目録'],
      [123.74, 552.17, 314.7, '第９類　携帯電話機用ゲームプログラム、コンピュータゲームソフトウェア、'],
      [172.85, 552.37, 339.3, 'コンピュータ用ゲームプログラム、バーチャルリアリティゲーム用ソ'],
      [172.85, 233.81, 363.9, 'フトウエア'],
      [99.26, 270.49, 388.52, '【出願日】令和５年１２月６日'],
      [99.26, 380.76, 413.12, '【分割の表示】商願２０２３－１３５４５９の分割'],
      [160.58, 552.15, 437.72, '（訳：データ・電子データ・映像及び音響の表示用・編集用・記録'],
      [172.85, 552.37, 462.32, '用・符号化用・保存用・転送用・送信用又は再生用の電子装置（ビデ'],
      [172.85, 307.36, 486.92, 'オゲームプレイ用電子装置を除く。））'],
      [99.26, 417.48, 511.52, '【国際登録の年月日】２０２２年（令和４年）３月２２日'],
      [99.26, 294.97, 536.15, '【登録年月日】令和６年３月１５日'],
      [320.71, 331.27, 789.36, '3', { kind: 'footer' }],
    ]);
    // Provide sourceLeading on p6 L5 (森冨) and L7 (頼) with pitch 12.24, omitting L6 (菊池, margin 15)
    const leading = new Map([[2, new Map([
      [5, { x0: 99.26, x1: 221.81, advances: Array(10).fill(12.255) }],
      [7, { x0: 99.26, x1: 258.53, advances: Array(13).fill(12.25) }],
    ])]]);
    const texts = documentBlocks([p1, p6, p13], new Map(), undefined, leading).map(textOf);
    assert.ok(texts.some((t) => t.includes('株式会社セガ') && !t.includes('株　式')), `セガ collapse: ${JSON.stringify(texts)}`);
    assert.ok(texts.some((t) => t.includes('低廉である。）は、主にオンラインストア')), `97420 p6 parenthetic return: ${JSON.stringify(texts)}`);
    assert.ok(texts.some((t) => t === W.repeat(13) + '裁判官　菊池絵理'), `97420 p12 菊池 pitch indent: ${JSON.stringify(texts)}`);
    assert.ok(texts.some((t) => t.includes('ソフトウェア、コンピュータ用ゲームプログラム') && t.endsWith('フトウエア')), `97420 p13 第９類 join: ${JSON.stringify(texts)}`);
    assert.ok(texts.some((t) => t === '【出願日】令和５年１２月６日'), `97420 p13 【出願日】 split: ${JSON.stringify(texts)}`);
    assert.ok(texts.some((t) => t.includes('編集用・記録用・符号化用')), `97420 p14 （訳： join: ${JSON.stringify(texts)}`);
    assert.ok(texts.some((t) => t === '【国際登録の年月日】２０２２年（令和４年）３月２２日'), `97420 p14 【国際登録の年月日】 split: ${JSON.stringify(texts)}`);
    assert.ok(texts.some((t) => t === '【登録年月日】令和６年３月１５日'), `97420 p14 【登録年月日】 split: ${JSON.stringify(texts)}`);
  });
});

describe('Signatures pitch, Latin trailing source space, margin layout 0.85em, anonymous parties, patent peers, sandwiched footers, and tail guards', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const { documentBlocks, makePage, defaultRestoration } = _m3;
  const W = '　';
  const textOf = (b) => b.parts.map((p) => p.text).join('');
  const raster = { data: new Uint8ClampedArray(600 * 900 * 4).fill(255), width: 600, height: 900, scale: 3 };
  const mkL = (pageNum, idx, x0, x1, y, text, { height = 12, kind = 'body', sourceGlyphs, trailingSourceSpace } = {}) => ({
    x0, x1, y, height, kind, bands: [],
    parts: [{ text, underline: false, origin: 'extracted', item: idx, start: 0, end: text.length, page: pageNum, line: idx + 1 }],
    ...(sourceGlyphs ? { sourceGlyphs } : {}),
    ...(trailingSourceSpace ? { trailingSourceSpace } : {}),
    _raw: { text, x: x0, y, width: x1 - x0, height, dir: 'ltr', hasEOL: true, transform: [height, 0, 0, height, x0, y], fontName: 'f1' },
  });
  const mkP = (n, specs, extra = {}) => {
    const built = specs.map((sp, i) => mkL(n, i, sp[0], sp[1], sp[2], sp[3], sp[4]));
    return { number: n, width: 595.32, height: 841.92, paths: [], issues: [], raw: built.map((l) => l._raw), lines: built.map(({ _raw, ...l }) => l), ...extra };
  };

  test('97608 p3 & 97420 p14: trailing ASCII space glyph from sourceGlyphs joins English lines with space instead of newline', () => {
    const raw = [
      { text: '第９類　Electronic devices for encoding,', x: 123.74, y: 314.7, width: 434.9, height: 12, dir: 'ltr', hasEOL: true, transform: [12, 0, 0, 12, 123.74, 314.7], fontName: 'f1' },
      { text: 'storing, transferring data,', x: 172.85, y: 339.3, width: 379.8, height: 12, dir: 'ltr', hasEOL: true, transform: [12, 0, 0, 12, 172.85, 339.3], fontName: 'f1' },
      { text: 'electronic data excluding devices', x: 172.85, y: 363.9, width: 379.6, height: 12, dir: 'ltr', hasEOL: true, transform: [12, 0, 0, 12, 172.85, 363.9], fontName: 'f1' },
      { text: 'for playing video games.', x: 172.85, y: 388.5, width: 200.0, height: 12, dir: 'ltr', hasEOL: true, transform: [12, 0, 0, 12, 172.85, 388.5], fontName: 'f1' },
    ];
    const glyphs = [
      { text: ',', x0: 552.64, x1: 558.64, y: 314.7, operator: 1, index: 0 },
      { text: ' ', x0: 558.64, x1: 562.0, y: 314.7, operator: 1, index: 1 },
      { text: ',', x0: 546.65, x1: 552.65, y: 339.3, operator: 2, index: 0 },
      { text: ' ', x0: 552.65, x1: 556.0, y: 339.3, operator: 2, index: 1 },
      { text: 's', x0: 546.45, x1: 552.45, y: 363.9, operator: 3, index: 0 },
      { text: ' ', x0: 552.45, x1: 556.0, y: 363.9, operator: 3, index: 1 },
    ];
    const p = makePage(1, 595.32, 841.92, raw, raster, [], new Map(), [], () => glyphs);
    assert.equal(p.lines[0].trailingSourceSpace, true);
    assert.equal(p.lines[2].trailingSourceSpace, true);
    const on = documentBlocks([p], new Map(), defaultRestoration).map(textOf);
    assert.ok(on.some((t) => t.includes('encoding, storing,') && t.includes('data, electronic') && t.includes('devices for playing')), `joined English: ${JSON.stringify(on)}`);
    assert.ok(!p.issues.some((s) => s.includes('英数文字')), `no false Latin warning: ${JSON.stringify(p.issues)}`);
    const off = documentBlocks([p], new Map(), { leading: true, internal: true, paragraph: false }).map(textOf);
    assert.equal(off.length, 4, 'paragraph=false must keep 4 physical lines without trailing spaces');
    assert.ok(off.every((t) => !t.endsWith(' ')));
  });

  test('97243 p14: established margin-number layout excludes 0.807em numbers on 10pt appendix page', () => {
    const layout = [{ width: 595.32, height: 841.92, right: 78.43, size: 8.04, font: 'fM', firstY: 242.76, pitch: 120.26 }];
    const raw = [
      { text: '（別紙）', x: 96.38, y: 142.11, width: 48, height: 12, dir: 'ltr', hasEOL: true, transform: [12, 0, 0, 12, 96.38, 142.11], fontName: 'fB' },
      { text: '5', x: 74.66, y: 242.76, width: 3.77, height: 8.04, dir: 'ltr', hasEOL: false, transform: [8.04, 0, 0, 8.04, 74.66, 242.76], fontName: 'fM' },
      { text: 'Ｘ線源１に対して対向するＸ線検出器５と、', x: 106.46, y: 239.41, width: 201.7, height: 9.96, dir: 'ltr', hasEOL: true, transform: [9.96, 0, 0, 9.96, 106.46, 239.41], fontName: 'fB' },
      { text: '10', x: 70.94, y: 363.02, width: 7.49, height: 8.04, dir: 'ltr', hasEOL: false, transform: [8.04, 0, 0, 8.04, 70.94, 363.02], fontName: 'fM' },
      { text: '全面撮像が停止されたとき、撮像制御部９は制御し、', x: 96.38, y: 359.65, width: 353.2, height: 9.96, dir: 'ltr', hasEOL: true, transform: [9.96, 0, 0, 9.96, 96.38, 359.65], fontName: 'fB' },
      { text: '15', x: 70.94, y: 483.28, width: 7.49, height: 8.04, dir: 'ltr', hasEOL: false, transform: [8.04, 0, 0, 8.04, 70.94, 483.28], fontName: 'fM' },
      { text: 'の先端位置を指定する操作部１２を備え、', x: 96.38, y: 479.91, width: 333.1, height: 9.96, dir: 'ltr', hasEOL: true, transform: [9.96, 0, 0, 9.96, 96.38, 479.91], fontName: 'fB' },
    ];
    const p = makePage(14, 595.32, 841.92, raw, raster, [], new Map(), layout);
    assert.deepEqual(p.marginLineNumbers, [1, 3, 5]);
    assert.ok(!p.lines.some((l) => l.parts.some((x) => x.text === '5' || x.text === '10')));
  });

  test('97352 & 97464 p1: 1-char anonymous party rows and condensed 8.4pt role collapse cleanly', () => {
    const mkG = (y, xs, str, w = 12) =>
      Array.from(str, (ch, idx) => ({ text: ch, x0: xs[idx], x1: xs[idx] + (Array.isArray(w) ? w[idx] : w), y, operator: Math.round(y * 100), index: idx }));
    const p1 = mkP(1, [
      [96.38, 268.68, 142.23, '令和８年１１月２５日判決言渡'],
      [96.38, 392.11, 166.47, '令和８年（行ケ）第２０００１号　審決取消請求事件'],
      [268.97, 342.67, 214.83, '判　決'],
      [219.65, 379.63, 287.46, '原　告　Ｘ', { sourceGlyphs: mkG(287.46, [219.65, 318.31, 367.63], '原告Ｘ') }],
      [219.65, 527.88, 311.7, '同訴訟代理人弁護士　浜田治雄', {
        sourceGlyphs: mkG(311.7, [219.65, 232.49, 245.33, 258.16, 271.0, 283.84, 296.71, 309.55, 322.27, 367.75, 417.22, 466.54, 515.88], '同訴訟代理人弁護士浜田治雄', [8.4, 8.4, 8.4, 8.4, 8.4, 8.4, 8.4, 8.4, 8.4, 12, 12, 12, 12]),
      }],
      [219.65, 528.24, 360.06, '被　告　特許庁長官', { sourceGlyphs: mkG(360.06, [219.65, 318.31, 367.63, 404.7, 441.89, 478.96, 516.24], '被告特許庁長官') }],
      [219.65, 528.0, 384.32, '同指定代理人　綿引隆', { sourceGlyphs: mkG(384.32, [219.65, 239.45, 259.25, 279.05, 298.85, 318.79, 367.87, 417.34, 516.0], '同指定代理人綿引隆') }],
      [367.63, 527.76, 408.44, '松永稔', { sourceGlyphs: mkG(408.44, [367.63, 417.1, 515.76], '松永稔') }],
      [267.65, 341.23, 505.28, '主　文', { kind: 'heading' }],
      [182.81, 342.65, 529.55, '１　原告の請求を棄却する。'],
      [269.09, 342.71, 626.27, '事実及び理由', { kind: 'heading' }],
      [333.67, 339.54, 779.9, '1', { kind: 'footer' }],
    ]);
    const texts = documentBlocks([p1], new Map()).map(textOf);
    assert.ok(texts.some((t) => t.includes('同訴訟代理人弁護士') && !t.includes('同 訴 訟')), `condensed role collapse: ${JSON.stringify(texts)}`);
    assert.ok(texts.some((t) => t.includes('同指定代理人') && !t.includes('同 指 定')), `指定代理人 collapse: ${JSON.stringify(texts)}`);
  });

  test('97620/97464 signatures, 97464 p15 footer & p25->p26 figure tail, 97235 p13->p14 shallow tail, 97243 p2->p3, and 97601 p8 & p31->p32', () => {
    // 1. 97601 p8 consecutive patentLabel + 3.03em hanging + p31->p32 completed cross-page wrap
    const pHead = mkP(1, [
      [98.66, 236.66, 148.63, '令和８年１１月２６日判決言渡'],
      [98.66, 437.95, 172.11, '令和８年（行ケ）第１０００２号　審決取消請求事件'],
      [256.25, 377.35, 220.5, '判　決'],
      [256.25, 377.35, 300.0, '主　文', { kind: 'heading' }],
      [135.02, 340.0, 324.24, '１　原告の請求を棄却する。'],
      [256.25, 378.67, 380.0, '事実及び理由', { kind: 'heading' }],
      [110.78, 546.98, 420.0, '１ｂ３　第１導出路３２の第１冷媒ｒ１を第２冷媒ｒ２との間で熱交換して第１'],
      [147.14, 340.94, 444.24, '導入路３０に導く熱交換器３４と、'],
      [110.78, 559.1, 468.48, '１ｂ５　熱交換器３４から導出された第２冷媒ｒ２が流通する第２導出路３８と、'],
      [110.78, 546.98, 492.72, '１ｂ６　第２導出路３８の第２冷媒ｒ２の熱を放熱して第２導入路３６に導く放'],
      [147.14, 207.62, 516.96, '熱器４０と'],
      [110.78, 207.62, 541.2, '１ｂ′　を有し、'],
      [110.78, 546.98, 580.0, '【０００８】上記課題を解決するために、本発明に係る電動車両は、車両駆動用'],
      [98.66, 546.98, 604.24, 'の電動機を備える電動車両において、絶縁性の液冷媒が直接接触することによって'],
      [98.66, 546.98, 628.48, '冷却されるバッテリセル及び前記バッテリセルを収容し前記液冷媒が流通するバッ'],
      [98.66, 292.46, 652.72, '被覆されていることを特徴とする。'],
      [110.78, 546.98, 676.96, '【００１０】上記の電動車両において、前記バッテリセルの中央部には、前記液'],
      [98.66, 256.1, 701.2, '冷媒が直接接触し、被覆されていてもよい。'],
      [110.78, 546.98, 725.44, '【００２２】電動車両１０Ａは、放電時及び充電時に化学反応により発熱するバ'],
      [98.66, 546.67, 749.68, '≒１８００［ｋｇ／㎥］）等の絶縁性のフッ素系不活性液体を用いることができる。'],
      [316.27, 329.66, 778.5, '1', { kind: 'body' }],
    ]);
    const p2 = mkP(2, [
      [98.66, 546.98, 147.87, '第２冷媒ｒ２としては、第１冷媒ｒ１よりも密度の小さい冷媒が用いられる。この'],
      [98.66, 231.86, 172.11, '体であっても構わない。'],
      [132.74, 350.31, 695.41, '被検体にＸ線を照射するＸ線照射部と、'],
      [132.74, 422.76, 719.41, '前記被検体を透過したＸ線を検出するＸ線検出部と、'],
      [132.74, 552.7, 743.53, '前記被検体へのＸ線の第１照射において前記被検体を通過したＸ線に基づい'],
      [316.27, 329.66, 778.5, '2', { kind: 'body' }],
    ]);
    // Add a same-page return witness at 132.74 -> 120.62 on p2 for 97243 p2->p3
    p2.lines.splice(2, 0,
      mkL(2, 90, 132.74, 552.5, 400.0, '原告は、令和６年４月１９日付けで、本願につき拒絶の査定を受けたため、同'),
      mkL(2, 91, 120.62, 350.0, 424.0, '年７月１９日、不服審判請求をした。'),
    );
    const p3 = mkP(3, [
      [120.62, 552.31, 142.11, 'て第２Ｘ線画像を作成し、第１Ｘ線画像を作成する画像処理部と、'],
      [132.74, 552.62, 680.0, '本件商標と本件引用商標は非類似の商標というべきであり、原告の主張は採用で'],
      [120.62, 552.74, 704.0, 'きないものであるから、本件商標は商標法４条１項１１号に該当しないというべき'],
      [120.62, 552.74, 728.0, 'であり、本件審判請求は成り立たないとした本件審決の判断に誤'],
      [316.27, 329.66, 778.5, '3', { kind: 'body' }],
    ]);
    const p4 = mkP(
      4,
      [
        [120.62, 180.94, 142.11, 'りはない。'],
        [98.66, 158.9, 166.35, '第５　結論'],
        [159.26, 304.58, 300.0, '知的財産高等裁判所第３部'],
        [195.65, 268.25, 420.0, '裁判長裁判官'],
        [328.99, 498.1, 444.24, '佐藤達文'],
        [232.01, 268.25, 560.0, '裁判官'],
        [328.99, 498.1, 584.24, '今井弘晃'],
        [316.27, 329.66, 778.5, '4', { kind: 'body' }],
      ],
      { issues: ['複数段・表の可能性: 読み順未解決'] },
    );
    const makeSep = (pg, lineIdx, y, aText, ax, bText, bx) => {
      const i0 = pg.raw.length, i1 = i0 + 1;
      pg.raw.push(
        { text: aText, x: ax, y, width: aText.length * 12, height: 12, dir: 'ltr', hasEOL: false, transform: [12, 0, 0, 12, ax, y], fontName: 'f1' },
        { text: bText, x: bx, y, width: bText.length * 12, height: 12, dir: 'ltr', hasEOL: true, transform: [12, 0, 0, 12, bx, y], fontName: 'f1' },
      );
      pg.lines[lineIdx].parts = [
        { text: aText, underline: false, origin: 'extracted', item: i0, start: 0, end: aText.length, page: pg.number, line: lineIdx + 1 },
        { text: bText, underline: false, origin: 'extracted', item: i1, start: 0, end: bText.length, page: pg.number, line: lineIdx + 1 },
      ];
    };
    makeSep(p4, 4, 444.24, '佐', 328.99, '藤達文', 385.0);
    makeSep(p4, 6, 584.24, '今', 328.99, '井弘晃', 385.0);
    const p5 = mkP(5, [
      [219.89, 256.13, 220.5, '裁判官'],
      [328.99, 498.82, 244.74, '柵木澄子'],
      [316.27, 329.66, 778.5, '5', { kind: 'body' }],
    ]);
    // Sandwiched larger B4 appendix page 6 with bare numeral '6' between p5 and p7..p9
    const p6 = mkP(
      6,
      [
        [103.97, 151.97, 70.32, '（別紙）'],
        [121.45, 500.0, 200.0, '本願発明の内容等'],
        [398.27, 410.5, 1047.96, '6', { height: 11.1, kind: 'body' }],
      ],
      { width: 772.7, height: 1093.6, issues: ['罫線付きの表・格子構造: 行列関係未解決'] },
    );
    const p7 = mkP(7, [
      [98.66, 546.98, 680.0, 'ステップＳ１９８では、定期メンテナンス予定期日が到来したかどうかチェックし、'],
      [98.66, 546.98, 704.24, '期日が到来していなければステップＳ１７２に戻り、以下期日が到来しない限り繰'],
      [98.66, 546.98, 728.48, 'り返して種々の状況変換に対応し、動画コンテンツの'],
      [316.27, 329.66, 778.5, '7', { kind: 'body' }],
    ]);
    const p8 = mkP(
      8,
      [
        [98.66, 189.09, 147.87, '管理を継続する。'],
        [98.66, 380.59, 172.11, '【図１】　　　　【図２】'],
        [98.66, 380.59, 462.79, '【図４】　　　　【図８】'],
        [316.27, 329.66, 778.5, '8', { kind: 'body' }],
      ],
      {
        issues: ['複数段・表の可能性: 読み順未解決'],
        blockImages: [{ width: 200, height: 260, dataUrl: 'data:image/png;base64,AA==', afterLine: 2 }],
      },
    );
    makeSep(p8, 1, 172.11, '【図１】', 98.66, '【図２】', 332.0);
    makeSep(p8, 2, 462.79, '【図４】', 98.66, '【図８】', 332.0);
    const p9 = mkP(9, [
      [98.66, 200.0, 147.87, '以上'],
      [316.27, 329.66, 778.5, '9', { kind: 'body' }],
    ]);
    const texts = documentBlocks([pHead, p2, p3, p4, p5, p6, p7, p8, p9], new Map()).map(textOf);
    assert.ok(texts.some((t) => t.includes('第２導入路３６に導く放熱器４０と') && !t.includes('１ｂ５')), `97601 p8 １ｂ６ split & join: ${JSON.stringify(texts)}`);
    assert.ok(texts.some((t) => t.includes('用いることができる。第２冷媒ｒ２としては')), `97601 p31->p32 completed join: ${JSON.stringify(texts)}`);
    assert.ok(texts.some((t) => t.includes('通過したＸ線に基づいて第２Ｘ線画像を作成し')), `97243 p2->p3 clause return: ${JSON.stringify(texts)}`);
    assert.ok(texts.some((t) => t.includes('判断に誤りはない。')), `97235 p13->p14 shallow tail: ${JSON.stringify(texts)}`);
    assert.ok(texts.some((t) => t === W.repeat(19) + '佐藤達文'), `97620 p33 佐藤 pitch indent: ${JSON.stringify(texts)}`);
    assert.ok(texts.some((t) => t === W.repeat(10) + '裁判官'), `97620 p34 裁判官 pitch indent: ${JSON.stringify(texts)}`);
    assert.ok(texts.some((t) => t === W.repeat(19) + '柵木澄子'), `97620 p34 柵木 pitch indent: ${JSON.stringify(texts)}`);
    assert.ok(!texts.includes('6'), `97464 p15 sandwiched footer separated: ${JSON.stringify(texts)}`);
    assert.ok(texts.some((t) => t.includes('動画コンテンツの管理を継続する。')), `97464 p25->p26 figure tail: ${JSON.stringify(texts)}`);
  });
});

describe('97620/97608/97352/97464/97420 signatures, parties, English tail space, and 10540/10497/10499/10483 2004 layout patterns', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const { documentBlocks, makePage, defaultRestoration } = _m3;
  const W = '　';
  const textOf = (b) => b.parts.map((p) => p.text).join('');
  const raster = { data: new Uint8ClampedArray(600 * 900 * 4).fill(255), width: 600, height: 900, scale: 3 };
  const mkL = (pageNum, idx, x0, x1, y, text, { height = 12, kind = 'body', sourceGlyphs, trailingSourceSpace } = {}) => ({
    x0, x1, y, height, kind, bands: [],
    parts: [{ text, underline: false, origin: 'extracted', item: idx, start: 0, end: text.length, page: pageNum, line: idx + 1 }],
    ...(sourceGlyphs ? { sourceGlyphs } : {}),
    ...(trailingSourceSpace ? { trailingSourceSpace } : {}),
    _raw: { text, x: x0, y, width: x1 - x0, height, dir: 'ltr', hasEOL: true, transform: [height, 0, 0, height, x0, y], fontName: 'f1' },
  });
  const mkP = (n, specs, extra = {}) => {
    const built = specs.map((sp, i) => mkL(n, i, sp[0], sp[1], sp[2], sp[3], sp[4]));
    return { number: n, width: 595.32, height: 841.92, paths: [], issues: [], raw: built.map((l) => l._raw), lines: built.map(({ _raw, ...l }) => l), ...extra };
  };

  test('97608 p14->p15 before （別紙）, 97620 p34 prevPhysPage pitch, and 97352 p11 0.051em peer snap', () => {
    const p1 = mkP(1, [
      [96.384, 256.32, 142.23, '令和８年１２月２日判決言渡'],
      [96.384, 392.11, 166.47, '令和８年（行ケ）第１００１５号　審決取消請求事件'],
      [244.37, 318.07, 214.83, '判　決'],
      [243.05, 316.63, 260, '主　文', { kind: 'heading' }],
      [182.81, 342.65, 290, '１　棄却する。'],
      [243.05, 316.63, 330, '事実及び理由', { kind: 'heading' }],
      [145.7, 293.35, 456.92, '知的財産高等裁判所第４部'],
      [207.41, 281.03, 505.28, '裁判長裁判官'],
      [343.03, 503.02, 553.67, '長谷川浩二'],
      [244.37, 280.95, 626.27, '裁判官'],
      [343.03, 503.02, 674.75, '伊藤清隆'],
      [318.79, 330.54, 779.9, '1', { kind: 'footer' }],
    ]);
    const p2 = mkP(2, [
      [244.37, 280.95, 190.71, '裁判官'],
      [343.03, 503.02, 239.1, '諸岡慎介'],
      [318.79, 330.54, 779.9, '2', { kind: 'footer' }],
    ]);
    const p3 = mkP(3, [
      [96.384, 145.31, 142.23, '（別紙）'],
      [293.71, 354.98, 166.47, '当事者目録'],
      [195.05, 527.64, 239.1, '原　告　アクスサム'],
      [318.79, 330.54, 779.9, '3', { kind: 'footer' }],
    ]);
    const leading = new Map([[1, new Map([
      [8, { x0: 96.384, x1: 207.41, advances: Array(9).fill(12.36) }],
      [10, { x0: 96.384, x1: 244.37, advances: Array(12).fill(12.36) }],
    ])]]);
    const texts = documentBlocks([p1, p2, p3], new Map(), undefined, leading).map(textOf);
    assert.ok(texts.some((t) => t === W.repeat(12) + '裁判官'), `97608 p15 裁判官 indent: ${JSON.stringify(texts)}`);
    assert.ok(texts.some((t) => t === W.repeat(20) + '諸岡慎介'), `97608 p15 諸岡慎介 indent: ${JSON.stringify(texts)}`);

    const pDrift = mkP(1, [
      [96.384, 256.32, 142.23, '令和８年１１月２５日判決言渡'],
      [96.384, 392.11, 166.47, '令和８年（行ケ）第２０００１号　審決取消請求事件'],
      [268.97, 342.67, 214.83, '判　決'],
      [267.65, 341.23, 260, '主　文', { kind: 'heading' }],
      [182.81, 342.65, 290, '１　棄却する。'],
      [269.09, 342.71, 330, '事実及び理由', { kind: 'heading' }],
      [170.45, 318.07, 380, '知的財産高等裁判所第４部'],
      [232.01, 515.4, 420, '裁判長裁判官　長谷川浩二'],
      [269.09, 515.52, 460, '裁判官　伊藤清隆'],
      [270.05, 516.48, 500, '裁判官　諸岡慎介'],
    ]);
    const leadDrift = new Map([[1, new Map([[8, { x0: 96.384, x1: 232.01, advances: Array(11).fill(12.36) }]])]]);
    const dTexts = documentBlocks([pDrift], new Map(), undefined, leadDrift).map(textOf);
    assert.ok(dTexts.some((t) => t === W.repeat(14) + '裁判官　諸岡慎介'), `97352 p11 peer snap: ${JSON.stringify(dTexts)}`);
  });

  test('97420 p14 trailing space included in item width, 97464 p1 0.1pt whitespace overlap, and 97352 p1 value-only column sync', () => {
    const raw = [
      { text: 'storing, transferring data,', x: 172.85, y: 339.3, width: 385.8, height: 12, dir: 'ltr', hasEOL: true, transform: [12, 0, 0, 12, 172.85, 339.3], fontName: 'f1' },
      { text: 'electronic data excluding devices', x: 172.85, y: 363.9, width: 385.76, height: 12, dir: 'ltr', hasEOL: true, transform: [12, 0, 0, 12, 172.85, 363.9], fontName: 'f1' },
      { text: 'for playing video games.', x: 172.85, y: 388.5, width: 200.0, height: 12, dir: 'ltr', hasEOL: true, transform: [12, 0, 0, 12, 172.85, 388.5], fontName: 'f1' },
    ];
    const glyphs = [
      { text: ',', x0: 546.65, x1: 552.65, y: 339.3, operator: 1, index: 0 },
      { text: ' ', x0: 552.65, x1: 558.65, y: 339.3, operator: 1, index: 1 },
      { text: 's', x0: 546.49, x1: 552.49, y: 363.9, operator: 2, index: 0 },
      { text: ' ', x0: 552.61, x1: 558.61, y: 363.9, operator: 2, index: 1 },
    ];
    const p14 = makePage(1, 595.32, 841.92, raw, raster, [], new Map(), [], () => glyphs);
    assert.equal(p14.lines[0].trailingSourceSpace, true);
    assert.equal(p14.lines[1].trailingSourceSpace, true);
    const joined = documentBlocks([p14], new Map(), defaultRestoration).map(textOf);
    assert.ok(joined.some((t) => t.includes('data, electronic') && t.includes('devices for playing')), `97420 p14 space join: ${JSON.stringify(joined)}`);

    const mkG = (y, xs, str, extra = []) => [
      ...Array.from(str, (ch, idx) => ({ text: ch, x0: xs[idx], x1: xs[idx] + 12, y, operator: Math.round(y * 100), index: idx })),
      ...extra,
    ].sort((a, b) => a.x0 - b.x0);
    const p464 = mkP(1, [
      [99.26, 270.48, 142.47, '令和８年１１月３０日判決言渡'],
      [99.26, 393.07, 167.07, '令和８年（行ケ）第１００２４号　審決取消請求事件'],
      [246.29, 368.59, 216.3, '判　決'],
      [172.73, 503.62, 265.5, '原告　ＮＬ技研株式会社', { sourceGlyphs: mkG(265.5, [172.73, 270.77, 344.47, 365.47, 386.47, 407.47, 428.47, 449.47, 470.47, 491.62], '原告ＮＬ技研株式会社') }],
      [172.73, 356.47, 339.3, '原告　Ａ', { sourceGlyphs: mkG(339.3, [172.73, 270.77, 344.47], '原告Ａ') }],
      [172.85, 503.38, 437.72, '同指定代理人　樫本剛', {
        sourceGlyphs: mkG(437.72, [172.85, 192.53, 212.21, 231.89, 251.57, 271.25, 344.35, 393.34, 491.38], '同指定代理人樫本剛', [
          { text: ' ', x0: 283.15, x1: 295.15, y: 437.72, operator: 43773, index: 0 },
        ]),
      }],
      [246.29, 368.59, 560.75, '主　文', { kind: 'heading' }],
      [135.98, 307.15, 585.35, '１　棄却する。'],
      [246.29, 367.39, 634.55, '事実及び理由', { kind: 'heading' }],
    ]);
    const t464 = documentBlocks([p464], new Map()).map(textOf);
    assert.ok(t464.some((t) => t.includes('ＮＬ技研株式会社') && !t.includes('Ｎ　Ｌ')), `97464 party collapse: ${JSON.stringify(t464)}`);
    assert.ok(t464.some((t) => t.includes('同指定代理人') && !t.includes('同 指 定')), `97464 role collapse: ${JSON.stringify(t464)}`);
  });

  test('2004 fixed-width patterns: party wraps (10540/10497/10499), kanji 二〇 catalog (10540 p7), inQuoteLatinWrap (10497 p2), and 10483 p12/p15->p16/p28', () => {
    const p1 = mkP(1, [
      [72, 516, 72, '平成１５年（ネ）第２０８８号　著作権使用差止請求控訴事件'],
      [72, 288, 84, '口頭弁論終結日　平成１５年１２月１日'],
      [192, 264, 96, '判　決'],
      [156, 516, 108, '被控訴人　株式会社エーシーシープロダクション製作'],
      [72, 120, 120, 'スタジオ'],
      [192, 264, 144, '主　文', { kind: 'heading' }],
      [144, 264, 156, '本件控訴を棄却する。'],
      [192, 264, 180, '事実及び理由', { kind: 'heading' }],
      [108, 504, 204, 'すなわち，引用各商標は，単に図形部分のみから構成されているのではな'],
      [72, 516, 216, 'く，また，図形部分と「Ｒａｌｐｈ　Ｌａｕｒｅｎ」又は「ＰＯＬＯ　ＲＡＬＰＨ'],
      [84, 516, 228, 'ＬＡＵＲＥＮ」の文字とが容易に分離されて認識できるような態様を以て構成さ'],
      [72, 348, 240, 'れているものでもなく，取引がなされると考えられるものである。'],
      [144, 516, 276, 'ＬＵＤＩにおける「相互作用部位」とは，空間中の点であり，酵素に'],
      [72, 516, 288, 'は占有されず，阻害剤の官能基の原子が酵素と好ましい相互作用をする場所である'],
      [72, 516, 300, '（３頁）。ＬＵＤＩにおける相互作用部位は，一定の規則に基づく方法，又は'],
      [72, 516, 312, '別のソフトウエアであるＧＲＩＤの出力を利用する方法により発生する。'],
      [72, 516, 324, '一定の規則に基づくアプローチをとる場合には，幾何学的条件によって配置される。'],
      [72, 516, 336, 'この相互作用部位は，官能基の原子が存在し得る領域を代表する１点である。'],
      [72, 432, 744, '法を開発したものである。（本件公報４欄６行～６欄３１行参照）'],
      [120, 516, 766, '本件特許発明の特許請求の範囲（本件明細書の【請求項１】）は，次のと'],
    ]);
    const p2 = mkP(2, [
      [72, 144, 82, 'おりである。'],
      [108, 516, 94, '「（１）生体高分子中の水素結合性官能基の水素結合の相手となり得るヘテ'],
      [72, 300, 106, 'ロ原子の位置に設定したダミー原子を網羅する第１工程」'],
      [96, 240, 200, '東京高等裁判所第６民事部'],
      [120, 360, 224, '裁判長裁判官　山下和明'],
      [192, 360, 260, '裁判官　設樂隆一'],
      [192, 360, 296, '裁判官　高瀬順久'],
    ]);
    const p3 = mkP(3, [
      [216, 348, 108, 'ロ　号　物　件　目　録'],
      [84, 468, 144, '下記の工程を有する「ＦｌｅｘＸ」と称するモジュールが組み込まれた'],
      [72, 504, 156, '「ＳＹＢＹＬ」と称する分子モデリングシステム・ソフトウェアを記録した媒体'],
      [72, 120, 200, '（別紙）'],
      [72, 220, 212, '（動物キャラ）'],
      [84, 504, 224, '一八　（欠番）'],
    ]);
    const p4 = mkP(4, [
      [84, 504, 72, '一九　キシイングフィッシュ（二の乗物）　原判決添付図(19)のキャラクター'],
      [84, 504, 84, '二〇　スワロー（三の乗物）　　　　　　　原判決添付図(20)のキャラクター'],
      [84, 504, 96, '二一　レッドアロー（四の乗物）　　　　　原判決添付図(21)のキャラクター'],
    ]);
    const leading = new Map([[1, new Map([
      [11, { x0: 72, x1: 84, advances: [12] }],
      [13, { x0: 72, x1: 144, advances: [6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 12] }],
      [20, { x0: 72, x1: 120, advances: [6, 6, 6, 6, 6, 6, 12] }],
    ])]]);
    const blocks = documentBlocks([p1, p2, p3, p4], new Map(), undefined, leading);
    const texts = blocks.map(textOf);
    assert.ok(texts.some((t) => t.includes('プロダクション製作スタジオ')), `10540 p1 party wrap: ${JSON.stringify(texts)}`);
    assert.ok(texts.some((t) => t.includes('「ＰＯＬＯ　ＲＡＬＰＨ　ＬＡＵＲＥＮ」')), `10497 p2 quote Latin wrap: ${JSON.stringify(texts)}`);
    assert.ok(texts.some((t) => t.includes('発生する。一定の規則に基づく') && t.includes('配置される。この相互作用部位は')), `10483 p12 deep indent completedWraps: ${JSON.stringify(texts)}`);
    assert.ok(texts.some((t) => t.includes('次のとおりである。')), `10483 p15->p16 4em printedReturn: ${JSON.stringify(texts)}`);
    assert.ok(blocks.some((b) => b.centered && textOf(b) === 'ロ　号　物　件　目　録'), `10483 p28 centered catalog: ${JSON.stringify(blocks.map((b) => [b.centered, textOf(b)]))}`);
    assert.ok(texts.some((t) => t.startsWith(W + '一九　') && !t.includes('二〇')), `10540 p7 一九 indent & split: ${JSON.stringify(texts)}`);
    assert.ok(texts.some((t) => t.startsWith(W + '二〇　') && !t.includes('二一')), `10540 p7 二〇 indent & split: ${JSON.stringify(texts)}`);
    assert.ok(texts.some((t) => t.startsWith(W + '二一　')), `10540 p7 二一 indent: ${JSON.stringify(texts)}`);
  });
});

describe('10540 p7 independent rows, 97420 English prose without sourceGlyphs, 97464 Tc party, 97668 doc completedWraps, 97641/97673/20179/20178', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const { documentBlocks } = _m3;
  const W = '　';
  const textOf = (b) => b.parts.map((p) => p.text).join('');
  const mkL = (pageNum, idx, x0, x1, y, text, { height = 12, kind = 'body', sourceGlyphs } = {}) => ({
    x0, x1, y, height, kind, bands: [],
    parts: [{ text, underline: false, origin: 'extracted', item: idx, start: 0, end: text.length, page: pageNum, line: idx + 1 }],
    ...(sourceGlyphs ? { sourceGlyphs } : {}),
    _raw: { text, x: x0, y, width: x1 - x0, height, dir: 'ltr', hasEOL: true, transform: [height, 0, 0, height, x0, y], fontName: 'f1' },
  });
  const mkP = (n, specs, extra = {}) => {
    const built = specs.map((sp, i) => mkL(n, i, sp[0], sp[1], sp[2], sp[3], sp[4]));
    return { number: n, width: 595.32, height: 841.92, paths: [], issues: [], raw: built.map((l) => l._raw), lines: built.map(({ _raw, ...l }) => l), ...extra };
  };

  test('10540 p7: column-warning appendix rows stay separate and restore leading indent via origin', () => {
    const p1 = mkP(1, [
      [72, 516, 72, '平成１５年（ネ）第２０８８号　著作権使用差止請求控訴事件'],
      [72, 288, 84, '口頭弁論終結日　平成１５年１２月１日'],
      [192, 264, 96, '判　決'],
      [192, 264, 144, '主　文', { kind: 'heading' }],
      [144, 264, 156, '本件控訴を棄却する。'],
      [192, 264, 180, '事実及び理由', { kind: 'heading' }],
      [72, 200, 204, '第１　控訴の趣旨'],
    ]);
    const p7 = mkP(
      2,
      [
        [84, 504, 72, '一九　キシイングフィッシュ（二の乗物）　原判決添付図(19)のキャラクター'],
        [84, 504, 84, '二〇　スワロー（三の乗物）　　　　　　　原判決添付図(20)のキャラクター'],
        [84, 504, 96, '二一　レッドアロー（四の乗物）　　　　　原判決添付図(21)のキャラクター'],
      ],
      { issues: ['複数段・表の可能性: 読み順未解決'] },
    );
    const leading = new Map([[2, new Map([
      [1, { x0: 72, x1: 84, advances: [12] }],
      [2, { x0: 72, x1: 84, advances: [12] }],
      [3, { x0: 72, x1: 84, advances: [12] }],
    ])]]);
    const texts = documentBlocks([p1, p7], new Map(), undefined, leading).map(textOf);
    assert.ok(texts.some((t) => t.startsWith(W + '一九　') && !t.includes('二〇')), `10540 p7 split 1: ${JSON.stringify(texts)}`);
    assert.ok(texts.some((t) => t.startsWith(W + '二〇　') && !t.includes('二一')), `10540 p7 split 2: ${JSON.stringify(texts)}`);
    assert.ok(texts.some((t) => t.startsWith(W + '二一　')), `10540 p7 split 3: ${JSON.stringify(texts)}`);
  });

  test('97420 p14 English prose without sourceGlyphs & 97464 p1 Tc-inflated party glyph widths', () => {
    const p14 = mkP(1, [
      [123.74, 558.64, 314.7, '第９類　Electronic devices for displaying, editing, recording, encoding,'],
      [172.85, 552.65, 339.3, 'storing, transferring, transmitting or reproducing data,'],
      [172.85, 552.49, 363.9, 'electronic data, video and audio excluding electronic devices'],
      [172.85, 552.06, 388.52, 'for playing video games; display monitors; apparatus for the'],
      [172.85, 368.68, 413.12, 'reproduction of sound or images.'],
    ]);
    const t14 = documentBlocks([p14], new Map()).map(textOf);
    assert.ok(
      t14.some((t) =>
        t.includes('encoding, storing,') &&
        t.includes('data, electronic') &&
        t.includes('devices for playing') &&
        t.includes('the reproduction'),
      ),
      `97420 p14 English prose join without sourceGlyphs: ${JSON.stringify(t14)}`,
    );
    assert.ok(!p14.issues.some((s) => s.includes('英数文字')));

    // 97464 p1 with Tc-inflated glyph widths (21pt on ＮＬ技研株式会, 19.68pt on 同指定代理)
    const mkTcG = (y, xs, widths, str) =>
      Array.from(str, (ch, idx) => ({ text: ch, x0: xs[idx], x1: xs[idx] + widths[idx], y, operator: Math.round(y * 100), index: idx }));
    const p464 = mkP(1, [
      [99.26, 270.48, 142.47, '令和８年１１月３０日判決言渡'],
      [99.26, 393.07, 167.07, '令和８年（行ケ）第１００２４号　審決取消請求事件'],
      [246.29, 368.59, 216.3, '判　決'],
      [172.73, 503.62, 265.5, '原告　ＮＬ技研株式会社', {
        sourceGlyphs: mkTcG(265.5, [172.73, 270.77, 344.47, 365.47, 386.47, 407.47, 428.47, 449.47, 470.47, 491.62], [12, 12, 21, 21, 21, 21, 21, 21, 21, 12], '原告ＮＬ技研株式会社'),
      }],
      [172.73, 356.47, 339.3, '原告　Ａ', { sourceGlyphs: mkTcG(339.3, [172.73, 270.77, 344.47], [12, 12, 12], '原告Ａ') }],
      [172.85, 503.38, 437.72, '同指定代理人　樫本剛', {
        sourceGlyphs: mkTcG(437.72, [172.85, 192.53, 212.21, 231.89, 251.57, 271.25, 344.35, 393.34, 491.38], [19.68, 19.68, 19.68, 19.68, 19.68, 12, 12, 12, 12], '同指定代理人樫本剛'),
      }],
      [246.29, 368.59, 560.75, '主　文', { kind: 'heading' }],
      [135.98, 307.15, 585.35, '１　棄却する。'],
      [246.29, 367.39, 634.55, '事実及び理由', { kind: 'heading' }],
    ]);
    const t464 = documentBlocks([p464], new Map()).map(textOf);
    assert.ok(t464.some((t) => t.includes('ＮＬ技研株式会社') && !t.includes('Ｎ　Ｌ')), `97464 Tc value collapse: ${JSON.stringify(t464)}`);
    assert.ok(t464.some((t) => t.includes('同指定代理人') && !t.includes('同 指 定')), `97464 Tc role collapse: ${JSON.stringify(t464)}`);
  });

  test('97668 doc completedWraps, 97641 p12 peer indent, 97673 inline quote join, 20179 explicit sourceLeading, and 20178 overflow paren', () => {
    // 97668 p3-p5: p3 has first-line indents at 97.34->85.10, p4 has no indents at all, p5 has numbered 97.34->85.10
    const p3 = mkP(1, [
      [85.1, 200, 106.11, '第１　争点'],
      [97.34, 538.54, 131.67, '被告人は、平成２７年に自衛隊に入隊したが、上司の指導や勤務環境等を理由に'],
      [85.1, 300.0, 157.35, '精神状態が悪化した。'],
      [97.34, 538.54, 182.91, 'その後、被告人は、自衛隊と同じような仕事を続けたいと思ったことから渡仏し'],
      [85.1, 300.0, 208.47, '約１週間で帰国した。'],
      [308.93, 314.8, 779.88, '1', { kind: 'footer' }],
    ]);
    const p4 = mkP(2, [
      [85.1, 538.54, 106.11, '精神状態が悪化し、所属部隊への不信感が芽生えたことなどから、平成２９年に自'],
      [85.1, 538.51, 131.67, '衛隊を退職したことを契機に、人間が憎いと思い、他人に殺してもらいたいと考え'],
      [85.1, 538.54, 157.35, 'して人の少ないところで暮らす計画を立てて同年９月に当時の勤務先を退職した。'],
      [85.1, 538.09, 182.91, 'ところが、遺産である不動産の換価が遅れたことにより、年明けから数か月が経過'],
      [85.1, 280.0, 208.47, 'しても遺産の入金がされず、経済的に困窮した。'],
      [308.93, 314.8, 779.88, '2', { kind: 'footer' }],
    ]);
    const p5 = mkP(3, [
      [97.34, 538.54, 362.1, '⑵　丙医師の公判供述によれば、自衛隊の退職等により自尊心が傷つき人間に報'],
      [85.1, 538.54, 387.78, '復しようと考えるようになったことにはパーソナリティ症の特性が影響している'],
      [85.1, 538.54, 413.34, 'ものといえるが、自らの行為の意味や周囲の状況を的確に認識していたといえ、'],
      [85.1, 550.78, 438.9, 'リティ症の影響により弁識能力や行動制御能力が著しく低下していたとはいえない。'],
      [85.1, 550.34, 464.6, '以上によれば、被告人は、本件犯行当時、完全責任能力を有していたと認められる。'],
      [308.93, 314.8, 779.88, '3', { kind: 'footer' }],
    ]);
    const t668 = documentBlocks([p3, p4, p5], new Map()).map(textOf);
    assert.ok(t668.some((t) => t.includes('勤務先を退職した。ところが、遺産')), `97668 p4 join: ${JSON.stringify(t668)}`);
    assert.ok(t668.some((t) => t.includes('低下していたとはいえない。以上によれば')), `97668 p5 join: ${JSON.stringify(t668)}`);

    // 97641 p11->p12 single-line paragraph before court signature
    const q1 = mkP(1, [
      [85.1, 325.13, 106.11, '令和７年（ワ）第５９号　損害賠償請求事件'],
      [85.1, 280.0, 131.67, '令和８年１２月１日判決言渡'],
      [251.93, 371.95, 157.35, '判　決'],
      [251.93, 371.95, 182.91, '主　文', { kind: 'heading' }],
      [97.1, 300.0, 208.47, '１　請求を認容する。'],
      [251.93, 371.95, 259.71, '事実及び理由', { kind: 'heading' }],
      [97.1, 145.1, 643.79, '３　結論'],
      [121.1, 538.63, 669.35, 'よって、その余の点について判断するまでもなく、原告らの請求は、主文の限'],
      [109.1, 505.13, 695.03, '度で理由があるから認容し、主文のとおり判決する。'],
      [306.31, 317.46, 779.88, '1', { kind: 'footer' }],
    ]);
    const q2 = mkP(2, [
      [121.1, 481.1, 106.11, 'なお、仮執行宣言は相当でないから、これを付さないこととする。'],
      [133.1, 277.1, 131.67, '青森地方裁判所第２民事部'],
      [181.1, 457.18, 208.47, '裁判長裁判官　中野哲美'],
      [217.13, 457.18, 310.98, '裁判官　前澤利明'],
      [217.13, 457.18, 413.34, '裁判官　柏田芳樹'],
      [306.05, 317.8, 779.88, '2', { kind: 'footer' }],
    ]);
    const t641 = documentBlocks([q1, q2], new Map()).map(textOf);
    assert.ok(t641.some((t) => t === W.repeat(3) + 'なお、仮執行宣言は相当でないから、これを付さないこととする。'), `97641 p12 indent: ${JSON.stringify(t641)}`);

    // 97673 p3 inline quotes across full-width line break
    const r3 = mkP(1, [
      [97.34, 538.3, 541.4, '⑻　被告人は、令和７年３月１３日、cに対し、「aさんのiカードはどうして振込'],
      [85.1, 538.39, 566.96, 'がたくさんあるのか聞かれた」「あなたも聞かれたら、カードは作ったけど、使っ'],
      [85.1, 538.54, 592.55, 'ていない、落とした、裏に暗証番号を忘れないように書いてあると言ってください」'],
      [85.1, 538.42, 618.23, '「呼ばれたら、私に使わないように連絡して」「aさんのカードは使っていない　銀'],
      [85.1, 452.6, 643.79, '行が気になって質問してきた」との趣旨のメッセージを送信した。'],
    ]);
    const t673 = documentBlocks([r3], new Map()).map(textOf);
    assert.ok(t673.some((t) => t.includes('言ってください」「呼ばれたら、私に')), `97673 inline quote join: ${JSON.stringify(t673)}`);

    // 20179 heading-first deep explicit sourceLeading + 20178 overflow paren tail
    const s1 = mkP(1, [
      [180, 252, 72, '主　文', { kind: 'heading' }],
      [132, 276, 84, '一　本件控訴を棄却する。'],
      [180, 252, 156, '事実及び理由', { kind: 'heading' }],
      [72, 204, 528, '六、七、一六、一七）。'],
      [132, 288, 540, '代　金　　七億三一二一万円'],
      [132, 516, 552, '特　約　　当事者の一方が契約の条項に違背したときは、相手方は契約'],
      [72, 216, 564, 'を解除することができる。'],
      [192, 516, 576, 'この場合、違約損害金として、買主の違約によるときは、売'],
      [72, 312, 588, '買代金額の二割に相当する金額を支払うものとする。'],
      [84, 480, 624, '２　淫行の相手方と淫行をさせる行為をした者との同一性について（所論'],
      [72, 120, 636, '（２））'],
      [84, 516, 648, '児童福祉法三四条一項六号は禁止している。'],
    ]);
    const sLead = new Map([[1, new Map([
      [5, { x0: 72, x1: 132, advances: Array(5).fill(12) }],
      [6, { x0: 72, x1: 132, advances: Array(5).fill(12) }],
      [8, { x0: 72, x1: 192, advances: Array(10).fill(12) }],
    ])]]);
    const t179 = documentBlocks([s1], new Map(), undefined, sLead).map(textOf);
    assert.ok(t179.some((t) => t === W.repeat(5) + '代　金　　七億三一二一万円'), `20179 代金 indent: ${JSON.stringify(t179)}`);
    assert.ok(t179.some((t) => t.startsWith(W.repeat(5) + '特　約')), `20179 特約 indent: ${JSON.stringify(t179)}`);
    assert.ok(t179.some((t) => t.startsWith(W.repeat(10) + 'この場合、')), `20179 この場合 indent: ${JSON.stringify(t179)}`);
    assert.ok(t179.some((t) => t.includes('同一性について（所論（２））')), `20178 overflow paren join: ${JSON.stringify(t179)}`);
  });
});
