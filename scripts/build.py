"""Stage B: Native cross-platform extension build and deterministic packaging (Chromium + Firefox)."""

from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from scripts.assets.firefox_manifest import to_firefox_manifest_bytes
from scripts.assets.release_archive import digest, inventory, write_archive
from scripts.raw_inputs import product_version, resolve_raw_input

ENV = dict(os.environ, LC_ALL='C.UTF-8', TZ='UTC', PYTHONHASHSEED='0', PYTHONUTF8='1')
ASSET_PREFIXES = ('pdfjs-', 'BIZ_')


def check(ok: bool, message: object) -> None:
    if not ok:
        raise ValueError(str(message))


def npm_command() -> str:
    return shutil.which('npm.cmd') or shutil.which('npm') or 'npm'


def run(args, cwd: Path = ROOT, **kw):
    print('+', *map(str, args), flush=True)
    return subprocess.run(list(map(str, args)), cwd=cwd, env=ENV, check=True, **kw)


def output(*args, cwd: Path = ROOT) -> str:
    return subprocess.check_output(list(map(str, args)), cwd=cwd, env=ENV, text=True).strip()


def git(*args) -> str:
    return output('git', '-c', 'safe.directory=' + str(ROOT), *args)


def release_directory(root: Path | str) -> tuple[Path, str]:
    root_path = Path(root)
    version = product_version(root_path)
    target = root_path / 'dist' / f'v{version}'
    if target.exists() or target.is_symlink():
        raise ValueError(f'Build output already exists: {target}')
    return target, version


def vendor(src: Path, stage: Path) -> None:
    dest = stage / 'extension/vendor'
    dest.mkdir(parents=True, exist_ok=True)
    with ZipFile(src) as z:
        mapping = {
            'build/pdf.mjs': 'pdf.mjs',
            'build/pdf.worker.mjs': 'pdf.worker.mjs',
            'LICENSE': 'LICENSE.pdfjs',
        }
        for directory in ('cmaps', 'standard_fonts', 'wasm', 'iccs'):
            names = [n for n in z.namelist() if n.startswith('web/' + directory + '/') and not n.endswith('/')]
            check(bool(names), f'Missing vendor directory: {directory}')
            mapping.update({n: n[4:] for n in names})
        for source, name in mapping.items():
            p = dest / name
            check('..' not in Path(name).parts and not Path(name).is_absolute(), f'Unsafe vendor path: {name}')
            p.parent.mkdir(parents=True, exist_ok=True)
            p.write_bytes(z.read(source))
    run([sys.executable, 'scripts/assets/verify_assets.py'], stage)


def stage_tracked_sources(stage: Path) -> str:
    check((ROOT / '.git').exists(), 'Build requires a Git repository with a clean tracked source tree')
    check(not git('status', '--porcelain'), 'Build requires a clean tracked source tree')
    commit = git('rev-parse', 'HEAD')
    for name in git('ls-files').splitlines():
        p = stage / name
        p.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(ROOT / name, p)
    return commit


def main() -> None:
    target, version = release_directory(ROOT)
    pins = json.loads((ROOT / 'data/inputs.json').read_text(encoding='utf-8'))['inputs']
    asset_pins = [p for p in pins if p['name'].startswith(ASSET_PREFIXES)]
    check(len(asset_pins) == 2, 'Expected PDF.js and BIZ UD font pins in data/inputs.json')
    paths = {p['name']: resolve_raw_input(ROOT, p['name'], version) for p in asset_pins}
    for p in asset_pins:
        f = paths[p['name']]
        check(f.stat().st_size == p['bytes'] and digest(f) == p['sha256'], f'Input mismatch: {f}')
        print(f'Using raw input: {f.relative_to(ROOT).as_posix()}', flush=True)

    data_dir = ROOT / 'extension/data'
    check(data_dir.is_dir(), 'Missing extension/data/. Run `npm run build:data` first.')

    work = Path(tempfile.mkdtemp(prefix='.cpv-build-', dir=ROOT))
    stage = work / 'source'
    stage.mkdir()
    print('Build work:', work, flush=True)
    try:
        commit = stage_tracked_sources(stage)
        source_hashes = inventory(stage)
        if (ROOT / 'node_modules').is_dir():
            shutil.copytree(ROOT / 'node_modules', stage / 'node_modules', symlinks=True)

        shutil.copytree(data_dir, stage / 'extension/data')
        shutil.copytree(stage / 'data/notices', stage / 'extension/data', dirs_exist_ok=True)

        pdfjs_zip = next(p for name, p in paths.items() if name.startswith('pdfjs-'))
        font_zip = next(p for name, p in paths.items() if name.startswith('BIZ_'))
        vendor(pdfjs_zip, stage)

        npm = npm_command()
        run([npm, 'test'], stage)
        run(['node', 'tests/verify/verify_index.mjs'], stage)
        run(['node', 'tests/verify/verify_support_projection.mjs'], stage)
        run([sys.executable, 'scripts/assets/prepare_fonts.py', font_zip], stage)

        chromium_dir = stage / 'extension'
        firefox_dir = work / 'firefox-stage'
        shutil.copytree(chromium_dir, firefox_dir)
        (firefox_dir / 'manifest.json').write_bytes(
            to_firefox_manifest_bytes((chromium_dir / 'manifest.json').read_bytes())
        )

        dest = work / 'distribution' / f'v{version}'
        dest.mkdir(parents=True)

        chromium_zip = dest / f'cpv-v{version}-chromium.zip'
        firefox_zip = dest / f'cpv-v{version}-firefox.zip'
        write_archive(chromium_dir, chromium_zip)
        write_archive(firefox_dir, firefox_zip)

        manifest = {
            'version': version,
            'source_commit': commit,
            'source': source_hashes,
            'inputs': pins,
            'corrections': json.loads((stage / 'data/corrections/laws.json').read_text(encoding='utf-8')),
            'targets': {
                'chromium': {
                    'files': inventory(chromium_dir),
                    'zip': {
                        'name': chromium_zip.name,
                        'bytes': chromium_zip.stat().st_size,
                        'sha256': digest(chromium_zip),
                    },
                },
                'firefox': {
                    'files': inventory(firefox_dir),
                    'zip': {
                        'name': firefox_zip.name,
                        'bytes': firefox_zip.stat().st_size,
                        'sha256': digest(firefox_zip),
                    },
                },
            },
        }
        (dest / 'manifest.json').write_text(
            json.dumps(manifest, ensure_ascii=False, sort_keys=True, indent=2) + '\n',
            encoding='utf-8',
            newline='\n',
        )

        run([sys.executable, 'tests/verify/verify_local_extension.py', dest], stage)
        check(git('rev-parse', 'HEAD') == commit and not git('status', '--porcelain'), 'Source changed during build')
        for p in asset_pins:
            f = paths[p['name']]
            check(
                f.stat().st_size == p['bytes'] and digest(f) == p['sha256'], f'Input changed during build: {p["name"]}'
            )

        target.parent.mkdir(exist_ok=True)
        check(release_directory(ROOT) == (target, version), 'Build identity changed during build')
        dest.rename(target)
        print('PASS build:', target, flush=True)
    except BaseException:
        print('Build failed; unchanged dist; retained evidence:', work, file=sys.stderr, flush=True)
        raise
    else:
        shutil.rmtree(work)


if __name__ == '__main__':
    main()
