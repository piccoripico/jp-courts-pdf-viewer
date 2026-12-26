"""Independent actual-distribution identity controls; never modify the distribution."""

import copy
import json
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path
from zipfile import ZipFile

root = Path(__file__).resolve().parents[2]
actual = Path(sys.argv[1]).resolve()
metadata = json.loads((actual / 'manifest.json').read_text(encoding='utf-8'))
ch_zip = metadata['targets']['chromium']['zip']['name']
with ZipFile(actual / ch_zip) as z:
    manifest_bytes = z.read('manifest.json')
version = metadata['version']
other_version = '0.1.1' if version == '0.1.0' else '0.1.0'


def mirror_file(src: Path, dst: Path) -> None:
    try:
        os.link(src, dst)
    except OSError:
        shutil.copyfile(src, dst)


def mirror_dir(src: Path, dst: Path) -> None:
    try:
        dst.symlink_to(src, target_is_directory=True)
    except OSError:
        shutil.copytree(src, dst, copy_function=mirror_file)


with tempfile.TemporaryDirectory() as directory:
    fixture = Path(directory)
    source = fixture / 'source'
    for d in (source / 'tests/verify', source / 'scripts/assets', source / 'extension', source / 'data'):
        d.mkdir(parents=True)
    shutil.copyfile(root / 'tests/verify/verify_local_extension.py', source / 'tests/verify/verify_local_extension.py')
    shutil.copyfile(root / 'scripts/__init__.py', source / 'scripts/__init__.py')
    shutil.copyfile(root / 'scripts/assets/__init__.py', source / 'scripts/assets/__init__.py')
    shutil.copyfile(root / 'scripts/assets/firefox_manifest.py', source / 'scripts/assets/firefox_manifest.py')
    for name in ('data/vendor.sha256', 'data/font-assets.json'):
        mirror_file(root / name, source / name)
    mirror_dir(root / 'data/notices', source / 'data/notices')

    ch_renamed = 'renamed-' + ch_zip
    ch_wrong_ver = f'cpv-v{other_version}-chromium.zip'

    ff_zip = metadata['targets']['firefox']['zip']['name']
    ff_renamed = 'renamed-' + ff_zip
    ff_wrong_ver = f'cpv-v{other_version}-firefox.zip'

    dir_ok = f'v{version}'
    dir_bad = f'v{other_version}'
    for n in (dir_ok, dir_bad):
        dist = fixture / n
        dist.mkdir()
        for name in (ch_zip, ch_renamed, ch_wrong_ver):
            mirror_file(actual / ch_zip, dist / name)
        for name in (ff_zip, ff_renamed, ff_wrong_ver):
            mirror_file(actual / ff_zip, dist / name)

    source_manifest = source / 'extension/manifest.json'

    def run(name, source_bytes, distribution, reason=None, target=dir_ok):
        source_manifest.write_bytes(source_bytes)
        dist = fixture / target
        (dist / 'manifest.json').write_text(json.dumps(distribution), encoding='utf-8')
        p = subprocess.run(
            [sys.executable, source / 'tests/verify/verify_local_extension.py', dist],
            capture_output=True,
            text=True,
            encoding='utf-8',
        )
        ok = p.returncode == 0 if reason is None else p.returncode != 0 and reason in p.stderr
        print(('PASS' if ok else 'FAIL'), name, 'exit', p.returncode, flush=True)
        if not ok:
            print(p.stdout, p.stderr, flush=True)
        return ok

    wrong_source = json.loads(manifest_bytes.decode('utf-8'))
    wrong_source['version'] = other_version
    wrong_version = copy.deepcopy(metadata)
    wrong_version['version'] = other_version
    with_build_id = copy.deepcopy(metadata)
    with_build_id['build_id'] = 'R001'
    wrong_ch_zip = copy.deepcopy(metadata)
    wrong_ch_zip['targets']['chromium']['zip']['name'] = ch_renamed
    wrong_ver_ch_zip = copy.deepcopy(metadata)
    wrong_ver_ch_zip['targets']['chromium']['zip']['name'] = ch_wrong_ver
    wrong_ff_zip = copy.deepcopy(metadata)
    wrong_ff_zip['targets']['firefox']['zip']['name'] = ff_renamed
    wrong_ver_ff_zip = copy.deepcopy(metadata)
    wrong_ver_ff_zip['targets']['firefox']['zip']['name'] = ff_wrong_ver
    changed_source = json.loads(manifest_bytes.decode('utf-8'))
    changed_source['name'] += ' altered'

    def encode(value):
        return json.dumps(value, ensure_ascii=False).encode('utf-8')

    results = [
        run('normal', manifest_bytes, metadata),
        run('different-source-version', encode(wrong_source), metadata, 'Distribution version differs from source'),
        run('distribution-version-mismatch', manifest_bytes, wrong_version, 'Distribution version differs from source'),
        run(
            'retired-build-id-present',
            manifest_bytes,
            with_build_id,
            'Retired build_id must not appear in distribution manifest',
        ),
        run(
            'same-version-wrong-directory',
            manifest_bytes,
            metadata,
            'Directory differs from source version',
            target=dir_bad,
        ),
        run(
            'same-version-source-manifest-mismatch',
            encode(changed_source),
            metadata,
            'Chromium manifest differs from source',
        ),
        run(
            'internally-consistent-wrong-chromium-archive-name',
            manifest_bytes,
            wrong_ch_zip,
            'Chromium ZIP name differs from source version',
        ),
        run(
            'wrong-version-chromium-archive-name',
            manifest_bytes,
            wrong_ver_ch_zip,
            'Chromium ZIP name differs from source version',
        ),
        run(
            'internally-consistent-wrong-firefox-archive-name',
            manifest_bytes,
            wrong_ff_zip,
            'Firefox ZIP name differs from source version',
        ),
        run(
            'wrong-version-firefox-archive-name',
            manifest_bytes,
            wrong_ver_ff_zip,
            'Firefox ZIP name differs from source version',
        ),
    ]
    if not all(results):
        raise SystemExit(1)
    print('PASS 1 positive and 9 negative release version identity controls')
