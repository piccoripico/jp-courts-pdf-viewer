"""Finalize the presentation index: admit only explicit legal topic vocabulary.
No runtime old index or unverified general word hierarchy. Recount actual items.
Usage: python scripts/assemble-support.py graph.sqlite linked-data name-data output
"""

import gzip
import json
import re
import shutil
import sqlite3
import sys
import sys as _sys
from collections import Counter, defaultdict
from pathlib import Path
from pathlib import Path as _Path

if str(_Path(__file__).resolve().parent) not in _sys.path:
    _sys.path.insert(0, str(_Path(__file__).resolve().parent))
from index_json import write_gzip


def run(db, source, names, out):
    con = sqlite3.connect(f'file:{db}?mode=ro', uri=True)
    con.execute('PRAGMA cache_size=-60000')
    topics = defaultdict(lambda: defaultdict(list))
    for s, p, o, _t in con.execute(
        "SELECT s,p,o,t FROM graph WHERE s LIKE 'R/Topic_%' AND p IN ('@label','@type','@broader','@related','@altLabel')"
    ):
        topics[s][p].append(o)
    labels = {s: ' / '.join(v['@label']) for s, v in topics.items() if v.get('@label')}
    hierarchy = {}
    for s, v in topics.items():
        links = []
        for p, name in [('@broader', '上位トピック'), ('@related', '関連トピック')]:
            for u in v.get(p, []):
                if u in labels:
                    links.append(name + ': ' + labels[u])
        if v.get('@altLabel'):
            links.append('別名: ' + '・'.join(v['@altLabel']))
        if links and s in labels:
            hierarchy[labels[s]] = ' / '.join(links)
    out.mkdir(parents=True, exist_ok=True)
    (out / 'names').mkdir(exist_ok=True)
    shutil.copyfile(names / 'cases.json', out / 'names' / 'cases.json')
    shutil.copyfile(names / 'laws.json.gz', out / 'names' / 'laws.json.gz')
    totals = Counter()
    cases = Counter()
    ids = set()
    examples = {}
    dropped = Counter()
    raw_size = 0
    for f in sorted(source.glob('*.json.gz')):
        records = json.loads(gzip.decompress(f.read_bytes()))
        for id, r in records.items():
            assert id not in ids
            ids.add(id)
            original = r['groups']
            groups = []
            relations = []
            for g in original:
                if g['title'] == '関連用語（論点キーワード）':
                    dropped['general_related_word_items'] += len(g['items'])
                    continue
                if g['title'] == '法的論点・トピック（機械分類）':
                    seen = set()
                    for e in g['items']:
                        if e['label'].startswith(('トピック: ', 'トピック（強・中）: ')):
                            name = e['label'].split(': ', 1)[1]
                            if name in hierarchy and name not in seen:
                                relations.append(
                                    {'label': name, 'note': '原典の法律トピック間の関係 / ' + hierarchy[name]}
                                )
                                seen.add(name)
                for e in g['items']:
                    if 'note' in e and '法令種別: ' in e['note']:
                        # Only remove the internal numeric category code, not meaningful titles or facts.
                        segments = e['note'].split(' / ')
                        filtered = [s for s in segments if not re.fullmatch(r'法令種別: \d+', s)]
                        if len(filtered) != len(segments):
                            dropped['numeric_law_type'] += 1
                            e['note'] = ' / '.join(filtered)
                groups.append(g)
            if relations:
                groups.append({'title': '関連用語（法律トピック）', 'items': relations})
            r['groups'] = groups
            for g in groups:
                title = g['title']
                cases[title] += 1
                totals[title] += len(g['items'])
                examples.setdefault(title, id)
        raw_size += write_gzip(out / f.name, records)
        print('assembled', f.name, len(ids), flush=True)
    assert len(ids) == 67825 and len(list(out.glob('*.json.gz'))) == 100
    law_link_count = len(json.loads(gzip.decompress((out / 'names/laws.json.gz').read_bytes()).decode('utf-8')))
    summary = {
        'cases': len(ids),
        'groups': {k: {'cases': cases[k], 'items': totals[k], 'example': examples[k]} for k in sorted(cases)},
        'total_items': sum(totals.values()),
        'filtered': dict(dropped),
        'raw_size': raw_size,
        'compressed_size': sum(p.stat().st_size for p in out.glob('*.json.gz')),
        'nickname_documents': len(json.loads((out / 'names/cases.json').read_text())),
        'law_link_count': law_link_count,
    }
    (out / 'index-summary.json').write_text(
        json.dumps(summary, ensure_ascii=False, indent=2) + '\n', encoding='utf-8', newline='\n'
    )
    print(json.dumps(summary, ensure_ascii=False, indent=2), flush=True)
    con.close()


if __name__ == '__main__':
    if len(sys.argv) != 5:
        raise SystemExit(__doc__)
    run(*map(Path, sys.argv[1:]))
