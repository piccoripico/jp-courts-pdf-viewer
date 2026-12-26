"""Source/stage boundary controls. Small Git fixture; no product data or font distribution."""

import hashlib
import json
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
PYTHON = sys.executable


def meta(b):
    return {'bytes': len(b), 'sha256': hashlib.sha256(b).hexdigest()}


def run(*args, cwd=None, **kw):
    return subprocess.run(args, cwd=cwd, text=True, capture_output=True, encoding='utf-8', **kw)


def require(result, expected, name, reason=None):
    assert (result.returncode == 0) == expected and (reason is None or reason in result.stderr), (
        name,
        result.returncode,
        result.stdout,
        result.stderr,
    )
    print('PASS', name, flush=True)


def git(root, *args):
    return run('git', '-C', str(root), *args, check=True).stdout.strip()


with tempfile.TemporaryDirectory() as tmp:
    base = Path(tmp)
    source = base / 'source'
    source.mkdir()
    stage = base / 'stage'
    stage.mkdir()
    output = base / 'v0.1.0'
    git(source, 'init', '-q')
    git(source, 'config', 'user.name', 'Fixture')
    git(source, 'config', 'user.email', 'fixture@local.invalid')
    originals = {
        'extension/fonts.css': b'/* source */\n',
        'extension/viewer.html': b'<html>source</html>\n',
        'extension/manifest.json': b'{"manifest_version":3,"version":"0.1.0","background":{"service_worker":"js/background.js","type":"module"}}\n',
        'data/inputs.json': b'{"inputs":[]}\n',
        'data/corrections/laws.json': b'[]\n',
    }
    for n, b in originals.items():
        p = source / n
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_bytes(b)
    git(source, 'add', '.')
    git(source, 'commit', '-qm', 'Fixture')
    head = git(source, 'rev-parse', 'HEAD')
    generated = {
        'fonts.css': b'/* generated */\n',
        'viewer.html': b'<html>generated</html>\n',
        'manifest.json': originals['extension/manifest.json'],
    }
    for n, b in generated.items():
        (stage / n).write_bytes(b)
    assemble = ROOT / 'tests/helpers/assemble_independent.py'
    verify = ROOT / 'tests/verify/verify_source_inventory.py'

    def assembly(name, source=source, stage=stage, target=output, commit=head):
        return run(
            PYTHON,
            str(assemble),
            '--source',
            str(source),
            '--extension',
            str(stage),
            '--dest',
            str(target),
            '--commit',
            commit,
        )

    require(assembly('valid'), True, 'valid separate source/stage assembly')
    assert not any(p.is_dir() for p in output.iterdir()), 'unpacked dirs must not be emitted'
    assert {p.name for p in output.iterdir()} == {
        'cpv-v0.1.0-chromium.zip',
        'cpv-v0.1.0-firefox.zip',
        'manifest.json',
    }
    m = json.loads((output / 'manifest.json').read_text(encoding='utf-8'))
    assert m['source'] == {n: meta(b) for n, b in originals.items()}
    assert m['targets']['chromium']['files'] == {n: meta(b) for n, b in generated.items()}
    assert set(m['targets']['firefox']['files']) == set(generated)
    assert m['targets']['firefox']['files']['manifest.json'] != m['targets']['chromium']['files']['manifest.json']
    assert m['source_commit'] == head

    def check(name, obj, expected, reason=None):
        p = base / 'check.json'
        p.write_text(json.dumps(obj), encoding='utf-8')
        require(
            run(PYTHON, str(verify), '--source', str(source), '--commit', head, '--manifest', str(p)),
            expected,
            name,
            reason,
        )

    check('exact source inventory', m, True)
    for n in ('fonts.css', 'viewer.html'):
        wrong = json.loads(json.dumps(m))
        wrong['source']['extension/' + n] = wrong['targets']['chromium']['files'][n]
        check('generated substituted as source ' + n, wrong, False, 'source inventory mismatch')
    wrong = json.loads(json.dumps(m))
    del wrong['source']['extension/fonts.css']
    check('missing source row', wrong, False, 'source inventory mismatch')
    wrong = json.loads(json.dumps(m))
    wrong['source']['extra'] = meta(b'')
    check('extra source row', wrong, False, 'source inventory mismatch')
    wrong = json.loads(json.dumps(m))
    wrong['source_commit'] = '0' * 40
    check('wrong manifest commit', wrong, False, 'source commit mismatch')
    require(assembly('duplicate'), False, 'existing output rejected', 'output already exists')
    require(
        assembly('wrong', target=base / 'bad', commit='0' * 40),
        False,
        'wrong source HEAD rejected',
        'source commit mismatch',
    )
    require(
        assembly('overlap', stage=source / 'extension', target=base / 'bad'),
        False,
        'source stage overlap rejected',
        'paths overlap',
    )
    (source / 'extension/fonts.css').write_bytes(generated['fonts.css'])
    require(assembly('dirty', target=base / 'bad'), False, 'dirty source rejected', 'source not clean')
    check('dirty source independently rejected', m, False, 'source not clean')
    assert not (base / 'bad').exists()
    assert json.loads((output / 'manifest.json').read_text(encoding='utf-8')) == m

print('PASS source and generated payload identities, positive 2 / negative 10')
