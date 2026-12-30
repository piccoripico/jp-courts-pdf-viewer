import { describe } from 'node:test';
import * as _m0 from 'node:test';
import * as _m1 from 'node:assert/strict';
import * as _m2 from 'node:fs';
import * as _m3 from 'node:child_process';
import * as _m4 from 'node:url';
import * as _m5 from 'node:os';
import * as _m6 from 'node:path';

describe('Version authority and non-overwriting release directory', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const { existsSync, readFileSync } = _m2;
  const { execFileSync } = _m3;
  const { fileURLToPath } = _m4;
  const root = fileURLToPath(new URL('../../..', import.meta.url));
  const read = n => readFileSync(new URL('../../../' + n, import.meta.url), 'utf8');

  test('extension/manifest.json is the sole version authority and BUILD_ID is retired', () => {
    assert.equal(JSON.parse(read('extension/manifest.json')).version, '0.1.1');
    assert.equal(existsSync(new URL('../../../BUILD_ID', import.meta.url)), false, 'BUILD_ID must be removed');
    const pkg = JSON.parse(read('package.json'));
    assert.ok(!Object.hasOwn(pkg, 'version') && !Object.hasOwn(pkg, 'build_id'));
    assert.equal(pkg.scripts.build, 'python scripts/build.py');
    assert.equal(pkg.scripts['build:data'], 'python scripts/build_data.py');
    assert.ok(!Object.hasOwn(JSON.parse(read('extension/manifest.json')), 'build_id'));
  });

  test('release_directory selects non-overwriting dist/v<version> and rejects invalid versions', () => {
    execFileSync('python', ['-c', String.raw`
import json, sys, tempfile
from pathlib import Path
sys.path.insert(0, 'scripts')
import build
assert hasattr(build, 'release_directory'), 'scripts/build.py must expose release_directory(root)'
with tempfile.TemporaryDirectory() as tmp:
    root = Path(tmp)
    (root / 'extension').mkdir()
    manifest = root / 'extension/manifest.json'
    def expect_refusal(version_obj, reason):
        manifest.write_text(json.dumps(version_obj), encoding='utf-8')
        try:
            build.release_directory(root)
        except ValueError as e:
            assert reason in str(e), str(e)
        else:
            raise AssertionError('Invalid or occupied release target accepted: ' + repr(version_obj))
    for bad in ({}, {'version': ''}, {'version': '0.0.0'}, {'version': 'v0.1.0'}, {'version': '../0.1.0'}, {'version': '0.1'}):
        expect_refusal(bad, 'Invalid product version')
    first = root / 'dist/v0.1.0'
    first.mkdir(parents=True)
    (first / 'keep').write_bytes(b'unchanged')
    expect_refusal({'version': '0.1.0'}, 'Build output already exists')
    assert (first / 'keep').read_bytes() == b'unchanged'
    second = root / 'dist/v0.2.0'
    second.write_bytes(b'not a directory')
    expect_refusal({'version': '0.2.0'}, 'Build output already exists')
    assert second.read_bytes() == b'not a directory'
    manifest.write_text(json.dumps({'version': '0.3.0'}), encoding='utf-8')
    assert build.release_directory(root) == (root / 'dist/v0.3.0', '0.3.0')
`], {cwd: root, stdio: 'pipe'});
  });

  test('firefox_manifest derives Firefox MV3 manifest from extension/manifest.json', () => {
    execFileSync('python', ['-c', String.raw`
import json, sys
from pathlib import Path
sys.path.insert(0, 'scripts/assets')
from firefox_manifest import to_firefox_manifest_bytes
src = Path('extension/manifest.json').read_bytes()
ff = json.loads(to_firefox_manifest_bytes(src).decode('utf-8'))
assert ff['manifest_version'] == 3
assert ff['version'] == json.loads(src.decode('utf-8'))['version']
assert 'minimum_chrome_version' not in ff
assert ff['background'] == {'scripts': ['js/background.js'], 'type': 'module'}
assert ff['browser_specific_settings'] == {
    'gecko': {
        'id': 'jp-courts-pdf-viewer@piccoripico.github.io',
        'strict_min_version': '142.0',
        'data_collection_permissions': {'required': ['none']},
    }
}
`], {cwd: root, stdio: 'pipe'});
  });

  test('src and compiled extension/js contain no innerHTML assignments or non-literal dynamic import()', () => {
    const { readdirSync, statSync } = _m2;
    const walk = (dir, ext) => {
      const out = [];
      for (const name of readdirSync(dir)) {
        const full = _m6.join(dir, name);
        if (statSync(full).isDirectory()) out.push(...walk(full, ext));
        else if (name.endsWith(ext)) out.push(full);
      }
      return out;
    };
    const innerHtmlRe = /\.innerHTML\s*\+?=/;
    const dynamicImportRe = /\bimport\s*\(\s*(?!'[^']*'\s*\)|"[^"]*"\s*\))/;
    const targets = [...walk(_m6.join(root, 'src'), '.ts'), ...walk(_m6.join(root, 'extension/js'), '.js')];
    assert.ok(targets.length > 0);
    for (const file of targets) {
      const code = readFileSync(file, 'utf8');
      assert.doesNotMatch(code, innerHtmlRe, file);
      assert.doesNotMatch(code, dynamicImportRe, file);
    }
  });
});

