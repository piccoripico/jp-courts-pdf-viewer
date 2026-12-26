"""Prepare a pinned, locally held font archive; no network access or font distribution."""

import argparse
import hashlib
import io
import json
import re
import shutil
import tempfile
from pathlib import Path
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[2]


def sha(b):
    return hashlib.sha256(b).hexdigest()


FORMATS = {'.ttf': (b'\x00\x01\x00\x00', 'truetype'), '.otf': (b'OTTO', 'opentype'), '.woff2': (b'wOF2', 'woff2')}


def require(ok, message):
    if not ok:
        raise ValueError(message)


def plain_name(value):
    return (
        isinstance(value, str)
        and 0 < len(value) <= 100
        and value == value.strip()
        and not re.search(r'["\\<>\x00-\x1f\x7f]', value)
    )


def font_bytes(entry, original):
    source_format = FORMATS.get(Path(entry['member']).suffix.lower())
    output_format = FORMATS.get(Path(entry['file']).suffix.lower())
    require(
        source_format is not None and original[:4] == source_format[0],
        'Invalid original font header: ' + entry['member'],
    )
    if 'woff2' not in entry:
        require(output_format == source_format, 'Font format mismatch: ' + entry['file'])
        return original, output_format[1]
    require(
        source_format == FORMATS['.ttf'] and output_format == FORMATS['.woff2'],
        'Invalid WOFF2 conversion: ' + entry['file'],
    )
    import brotli
    import fontTools
    from fontTools.ttLib import woff2

    require(
        fontTools.__version__ == '4.63.0' and brotli.__version__ == '1.2.0',
        'Use the pinned FontTools/Brotli versions in requirements.txt',
    )
    output = io.BytesIO()
    woff2.compress(io.BytesIO(original), output)
    data = output.getvalue()
    expected = entry['woff2']
    require(
        data[:4] == output_format[0] and len(data) == expected['bytes'] and sha(data) == expected['sha256'],
        'WOFF2 SHA-256/size mismatch: ' + entry['file'],
    )
    return data, output_format[1]


