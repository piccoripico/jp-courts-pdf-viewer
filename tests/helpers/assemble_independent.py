"""Assemble a test-only distribution from committed source and disjoint generated assets.
Never use a prepared working tree as the source authority; not a RAW build.
"""

import argparse
import hashlib
import json
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from scripts.assets.firefox_manifest import to_firefox_manifest_bytes


def require(ok, detail):
    if not ok:
        raise ValueError(detail)


def meta(data):
    return {'bytes': len(data), 'sha256': hashlib.sha256(data).hexdigest()}


def git(root, *args):
    return subprocess.check_output(['git', '-C', str(root), *args])


def committed_source(root, commit):
    top = Path(git(root, 'rev-parse', '--show-toplevel').decode('utf-8').strip()).resolve()
    require(top == root.resolve(), 'source must be checkout root')
    require(git(root, 'rev-parse', 'HEAD').decode('utf-8').strip() == commit, 'source commit mismatch')
    require(not git(root, 'status', '--porcelain'), 'source not clean')
    result = {}
    for row in git(root, 'ls-tree', '-r', '-z', commit).split(b'\0'):
        if not row:
            continue
        descriptor, name = row.split(b'\t', 1)
        mode, kind, oid = descriptor.decode('utf-8').split()
        name = name.decode('utf-8')
        require(mode in ('100644', '100755') and kind == 'blob', 'unsupported source object: ' + name)
        path = root / name
        content = git(root, 'cat-file', 'blob', oid)
        require(not path.is_symlink() and path.read_bytes() == content, 'source bytes differ from commit: ' + name)
        result[name] = meta(content)
    return result


def payload(root):
    require(root.is_dir(), 'missing generated extension')
    items = {}
    for p in sorted(root.rglob('*')):
        require(not p.is_symlink(), 'symlink in generated payload: ' + str(p))
        if p.is_file():
            items[p.relative_to(root).as_posix()] = meta(p.read_bytes())
    require(items, 'empty generated payload')
    return items


def write_zip(src_ext, assets, archive_path):
    with ZipFile(archive_path, 'w', compression=ZIP_DEFLATED, compresslevel=6) as z:
        for n in sorted(assets):
            data = (src_ext / n).read_bytes()
            require(meta(data) == assets[n], 'payload changed during archive: ' + n)
            info = ZipInfo(n, (1980, 1, 1, 0, 0, 0))
            info.create_system = 3
            info.external_attr = 0o100644 << 16
            info.compress_type = ZIP_DEFLATED
            z.writestr(info, data, compress_type=ZIP_DEFLATED, compresslevel=6)


def assemble(source, extension, dest, commit):
    require(not dest.exists() and not dest.is_symlink(), 'output already exists')
    source, extension, dest = (p.resolve() for p in (source, extension, dest))
    paths = (source, extension, dest)
    require(
        all(a != b and not a.is_relative_to(b) for i, a in enumerate(paths) for j, b in enumerate(paths) if i != j),
        'paths overlap',
    )
    require(
        subprocess.run(
            ['git', '-C', str(extension), 'rev-parse', '--is-inside-work-tree'], capture_output=True
        ).returncode
        != 0,
        'generated payload must be outside Git checkout',
    )
    source_hashes = committed_source(source, commit)
    assets = payload(extension)

    def load(name):
        return json.loads((source / name).read_text(encoding='utf-8'))

    version = load('extension/manifest.json')['version']
    require(dest.name == f'v{version}', 'output name differs from version')
    source_manifest_bytes = (source / 'extension/manifest.json').read_bytes()
    require(source_manifest_bytes == (extension / 'manifest.json').read_bytes(), 'product manifest mismatch')
    dest.mkdir(parents=True, exist_ok=False)

    chromium_zip = dest / f'cpv-v{version}-chromium.zip'
    firefox_zip = dest / f'cpv-v{version}-firefox.zip'
    write_zip(extension, assets, chromium_zip)

    with tempfile.TemporaryDirectory() as td:
        firefox_dir = Path(td) / 'firefox'
        shutil.copytree(extension, firefox_dir)
        (firefox_dir / 'manifest.json').write_bytes(to_firefox_manifest_bytes(source_manifest_bytes))
        firefox_assets = payload(firefox_dir)
        write_zip(firefox_dir, firefox_assets, firefox_zip)

    require(committed_source(source, commit) == source_hashes, 'source changed during assembly')
    manifest = {
        'version': version,
        'source_commit': commit,
        'source': source_hashes,
        'inputs': load('data/inputs.json')['inputs'],
        'corrections': load('data/corrections/laws.json'),
        'targets': {
            'chromium': {
                'files': assets,
                'zip': {'name': chromium_zip.name, **meta(chromium_zip.read_bytes())},
            },
            'firefox': {
                'files': firefox_assets,
                'zip': {'name': firefox_zip.name, **meta(firefox_zip.read_bytes())},
            },
        },
    }
    (dest / 'manifest.json').write_text(
        json.dumps(manifest, ensure_ascii=False, sort_keys=True, indent=2) + '\n',
        encoding='utf-8',
        newline='\n',
    )
    print(f'PASS separate committed source {len(source_hashes)} and generated payload {len(assets)}')


if __name__ == '__main__':
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--source', type=Path, required=True)
    p.add_argument('--extension', type=Path, required=True)
    p.add_argument('--dest', type=Path, required=True)
    p.add_argument('--commit', required=True)
    a = p.parse_args()
    assemble(a.source, a.extension, a.dest, a.commit)