describe('Pinned font archive contract and staged ZIP closure', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const { mkdtempSync,mkdirSync,writeFileSync,readFileSync,copyFileSync,rmSync,existsSync } = _m2;
  const { tmpdir } = _m5;
  const { join } = _m6;
  const { spawnSync,execFileSync } = _m3;
  const root=new URL('../../../',import.meta.url);
  test('fixed local font archive contract, no network, rejection preserves old files',()=>{
   const dir=mkdtempSync(join(tmpdir(),'cpv-fonts-'));
   try {
    const source=new URL('scripts/assets/prepare_fonts.py',root);assert.ok(existsSync(source));
    const manifest=JSON.parse(readFileSync(new URL('data/font-assets.json',root),'utf8'));
    assert.equal(manifest.files.length,12);assert.equal(manifest.files.filter(x=>x.member.endsWith('.ttf')).length,8);
    assert.equal(manifest.files.filter(x=>x.file.endsWith('.woff2')).length,8);
    for(const e of manifest.files.filter(x=>x.family)){assert.ok(e.woff2.bytes<e.bytes);assert.match(e.woff2.sha256,/^[a-f0-9]{64}$/);}
    assert.equal(manifest.files.filter(x=>x.woff2).length,8);
    assert.equal(manifest.files.filter(x=>x.file.endsWith('OFL.txt')).length,4);
    assert.match(manifest.sha256,/^[a-f0-9]{64}$/);assert.equal(manifest.bytes,28703896);
    mkdirSync(join(dir,'scripts/assets'),{recursive:true});mkdirSync(join(dir,'data'),{recursive:true});mkdirSync(join(dir,'extension/fonts'),{recursive:true});
    copyFileSync(source,join(dir,'scripts/assets/prepare_fonts.py'));copyFileSync(new URL('data/font-assets.json',root),join(dir,'data/font-assets.json'));
    writeFileSync(join(dir,'extension/fonts/old.txt'),'old');writeFileSync(join(dir,'extension/fonts.css'),'old css');writeFileSync(join(dir,'bad.zip'),'bad');
    const bad=spawnSync('python',['scripts/assets/prepare_fonts.py','bad.zip'],{cwd:dir,encoding:'utf8'});assert.notEqual(bad.status,0);assert.match(bad.stderr+bad.stdout,/SHA-256/);
    assert.equal(readFileSync(join(dir,'extension/fonts/old.txt'),'utf8'),'old');assert.equal(readFileSync(join(dir,'extension/fonts.css'),'utf8'),'old css');
   }finally{rmSync(dir,{recursive:true,force:true});}
  });
  test('local product ZIP has only staged extension files at ZIP root, not raw font input or notes',()=>{
   const dir=mkdtempSync(join(tmpdir(),'cpv-font-package-'));
   try{
    const project=join(dir,'project');mkdirSync(join(project,'extension/fonts'),{recursive:true});mkdirSync(join(project,'scripts/assets'),{recursive:true});mkdirSync(join(project,'local/v0.1.0'),{recursive:true});
    copyFileSync(new URL('scripts/assets/release_archive.py',root),join(project,'scripts/assets/release_archive.py'));
    writeFileSync(join(project,'extension/fonts/face.woff2'),'synthetic');writeFileSync(join(project,'extension/fonts/OFL.txt'),'license');writeFileSync(join(project,'local/v0.1.0/font.ttf'),'raw');
    const out=join(dir,'release.zip');execFileSync('python',['-c','from pathlib import Path;from scripts.assets.release_archive import write_archive;import sys;write_archive(Path("extension"),Path(sys.argv[1]))',out],{cwd:project});
    const entries=execFileSync('python',['-c','import zipfile,sys;print("\\n".join(zipfile.ZipFile(sys.argv[1]).namelist()))',out],{encoding:'utf8'});
    assert.deepEqual(entries.trim().split(/\r?\n/),['fonts/OFL.txt','fonts/face.woff2']);
   }finally{rmSync(dir,{recursive:true,force:true});}
  });
});

