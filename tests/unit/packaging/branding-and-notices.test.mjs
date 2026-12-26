import { describe } from 'node:test';
import * as _m0 from 'node:test';
import * as _m1 from 'node:assert/strict';
import * as _m2 from 'node:fs';

describe('Manifest branding, title, and JSON schema identity', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const { readFileSync } = _m2;
  const read = path => readFileSync(new URL('../../../'+path, import.meta.url),'utf8');
  const manifest = JSON.parse(read('extension/manifest.json'));
  const jaLocale = JSON.parse(read('extension/_locales/ja/messages.json'));
  const enLocale = JSON.parse(read('extension/_locales/en/messages.json'));
  const pkg = JSON.parse(read('package.json'));
  const name = '裁判所PDF Viewer';
  const enName = 'Court PDF Viewer';
  const version = manifest.version;
  const jaDescription = '裁判所ウェブサイト「裁判例検索」に掲載されているPDFの閲覧・読解を支援するビューアです。PDFのテキスト化、画面表示の調整、事件に関する情報の表示などの機能を備えています。';
  const enDescription = 'Viewer for judicial decision PDFs on the Courts in Japan website. Offers text conversion, display controls, and case information.';
  test('manifest name, description and release version', () => {
    assert.equal(manifest.default_locale,'ja');
    assert.equal(manifest.name,'__MSG_extName__');
    assert.equal(manifest.description,'__MSG_extDescription__');
    assert.equal(jaLocale.extName.message,name);
    assert.equal(jaLocale.extDescription.message,jaDescription);
    assert.ok(jaLocale.extDescription.message.length<=132);
    assert.equal(enLocale.extName.message,enName);
    assert.equal(enLocale.extDescription.message,enDescription);
    assert.ok(enLocale.extDescription.message.length<=132);
    assert.equal(typeof version,'string');
    assert.match(version,/^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)$/);
    assert.ok(version.split('.').every(part => Number(part)<=65535));
    assert.notEqual(version,'0.0.0');
  });
  test('private package identity and no duplicate release version', () => {
    assert.equal(pkg.name,'court-pdf-viewer');
    assert.equal(pkg.private,true);
    assert.ok(!Object.hasOwn(pkg,'version'),'Private package must not duplicate the product version');
  });
  test('initial viewer title, heading and no visible release version', () => {
    const markup=read('extension/viewer.html');
    assert.ok(markup.includes(`<title>${name}</title>`));
    assert.ok(markup.includes(`<h1>${name}</h1>`));
    assert.doesNotMatch(markup,/試作\s+v?\d+(?:\.\d+){2}/);
    assert.ok(!markup.includes('Court PDF Reader'));
  });
  test('runtime title and diagnostic use new brand in source and compiled code', () => {
    for(const file of ['src/viewer.ts','extension/js/viewer.js']) {
      const text=read(file);
      assert.ok(text.includes(' | '+name+'`'));
      assert.ok(!text.includes('Court PDF Reader'));
    }
    for(const file of ['src/background.ts','extension/js/background.js']) {
      const text=read(file);
      assert.ok(text.includes(name+': URL rule registration failed'));
      assert.ok(!text.includes('Court PDF Reader'));
    }
  });
  test('new JSON schema records origin semantics', () => {
    for(const file of ['src/viewer.ts','extension/js/viewer.js']) {
      const text=read(file);
      assert.match(text,/schema:\s*'court-pdf-viewer\/3'/);
      assert.match(text,/items:\s*projectedItems/)
    }
  });
});

