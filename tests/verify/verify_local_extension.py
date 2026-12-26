"""Independently compare Chromium and Firefox distribution ZIPs to manifest and source contracts."""

import hashlib
import json
import sys
from pathlib import Path
from zipfile import ZipFile

root = Path(__file__).resolve().parents[2]
if str(root) not in sys.path:
    sys.path.insert(0, str(root))

from scripts.assets.firefox_manifest import FIREFOX_GECKO_SETTINGS, to_firefox_manifest_bytes

dist = Path(sys.argv[1])
m = json.loads((dist / 'manifest.json').read_text(encoding='utf-8'))


def file_hash(p: Path) -> str:
    with p.open('rb') as f:
        return hashlib.file_digest(f, 'sha256').hexdigest()


source_manifest = (root / 'extension/manifest.json').read_bytes()
version = json.loads(source_manifest.decode('utf-8'))['version']
expected_firefox_manifest = to_firefox_manifest_bytes(source_manifest)

assert m['version'] == version, 'Distribution version differs from source'
assert 'build_id' not in m, 'Retired build_id must not appear in distribution manifest'
assert dist.name == f'v{version}', 'Directory differs from source version'
assert set(m.get('targets', {})) == {'chromium', 'firefox'}, 'Distribution must contain chromium and firefox targets'
assert not any(p.is_dir() for p in dist.iterdir()), 'Unpacked directories must not exist in distribution'

fixed = {
    n.removeprefix('extension/'): h
    for h, n in (line.split('  ', 1) for line in (root / 'data/vendor.sha256').read_text(encoding='utf-8').splitlines())
}
assert len(fixed) == 205

fonts = json.loads((root / 'data/font-assets.json').read_text(encoding='utf-8'))['files']
expected_fonts = {'fonts/' + e['file'] for e in fonts} | {'fonts/sources.json'}

expected_data = {f'data/{n:02}.json.gz' for n in range(100)} | {
    'data/index-summary.json',
    'data/NOTICE.txt',
    'data/names/cases.json',
    'data/names/laws.json.gz',
    'data/names/NOTICE.txt',
    'data/commentaries/cases.json.gz',
    'data/commentaries/NOTICE.txt',
}
notice_hashes = {
    name: file_hash(root / 'data/notices' / name)
    for name in ('NOTICE.txt', 'names/NOTICE.txt', 'commentaries/NOTICE.txt')
}

scanned: dict[str, dict[str, dict[str, int | str]]] = {}
summary: dict[str, object] = {'vendor': len(fixed), 'font_assets': len(expected_fonts)}

for target_name in ('chromium', 'firefox'):
    t = m['targets'][target_name]
    assert 'dir' not in t, f'{target_name.capitalize()} target must not declare unpacked dir'

    expected_zip_name = f'cpv-v{version}-{target_name}.zip'
    assert t['zip']['name'] == expected_zip_name, f'{target_name.capitalize()} ZIP name differs from source version'
    zip_path = dist / t['zip']['name']
    assert file_hash(zip_path) == t['zip']['sha256'] and zip_path.stat().st_size == t['zip']['bytes']

    files: dict[str, dict[str, int | str]] = {}
    with ZipFile(zip_path) as z:
        assert z.testzip() is None
        names = z.namelist()
        assert names == sorted(names) and 'manifest.json' in names
        for info in z.infolist():
            assert (
                info.date_time == (1980, 1, 1, 0, 0, 0)
                and info.create_system == 3
                and info.external_attr == 0o100644 << 16
            )
            payload = z.read(info)
            assert len(payload) == info.file_size
            files[info.filename] = {'bytes': len(payload), 'sha256': hashlib.sha256(payload).hexdigest()}
        manifest_bytes = z.read('manifest.json')

    assert files == t['files'], f'{target_name.capitalize()} inventory mismatch'
    scanned[target_name] = files

    if target_name == 'chromium':
        assert manifest_bytes == source_manifest, 'Chromium manifest differs from source'
    else:
        assert manifest_bytes == expected_firefox_manifest, 'Firefox manifest differs from expected transform'
        ff = json.loads(manifest_bytes.decode('utf-8'))
        assert 'minimum_chrome_version' not in ff
        assert ff['background'] == {'scripts': ['js/background.js'], 'type': 'module'}
        assert ff['browser_specific_settings'] == {'gecko': FIREFOX_GECKO_SETTINGS}

    assert all(files[n]['sha256'] == h for n, h in fixed.items())
    assert {n for n in files if n.startswith('fonts/')} == expected_fonts
    for e in fonts:
        assert files['fonts/' + e['file']]['sha256'] == (e['woff2']['sha256'] if 'woff2' in e else e['sha256'])
    assert {n for n in files if n.startswith('data/')} == expected_data
    for name, h in notice_hashes.items():
        assert files['data/' + name]['sha256'] == h
    assert not any(
        n.startswith(('src/', 'scripts/', 'tests/', 'docs/', 'local/', 'data/corrections/', '.git/')) for n in files
    )

    summary[f'{target_name}_files'] = len(files)
    summary[f'{target_name}_zip_bytes'] = zip_path.stat().st_size
    summary[f'{target_name}_zip_sha256'] = file_hash(zip_path)

non_manifest_chromium = {k: v for k, v in scanned['chromium'].items() if k != 'manifest.json'}
non_manifest_firefox = {k: v for k, v in scanned['firefox'].items() if k != 'manifest.json'}
assert non_manifest_chromium == non_manifest_firefox, 'Non-manifest files differ between Chromium and Firefox targets'

print(json.dumps(summary, indent=2))