describe('Private notes gitignore and product ZIP exclusions', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const { mkdtempSync,mkdirSync,writeFileSync,copyFileSync,rmSync } = _m2;
  const { tmpdir } = _m5;
  const { join } = _m6;
  const { execFileSync,spawnSync } = _m3;
  test('only private notes are ignored and excluded; normal docs remain managed; product ZIP excludes development files',()=>{
   const temp=mkdtempSync(join(tmpdir(),'cpv-docs-'));const root=join(temp,'court-pdf-viewer');
   try{
    mkdirSync(join(root,'docs/notes'),{recursive:true});mkdirSync(join(root,'scripts/assets'),{recursive:true});
    copyFileSync(new URL('../../../.gitignore',import.meta.url),join(root,'.gitignore'));
    copyFileSync(new URL('../../../scripts/assets/release_archive.py',import.meta.url),join(root,'scripts/assets/release_archive.py'));
    mkdirSync(join(root,'extension'));writeFileSync(join(root,'extension/manifest.json'),'{}');
    writeFileSync(join(root,'docs/README.md'),'public documentation');writeFileSync(join(root,'docs/notes/review.md'),'private synthetic content');
    execFileSync('git',['init','-q',root]);
    assert.equal(spawnSync('git',['-C',root,'check-ignore','--no-index','docs/notes/review.md']).status,0);
    assert.equal(spawnSync('git',['-C',root,'check-ignore','--no-index','docs/README.md']).status,1);
    const zip=join(temp,'release.zip');execFileSync('python',['-c','from pathlib import Path;from scripts.assets.release_archive import write_archive;import sys;write_archive(Path("extension"),Path(sys.argv[1]))',zip],{cwd:root});
    const entries=execFileSync('python',['-c','import zipfile,sys;print("\\n".join(zipfile.ZipFile(sys.argv[1]).namelist()))',zip],{encoding:'utf8'});
    assert.equal(entries.trim(),'manifest.json');assert.doesNotMatch(entries,/docs\/|scripts\/|local\//);
   }finally{rmSync(temp,{recursive:true,force:true});}
  });
});

describe('Deterministic release archive ordering and metadata', () => {
  const { test } = _m0;
  const { execFileSync } = _m3;
  const { fileURLToPath } = _m4;
  const root = fileURLToPath(new URL('../../..', import.meta.url));
  function check(body) {
    const script = `
import sys, tempfile, pathlib, zipfile
sys.path.insert(0, 'scripts/assets')
from release_archive import inventory, write_archive
names = ['fonts/z/a.woff2', 'fonts/a.woff2', 'fonts.css', 'fonts-extra.txt', 'a/b/c', 'a/b.txt', 'a.txt', 'z']
expected = sorted(names)
with tempfile.TemporaryDirectory() as temp:
    base = pathlib.Path(temp)
    for index, order in enumerate((names, reversed(names))):
        root = base / str(index)
        for name in order:
            path = root / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(name.encode())
        ${body}
`;
    execFileSync('python', ['-c', script], { cwd: root, stdio: 'pipe' });
  }
  test('release inventory follows complete relative POSIX string order', () => {
    check(`assert list(inventory(root)) == expected, (list(inventory(root)), expected)`);
  });
  test('release ZIP preserves exact ordered names, payloads, metadata and repeat bytes', () => {
    check(`archive = base / f'{index}.zip'
        write_archive(root, archive)
        with zipfile.ZipFile(archive) as z:
            assert z.namelist() == expected, z.namelist()
            assert z.testzip() is None
            for i in z.infolist():
                assert z.read(i) == i.filename.encode()
                assert i.date_time == (1980,1,1,0,0,0)
                assert i.create_system == 3 and i.external_attr == 0o100644 << 16
        if index:
            assert archive.read_bytes() == (base / '0.zip').read_bytes()`);
  });
});