def prepare(archive: Path, manifest_path: Path):
    manifest = json.loads(manifest_path.read_text(encoding='utf-8'))
    require(
        archive.stat().st_size == manifest['bytes'] and sha(archive.read_bytes()) == manifest['sha256'],
        'SHA-256/size mismatch: use the pinned original font ZIP',
    )
    extension = ROOT / 'extension'
    target = extension / 'fonts'
    style = extension / 'fonts.css'
    viewer = extension / 'viewer.html'
    original_html = viewer.read_text(encoding='utf-8')
    file_entries = manifest['files']
    family_entries = manifest['families']
    files = {e['file']: e for e in file_entries}
    families = {e['family']: e for e in family_entries}
    require(
        len(files) == len(file_entries) and len({e['member'] for e in file_entries}) == len(file_entries),
        'Duplicate file or ZIP member',
    )
    require(
        len(families) == len(family_entries)
        and len({f['family'].casefold() for f in family_entries}) == len(family_entries)
        and len({f['id'] for f in family_entries}) == len(family_entries),
        'Duplicate family or ID',
    )
    require(
        all(re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9_.-]*', name) for name in files)
        and len({n.casefold() for n in files}) == len(files)
        and 'sources.json' not in {n.casefold() for n in files},
        'Invalid or conflicting font/notice file name',
    )
    builtins = json.loads((extension / 'font-options.json').read_text(encoding='utf-8'))
    options = set(
        re.findall(
            r'<option value="([a-z0-9-]+)"',
            re.search(r'<select id="font-family"[^>]*>[\s\S]*?</select>', original_html)[0],
        )
    )
    require(set(builtins) == options, 'Built-in font inventory does not match the selection')
    for f in family_entries:
        require(
            plain_name(f['family'])
            and plain_name(f['label'])
            and f['kind'] in ('sans', 'serif')
            and isinstance(f['id'], str)
            and re.fullmatch(r'[a-z0-9][a-z0-9-]{0,63}', f['id'])
            and (f['id'] in builtins or f['id'].startswith('bundled-')),
            'Invalid family declaration',
        )
        prefix = '"' + f['family'] + '",'
        suffix = ',serif' if f['kind'] == 'serif' else ',sans-serif'
        if f['id'] in builtins:
            require(
                builtins[f['id']].startswith(prefix) and builtins[f['id']].endswith(suffix),
                'Bundled font conflicts with existing selection',
            )
        else:
            require(
                not any(stack.casefold().startswith(prefix.casefold()) for stack in builtins.values()),
                'Bundled font duplicates existing selection',
            )
        require(f['license'] in files and 'family' not in files[f['license']], 'Missing license declaration')
        weights = [e['weight'] for e in file_entries if e.get('family') == f['family']]
        require(sorted(weights) in ([400], [400, 700]), 'Each family needs exactly one 400 and optional 700 face')
    require(
        all(
            e['family'] in families if 'family' in e else e['file'] in {f['license'] for f in family_entries}
            for e in file_entries
        ),
        'Unregistered font or license',
    )
    catalog = [{k: f[k] for k in ('id', 'label', 'family', 'kind')} for f in family_entries]
    embedded = json.dumps(catalog, ensure_ascii=True, separators=(',', ':')).replace('<', '\\u003c')
    html, count = re.subn(
        r'(<script type="application/json" id="bundled-fonts">).*?(</script>)',
        lambda m: m[1] + embedded + m[2],
        original_html,
        flags=re.DOTALL,
    )
    require(count == 1, 'Missing or duplicate package font catalog')
    css = ['/* Local pinned fonts. Original license notices are retained. */']
    with tempfile.TemporaryDirectory(prefix='cpv-fonts-', dir=extension) as tmp:
        temp = Path(tmp)
        stage = temp / 'fonts'
        stage.mkdir()
        with ZipFile(archive) as z:
            entries = [x.filename for x in z.infolist() if not x.is_dir()]
            require(
                len(entries) == len(set(entries)) and set(entries) == {e['member'] for e in file_entries},
                'Unexpected archive members',
            )
            for e in file_entries:
                b = z.read(e['member'])
                require(len(b) == e['bytes'] and sha(b) == e['sha256'], 'SHA-256/size mismatch: ' + e['file'])
                if 'family' in e:
                    b, fmt = font_bytes(e, b)
                    css.append(
                        f'@font-face{{font-family:"{e["family"]}";src:url("fonts/{e["file"]}") format("{fmt}");font-weight:{e["weight"]};font-style:normal;font-display:swap;}}'
                    )
                else:
                    require('woff2' not in e and bool(b.decode('utf-8-sig').strip()), 'Invalid license notice')
                (stage / e['file']).write_bytes(b)
        (stage / 'sources.json').write_text(
            json.dumps(manifest, ensure_ascii=False, indent=2) + '\n', encoding='utf-8', newline='\n'
        )
        staged_css = temp / 'fonts.css'
        staged_css.write_text('\n'.join(css) + '\n', encoding='utf-8', newline='\n')
        staged_html = temp / 'viewer.html'
        staged_html.write_text(html, encoding='utf-8', newline='\n')
        replacements = [(target, stage), (style, staged_css), (viewer, staged_html)]
        saved = []
        installed = []
        try:
            for i, (dest, src) in enumerate(replacements):
                if dest.exists():
                    backup = temp / f'old-{i}'
                    dest.rename(backup)
                    saved.append((dest, backup))
                src.rename(dest)
                installed.append(dest)
        except BaseException:
            for dest in reversed(installed):
                if dest.is_dir():
                    shutil.rmtree(dest)
                else:
                    dest.unlink()
            for dest, backup in reversed(saved):
                backup.rename(dest)
            raise
    print(
        f'PASS: {len(family_entries)} families, {sum("family" in e for e in file_entries)} fonts, {sum("family" not in e for e in file_entries)} license notices installed locally'
    )


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('archive', type=Path)
    parser.add_argument('--manifest', type=Path, default=ROOT / 'data/font-assets.json')
    args = parser.parse_args()
    prepare(args.archive, args.manifest)
