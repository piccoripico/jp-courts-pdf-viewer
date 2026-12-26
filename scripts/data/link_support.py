"""Finish source-derived external references and explicit opinion anchors.
Only already identified cases and explicit RDF relations are used. The SQLite DB
is the temporary database created by expand-support.py. No remote calls.
Usage: python scripts/link-support.py WORK.sqlite expanded-data output
"""

import gzip
import json
import re
import sqlite3
import sys
import sys as _sys
from pathlib import Path as _Path

if str(_Path(__file__).resolve().parent) not in _sys.path:
    _sys.path.insert(0, str(_Path(__file__).resolve().parent))
from collections import Counter, defaultdict
from functools import lru_cache
from pathlib import Path
from urllib.parse import quote, unquote

from index_json import write_gzip

WIKI = 'https://ja.wikibooks.org/wiki/'
PATENT = 'https://patents.google.com/patent/'


def external(url):
    if url.startswith(WIKI) and len(url) > len(WIKI) and not any(x in url for x in '#?\n\r\t'):
        return WIKI + quote(unquote(url[len(WIKI) :]), safe='')
    if re.fullmatch(r'https://patents\.google\.com/patent/[A-Za-z0-9]+', url):
        return url
    return None


def run(db, source, out):
    con = sqlite3.connect(f'file:{db}?mode=ro', uri=True)
    con.execute('PRAGMA cache_size=-80000')

    @lru_cache(maxsize=40000)
    def vals(s, p):
        return [r[0] for r in con.execute('SELECT o FROM graph WHERE s=? AND p=? ORDER BY o', (s, p))]

    @lru_cache(maxsize=60000)
    def label(s):
        x = vals(s, '@label')
        return ' / '.join(sorted(set(x))) if x else (s[2:] if s[:2] in ('R/', 'O/', 'L/') else s.rsplit('/', 1)[-1])

    def ls(s, p):
        return [label(x) if x.startswith(('R/', 'O/', 'L/')) else x for x in vals(s, p)]

    def add(e, url, name):
        if target := external(url):
            ref = {'label': name, 'url': target}
            if ref not in e.setdefault('references', []):
                e['references'].append(ref)
                return 1
        return 0

    out.mkdir(parents=True, exist_ok=True)
    stats = Counter()
    if {p.name for p in source.glob('*.json.gz')} != {f'{i:02}.json.gz' for i in range(100)}:
        raise ValueError('100 completed expanded shards are required')
    for i in range(100):
        name = f'{i:02}.json.gz'
        path = source / name
        records = json.loads(gzip.decompress(path.read_bytes()))
        for id, r in records.items():
            # D/T/J identifiers established by the earlier builder, verify source ID again.
            d = 'R/D' + id.zfill(6)
            if r['source'] not in vals(d, '@pdf'):
                raise ValueError(('unknown PDF source', id))
            peers = [d, 'R/J' + id.zfill(6), 'R/T' + id.zfill(6)]

            def us(p, peers=peers):
                return sorted({x for s in peers for x in vals(s, p)})

            law_fields = {
                '罰条（抽出）': us('penalProvision'),
                '罰条（罪名から推定）': us('penalProvisionByName'),
                '争点別参照法条': sorted({x for q in us('issue') for x in vals(q, 'issueClause')}),
            }
            for g in r['groups']:
                if g['title'] == '参照法令':
                    for e in g['items']:
                        for link in vals(e['id'], 'commentary'):
                            stats['law_commentary_links'] += add(e, link, '条文解説（Wikibooks・外部資料、存在未確認）')
                elif g['title'] in law_fields:
                    matches = defaultdict(set)
                    for u in law_fields[g['title']]:
                        if not u.startswith('L/'):
                            continue
                        labels = vals(u, 'historicalTitle')
                        n = ' / '.join(labels) if labels else label(u)
                        matches[n].add(u)
                    for e in g['items']:
                        candidates = matches.get(e['label'], set())
                        if len(candidates) != 1:
                            continue
                        for link in vals(next(iter(candidates)), 'commentary'):
                            stats['law_commentary_links'] += add(e, link, '条文解説（Wikibooks・外部資料、存在未確認）')
                elif g['title'] == '特許情報':
                    matches = defaultdict(set)
                    for u in us('refpatent'):
                        key = ' / '.join(ls(u, '@identifier')) or label(u)
                        matches[key].add(u)
                    for e in g['items']:
                        candidates = matches.get(e['label'], set())
                        if len(candidates) != 1:
                            continue
                        for link in vals(next(iter(candidates)), '@sameAs'):
                            stats['patent_links'] += add(e, link, '特許公報（外部資料）')
                elif g['title'] == '個別意見（機械抽出）':
                    candidates = defaultdict(set)
                    for u in us('separateOpinion'):
                        kind = ls(u, 'opinionKind')
                        authors = ls(u, 'author')
                        concur = ls(u, 'concurredBy')
                        desc = ' / '.join(
                            x
                            for x in [
                                ('作成者: ' + '・'.join(authors)) if authors else '',
                                ('同調者: ' + '・'.join(concur)) if concur else '',
                            ]
                            if x
                        )
                        for e in g['items']:
                            if e['label'] == (' / '.join(kind) or '個別意見') and e.get('note', '') == desc:
                                candidates[id_of(e)].add(u)
                    for e in g['items']:
                        cs = candidates.get(id_of(e), set())
                        if len(cs) != 1:
                            continue
                        options = vals(next(iter(cs)), '@label')
                        if len(options) == 1 and options[0].strip():
                            e['anchor'] = {'property': 'rdfs:label', 'text': options[0]}
                            stats['opinion_anchors'] += 1
                elif g['title'] == '参照判例集（抽出）':
                    # Only actual literal/display value, never infer a target case from reporter alone.
                    for e in g['items']:
                        if len(e['label']) >= 6:
                            e['match'] = e['label']
                            stats['reporter_matches'] += 1
            stats['cases'] += 1
        write_gzip(out / name, records)
        print(name, dict(stats), flush=True)
    (out / 'links-summary.json').write_text(
        json.dumps(stats, ensure_ascii=False, indent=2) + '\n', encoding='utf-8', newline='\n'
    )
    con.close()


def id_of(entry):
    return json.dumps(entry, ensure_ascii=False, sort_keys=True)


if __name__ == '__main__':
    if len(sys.argv) != 4:
        raise SystemExit(__doc__)
    run(*map(Path, sys.argv[1:]))