describe('Public repository hygiene and secret/path exclusion', () => {
  const test = _m0.default;
  const assert = _m1.default;
  const { existsSync, readdirSync, readFileSync, statSync } = _m2;
  const { join, relative } = _m6;
  const { fileURLToPath } = _m4;
  const ROOT = fileURLToPath(new URL('../../..', import.meta.url));
  const read = rel => readFileSync(join(ROOT, rel), 'utf8');

  function walkFiles(dir, ignoreDirs = new Set(['.git', 'node_modules', 'dist', '.venv', 'local'])) {
    const out = [];
    for (const name of readdirSync(dir)) {
      if (ignoreDirs.has(name)) continue;
      const full = join(dir, name);
      const rel = relative(ROOT, full).replace(/\\/g, '/');
      if (rel === 'extension/js' || rel === 'extension/data' || rel === 'extension/vendor' || rel === 'extension/fonts' || rel === 'data/raw' || rel === 'docs/notes' || rel === 'private') continue;
      const st = statSync(full);
      if (st.isDirectory()) out.push(...walkFiles(full, ignoreDirs));
      else out.push(rel);
    }
    return out;
  }

  test('obsolete Linux-only and internal development files are removed', () => {
    const mustNotExist = [
      'BUILD_ID',
      'BUILD.cmd',
      'AGENTS.md',
      'DATA-INVENTORY.md',
      'data/tools.json',
      'requirements-fonts.txt',
      'scripts/normalize-iris.c',
      'scripts/project-expanded.c',
      'scripts/verify-bundle.py',
      'docs/R034-research.md',
      'docs/table-research.md',
      'docs/verification-corpus.md',
      'docs/history/verification-through-R049.md',
      'test/restore-comparison-inputs.py',
    ];
    for (const rel of mustNotExist) {
      assert.equal(existsSync(join(ROOT, rel)), false, `${rel} must not exist`);
    }
  });

  test('PRIVACY.md, requirements.txt, and Windows-native build scripts exist', () => {
    for (const rel of ['PRIVACY.md', 'requirements.txt', 'scripts/data/project_rdf.py', 'scripts/build_data.py', 'scripts/build.py']) {
      assert.equal(existsSync(join(ROOT, rel)), true, `${rel} must exist`);
    }
    const privacy = read('PRIVACY.md');
    assert.match(privacy, /収集・送信しません/);
    const req = read('requirements.txt');
    assert.match(req, /^pyoxigraph/m);
    assert.match(req, /^fonttools==4\.63\.0$/m);
    assert.match(req, /^Brotli==1\.2\.0$/m);
  });

  test('data/inputs.json contains only public upstream URLs and no private paths', () => {
    const inputs = JSON.parse(read('data/inputs.json')).inputs;
    assert.equal(inputs.length, 7);
    for (const item of inputs) {
      assert.equal(Object.hasOwn(item, 'library_path'), false, `library_path forbidden on ${item.name}`);
      assert.match(item.url, /^https:\/\//, `public https URL required on ${item.name}`);
      assert.ok(!item.url.includes('drive.google.com'), `private Drive URL forbidden on ${item.name}`);
      assert.match(item.sha256, /^[a-f0-9]{64}$/);
      assert.ok(Number.isInteger(item.bytes) && item.bytes > 0);
    }
  });

  test('.gitignore excludes archives, font binaries, private dirs, and build artifacts', () => {
    const gi = read('.gitignore');
    for (const rule of ['/docs/notes/', '/private/', '/local/', '/dist/', '/.venv/', '*.zip', '*.woff2', '*.ttf', '*.bundle']) {
      assert.ok(gi.split(/\r?\n/).includes(rule), `.gitignore missing rule: ${rule}`);
    }
  });

  test('no private identifiers, personal paths, or private Drive URLs exist in repository files', () => {
    const forbidden = /\b(?:AG27|AG35|ag35a|CPV_PRIVATE)\b|Personal_migration|drive\.google\.com|PRIVATE_DEVELOPMENT_POLICY|CPV_R089_APPROVED_VERIFICATION_EVIDENCE/;
    for (const rel of walkFiles(ROOT)) {
      if (rel === 'tests/unit/packaging/build-and-hygiene.test.mjs') continue;
      if (/\.(?:png|gz|pdf|woff2|ttf|zip)$/i.test(rel)) continue;
      const text = read(rel);
      assert.doesNotMatch(text, forbidden, `forbidden private reference in ${rel}`);
    }
  });
});
