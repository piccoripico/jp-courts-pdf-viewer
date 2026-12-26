"""Stage A: Native cross-platform reading-support data index generation."""

from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from scripts.assets.release_archive import digest
from scripts.data.project_rdf import project_rdf
from scripts.raw_inputs import resolve_raw_input

ENV = dict(os.environ, LC_ALL='C.UTF-8', TZ='UTC', PYTHONHASHSEED='0', PYTHONUTF8='1')
DATA_INPUT_NAMES = (
    'hanrei_public.ttl.gz',
    'ontology.ttl',
    'caseinfo.ttl.gz',
    'dbpedia.ttl.gz',
    'hanrei-publications-toc-list.json.gz',
)


def check(ok: bool, message: object) -> None:
    if not ok:
        raise ValueError(str(message))


def run(args, cwd: Path = ROOT, **kw):
    print('+', *map(str, args), flush=True)
    return subprocess.run(list(map(str, args)), cwd=cwd, env=ENV, check=True, **kw)


def main() -> None:
    pins_all = json.loads((ROOT / 'data/inputs.json').read_text(encoding='utf-8'))['inputs']
    pins = {p['name']: p for p in pins_all}
    paths: dict[str, Path] = {}
    for name in DATA_INPUT_NAMES:
        check(name in pins, f'Missing pin in data/inputs.json: {name}')
        p = pins[name]
        f = resolve_raw_input(ROOT, name)
        check(f.stat().st_size == p['bytes'] and digest(f) == p['sha256'], f'Input mismatch: {f}')
        print(f'Using raw input: {f.relative_to(ROOT).as_posix()}', flush=True)
        paths[name] = f
    print('PASS five pinned data originals', flush=True)

    work = Path(tempfile.mkdtemp(prefix='.cpv-build-data-', dir=ROOT))
    stage = work / 'stage'
    stage.mkdir()
    print('Data build work:', work, flush=True)
    try:
        for rel in (
            'scripts',
            'tests',
            'src',
            'tsconfig.json',
            'package.json',
            'data/corrections',
            'data/notices',
            'extension/manifest.json',
            'extension/viewer.html',
        ):
            src = ROOT / rel
            dst = stage / rel
            if src.is_dir():
                shutil.copytree(src, dst)
            elif src.is_file():
                dst.parent.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(src, dst)

        for name, out_name in (
            ('hanrei_public.ttl.gz', 'main.tsv'),
            ('ontology.ttl', 'ontology.tsv'),
            ('caseinfo.ttl.gz', 'names.tsv'),
            ('dbpedia.ttl.gz', 'dbpedia.tsv'),
        ):
            print('Projecting', name, flush=True)
            project_rdf(paths[name], work / out_name)

        raw_sha = pins['hanrei_public.ttl.gz']['sha256']
        run(
            [
                sys.executable,
                'scripts/data/expand_support.py',
                work / 'main.tsv',
                work / 'ontology.tsv',
                work / 'names.tsv',
                work / 'dbpedia.tsv',
                work / 'expanded',
                work / 'graph.sqlite',
                stage / 'data/corrections/laws.json',
                raw_sha,
            ],
            stage,
        )
        run(
            [
                sys.executable,
                'scripts/data/link_support.py',
                work / 'graph.sqlite',
                work / 'expanded',
                work / 'linked',
            ],
            stage,
        )
        run(
            [
                sys.executable,
                'scripts/data/assemble_support.py',
                work / 'graph.sqlite',
                work / 'linked',
                work / 'expanded/names',
                stage / 'extension/data',
            ],
            stage,
        )
        run(
            [
                sys.executable,
                'scripts/data/build_commentaries.py',
                paths['hanrei-publications-toc-list.json.gz'],
                stage / 'extension/data',
                stage / 'extension/data/commentaries/cases.json.gz',
            ],
            stage,
        )
        shutil.copytree(stage / 'data/notices', stage / 'extension/data', dirs_exist_ok=True)

        tsc_bin = ROOT / 'node_modules/typescript/bin/tsc'
        check(tsc_bin.is_file(), 'Missing node_modules/typescript. Run `npm install` first.')
        run(['node', tsc_bin, '-p', 'tsconfig.json'], stage)
        run(['node', 'tests/verify/verify_index.mjs'], stage)
        run([sys.executable, 'tests/verify/verify_law_build.py'], stage)
        run([sys.executable, 'tests/verify/verify_expanded_contract.py'], stage)
        run([sys.executable, 'tests/verify/verify_index_format.py'], stage)
        run(['node', 'tests/verify/verify_support_projection.mjs'], stage)
        run([sys.executable, 'tests/verify/verify_nicknames.py', work / 'main.tsv', work / 'names.tsv'], stage)
        run([sys.executable, 'tests/verify/verify_law_links.py', work / 'dbpedia.tsv', stage / 'extension/data'], stage)
        run(
            [
                sys.executable,
                'tests/verify/verify_commentaries.py',
                paths['hanrei-publications-toc-list.json.gz'],
                stage / 'extension/data',
            ],
            stage,
        )
        run(
            [
                sys.executable,
                'tests/verify/verify_law_source.py',
                work / 'main.tsv',
                stage / 'extension/data',
                stage / 'data/corrections/laws.json',
            ],
            stage,
        )

        dest = ROOT / 'extension/data'
        backup = ROOT / 'extension/.data-old'
        if backup.exists():
            shutil.rmtree(backup)
        new_data = ROOT / 'extension/.data-new'
        if new_data.exists():
            shutil.rmtree(new_data)
        shutil.copytree(stage / 'extension/data', new_data)
        if dest.exists():
            dest.rename(backup)
        try:
            new_data.rename(dest)
        except BaseException:
            if backup.exists() and not dest.exists():
                backup.rename(dest)
            raise
        if backup.exists():
            shutil.rmtree(backup)
        print('PASS data index generation:', dest, flush=True)
    except BaseException:
        print('Data build failed; retained evidence:', work, file=sys.stderr, flush=True)
        raise
    else:
        shutil.rmtree(work)


if __name__ == '__main__':
    main()