describe('Logo prism concept and wordmark contract', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const { readFileSync } = _m2;
  const read = p => readFileSync(new URL('../../../'+p,import.meta.url));
  test('approved prism concept: white input and three distinguishable rays',()=>{
   const s=read('extension/icons/logo.svg').toString();
   assert.match(s,/<title>Prism<\/title>/);
   assert.equal([...s.matchAll(/id="ray-[123]"/g)].length,3);
   assert.match(s,/id="input"/);
   const m=JSON.parse(read('extension/manifest.json'));
   for(const size of [16,32,48,128]){
    const png=read('extension/'+m.icons[size]);
    assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
    assert.equal(png.readUInt32BE(16),size);
    assert.equal(png.readUInt32BE(20),size);
   }
  });
  test('approved wordmark and local records exclusion contract',()=>{
   const h=read('extension/viewer.html').toString();
   assert.match(h,/<img src="icons\/logo.svg"[^>]*><h1>裁判所PDF Viewer<\/h1>/);
   assert.match(read('extension/viewer.css').toString(),/\.brand h1\{[^}]*border-bottom:2px solid var\(--accent\)/);
   assert.match(read('.gitignore').toString(),/^\/docs\/notes\/$/m);
   assert.doesNotMatch(read('.gitignore').toString(),/^\/docs\/$/m);
  });
});

describe('Dataset notices for 2026.12 graph, links, and commentaries', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const { readFileSync } = _m2;
  const read = p => readFileSync(new URL('../../../data/notices/' + p, import.meta.url), 'utf8');
  const lines = s => s.split(/\r?\n/);

  test('notices name the 2026.12 case-law, Wikipedia/DBpedia link, and commentary TOC datasets', () => {
    const general = read('NOTICE.txt');
    const names = read('names/NOTICE.txt');
    const commentaries = read('commentaries/NOTICE.txt');
    assert.equal(lines(general)[0], '主判例索引（extension/data/00.json.gz - 99.json.gz）');
    assert.equal(lines(names)[0], 'Wikipedia・DBpedia リンク索引（extension/data/names/）');
    assert.equal(lines(commentaries)[0], '判例解説刊行物目次索引（extension/data/commentaries/）');
    assert.doesNotMatch(general + names + commentaries, /主データ/);
    assert.match(general, /判例の知識グラフ（2026年12月版）/);
    assert.match(general, /Main Case-Law Index/);
    assert.match(general, /CC BY 4\.0/);
    assert.match(names, /Wikipedia \/ DBpedia Link Index/);
    assert.match(names, /CC BY-SA 4\.0/);
    assert.match(names, /日本語 DBpedia/);
    assert.match(names, /日本語 Wikipedia/);
    assert.match(commentaries, /判例解説刊行物目次リスト（v3\.0\.0）/);
    assert.match(commentaries, /Case Commentary Publication TOC Index/);
    assert.match(commentaries, /PDL 1\.0/);
    assert.match(commentaries, /CC BY 4\.0/);
    assert.match(commentaries, /piccoripico/);
    assert.doesNotMatch(commentaries, /有斐閣Online|yuhikaku\.com/);
    for (const text of [general, names, commentaries]) {
      assert.equal(lines(text).filter(s => s === '[加工内容]').length, 1);
      assert.equal(lines(text).filter(s => s === '[Modifications]').length, 1);
    }
  });
});

describe('Query-bearing official detail page matching', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const { readFileSync } = _m2;
  const read=path=>readFileSync(new URL('../../../'+path,import.meta.url),'utf8');
  test('R081 query-bearing official detail pages are matched without changing click routing',()=>{
   const manifest=JSON.parse(read('extension/manifest.json'));
   const matches=manifest.content_scripts.flatMap(script=>script.matches);
   assert.ok(matches.includes('https://www.courts.go.jp/hanrei/*/detail*/index.html'));
   assert.ok(matches.includes('https://www.courts.go.jp/hanrei/*/detail*/index.html?*'));
   const detail=read('src/detail.ts');
   assert.match(detail,/current\.origin\s*!==\s*'https:\/\/www\.courts\.go\.jp'/);
   assert.ok(detail.includes('current.pathname'));
   assert.doesNotMatch(detail,/current\.searchParams/);
  });
});
