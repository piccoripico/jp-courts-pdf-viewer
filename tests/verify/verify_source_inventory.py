"""Independent exact distribution source inventory check against a clean frozen checkout."""

import argparse
import hashlib
import json
import subprocess
from pathlib import Path


def require(ok, detail):
    if not ok:
        raise ValueError(detail)


def verify(root, commit, manifest):
    root = root.resolve()

    def git(*args):
        return subprocess.check_output(['git', '-C', str(root), *args])

    top = Path(git('rev-parse', '--show-toplevel').decode('utf-8').strip()).resolve()
    require(top == root, 'source must be checkout root')
    require(
        git('rev-parse', 'HEAD').decode('utf-8').strip() == commit == manifest['source_commit'],
        'source commit mismatch',
    )
    require(not git('status', '--porcelain'), 'source not clean')
    names = [n.decode('utf-8') for n in git('ls-files', '-z').split(b'\0') if n]
    actual = {}
    for n in names:
        path = root / n
        require(path.is_file() and not path.is_symlink(), 'invalid source file: ' + n)
        with path.open('rb') as fp:
            actual[n] = {'bytes': path.stat().st_size, 'sha256': hashlib.file_digest(fp, 'sha256').hexdigest()}
    mismatches = sorted(
        n for n in actual.keys() | manifest['source'].keys() if actual.get(n) != manifest['source'].get(n)
    )
    require(not mismatches, 'source inventory mismatch: ' + ', '.join(mismatches))
    require(
        not git('status', '--porcelain') and git('rev-parse', 'HEAD').decode('utf-8').strip() == commit,
        'source changed during verification',
    )
    print(f'PASS exact frozen source inventory {len(actual)}/{len(actual)}')


if __name__ == '__main__':
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--source', type=Path, required=True)
    p.add_argument('--commit', required=True)
    p.add_argument('--manifest', type=Path, required=True)
    a = p.parse_args()
    verify(a.source, a.commit, json.loads(a.manifest.read_text(encoding='utf-8')))
