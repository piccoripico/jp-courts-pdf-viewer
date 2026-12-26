import { describe } from 'node:test';
import * as _m0 from '../../../extension/js/support/support.js';
import * as _m1 from 'node:test';
import * as _m2 from 'node:assert/strict';
import * as _m3 from '../../../extension/js/export/output.js';
import * as _m4 from 'node:fs';

describe('Lazy export descriptors and isolation', () => {
  const { defaults : exportSettings } = _m0;
  const test = _m1.default;
  const assert = _m2.default;
  const { exportsFor } = _m3;
  function fixture(){
   const reads=[];
   const input={settings:exportSettings,id:'9006',source:'https://example.test/',
     get html(){reads.push('html');return '<p>甲<u>乙</u></p>';},
     get markdown(){reads.push('markdown');return '甲<u>乙</u>\n';},
     get plain(){reads.push('plain');return '甲乙';},
     get json(){reads.push('json');return '{}\n';},
     pdf:new Uint8Array([37,80,68,70])};
   return {reads,input};
  }
  test('document export descriptors and availability do not serialize unused formats',()=>{
   const {reads,input}=fixture(),out=exportsFor(input);
   assert.deepEqual(Object.keys(out),['markdown','html','plain','json','pdf']);
   for(const key of Object.keys(out)){assert.ok(out[key].label);assert.ok(out[key].mime);assert.ok(out[key].ext);}
   assert.deepEqual(reads,[]);
  });
  test('only requested format is generated; repeat access is not cached',()=>{
   const {reads,input}=fixture(),out=exportsFor(input);
   assert.equal(out.markdown.data,'甲<u>乙</u>\n');assert.deepEqual(reads,['markdown']);
   assert.equal(out.markdown.data,'甲<u>乙</u>\n');assert.deepEqual(reads,['markdown','markdown']);
   assert.match(out.html.data,/<main><p>甲<u>乙<\/u><\/p><\/main>/);assert.deepEqual(reads,['markdown','markdown','html']);
   assert.equal(out.json.data,'{}\n');assert.equal(out.plain.data,'甲乙');assert.deepEqual(out.pdf.data,input.pdf);assert.deepEqual(reads,['markdown','markdown','html','json','plain']);
  });
  test('serialization failure affects only the requested operation',()=>{
   const {reads,input}=fixture();Object.defineProperty(input,'json',{get(){throw new Error('serialization failed');}});
   const out=exportsFor(input);assert.equal(out.plain.data,'甲乙');assert.throws(()=>out.json.data,/serialization failed/);assert.equal(out.markdown.data,'甲<u>乙</u>\n');assert.deepEqual(reads,['plain','markdown']);
  });
});

describe('Full-document export presentation and generic fonts', () => {
  const test = _m1.default;
  const assert = _m2.default;
  const { readFileSync } = _m4;
  const output = _m3;
  const { defaults,fonts } = _m0;
  const input={id:'1',source:'x',html:'<p>甲<u>乙</u></p>',markdown:'甲<u>乙</u>',plain:'甲乙',json:'{}',pdf:new Uint8Array()};
  const read=f=>readFileSync(new URL('../../../'+f,import.meta.url),'utf8');
  test('full HTML lazily uses current body presentation without exporting UI or external font resources',()=>{
   let s={...defaults,theme:'dark',fontFamily:'biz-ud-mincho',fontSize:30,lineHeight:2.2,letterSpacing:.12,paragraphSpacing:1.4,readingWidth:'narrow',highContrast:true};let reads=0;
   const out=output.exportsFor({...input,get settings(){reads++;return s;}});assert.equal(out.plain.data,input.plain);assert.equal(reads,0);const h=out.html.data;
   for(const x of ['--body-size:30px','--body-line:2.2','--body-letter:0.12em','--body-paragraph:1.4em','--body-width:34em','data-theme="dark"','data-contrast="high"','font-family:var(--body-font)','--body-font:'+fonts[s.fontFamily],'<main><p>甲<u>乙</u></p></main>'])assert.ok(h.includes(x),x);
   assert.doesNotMatch(h,/@font-face|@import|<script|<button|<header|data:font/);s={...s,theme:'auto',readingWidth:'full',fontFamily:'biz-udp'};const auto=out.html.data;assert.match(auto,/data-theme="auto"/);assert.ok(auto.includes('--body-width:none'));assert.equal(reads,2);
  });
  test('only full-document export descriptors and controls remain, proof module is retained',()=>{assert.equal('tableExports' in output,false);assert.doesNotMatch(read('extension/viewer.html'),/id="table-export-menu"|data-(?:copy|save)="tables-/);assert.doesNotMatch(read('src/viewer.ts'),/tableOutputs|tableExports/);assert.match(read('src/pdf/pdf.ts'),/tableMarksResolved\(table,/);});
  test('browser default font choices are true generic families, no input or new permissions',()=>{assert.equal(fonts.sans,'sans-serif');assert.equal(fonts.serif,'serif');const h=read('extension/viewer.html');assert.match(h,/<option value="sans">ブラウザ既定（ゴシック）<\/option>/);assert.match(h,/<option value="serif">ブラウザ既定（明朝）<\/option>/);assert.doesNotMatch(read('src/viewer.ts'),/queryLocalFonts/);assert.doesNotMatch(h,/id="custom-font/);});
});

describe('Lazy font family resolution in full HTML export', () => {
  const test = _m1.default;
  const assert = _m2.default;
  const { exportsFor } = _m3;
  const { fonts,defaults } = _m0;
  const input={id:'1',source:'x',html:'<p>甲<u>乙</u></p>',plain:'甲乙',markdown:'甲<u>乙</u>',json:'{}',pdf:new Uint8Array()};
  test('R073 B: selected font family is resolved lazily, only in full HTML',()=>{
   let selection='biz-ud';let reads=0;const out=exportsFor({...input,get settings(){reads++;return {...defaults,fontFamily:selection};}});
   assert.equal(out.markdown.data,input.markdown);assert.equal(out.plain.data,input.plain);assert.equal(out.json.data,input.json);assert.equal(reads,0);
   assert.ok(out.html.data.includes('--body-font:'+fonts[selection]+';'));selection='yu-mincho';assert.ok(out.html.data.includes('--body-font:'+fonts[selection]+';'));assert.equal(reads,2);
   assert.doesNotMatch(out.html.data,/@font-face|@import|data:font/);
  });
  test('R073 B: unvalidated selection is not interpolated into CSS',()=>{const out=exportsFor({...input,settings:{...defaults,fontFamily:'bad;}</style><script>bad</script>'}});assert.throws(()=>out.html.data,/font/i);});
});
