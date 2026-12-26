import sys as _sys
from pathlib import Path as _Path

if str(_Path(__file__).resolve().parents[1] / 'helpers') not in _sys.path:
    _sys.path.insert(0, str(_Path(__file__).resolve().parents[1] / 'helpers'))
"""Independent full candidate audit from strict parsed RDF projections (not builder)."""
import json
import re
import sys
from collections import defaultdict
from pathlib import Path
from urllib.parse import quote, unquote

from read_shard import read_shard

root = Path(__file__).resolve().parents[2] / 'extension'
main, caseinfo = map(Path, sys.argv[1:3])
cases = defaultdict(set)
trial = defaultdict(set)
numbers = defaultdict(set)
names = defaultdict(set)
raw_urls = defaultdict(set)
see_also = defaultdict(set)
ids = defaultdict(set)
types = defaultdict(set)
sources = {}


def wiki_url(raw):
    return 'https://ja.wikipedia.org/wiki/' + quote(unquote(raw[2:]), safe='')


def dbp_url(raw):
    return 'http://ja.dbpedia.org/resource/' + quote(unquote(raw[2:]), safe='')


def wiki_label(raw):
    return unquote(raw[2:]).replace('_', ' ')


def rows(path):
    for line in path.open():
        s, p, o, t = line.rstrip('\n').split('\t')
        yield s, p, o, t


for s, p, o, t in rows(main):
    if p == 'case' and t == 'U' and re.fullmatch(r'R/T\d+', s):
        trial[s].add(o)
    if p == 'casenumber' and t == 'U':
        cases[s].add(o)
        numbers[o].add(s)
    if p == 'id' and t == 'L' and re.fullmatch(r'R/[DT]\d+', s):
        ids[s].add(o)
    if p == '@type' and t == 'U' and re.fullmatch(r'R/[DT]\d+', s):
        types[s].add(o)
    if p == '@pdf' and t == 'U' and re.fullmatch(r'R/D\d+', s):
        sources[s] = o
for s, p, o, t in rows(caseinfo):
    if p == 'popularname' and t == 'L':
        names[s].add(o)
    if p == '@sameAs' and t == 'U' and o.startswith('W/') and len(o) > 2:
        raw_urls[s].add(o)
    if p == '@seeAlso' and t == 'U' and o.startswith('W/') and len(o) > 2:
        see_also[s].add(o)
actual = json.loads((root / 'data/names/cases.json').read_text())
expected = {}
for tr, cs in trial.items():
    if len(cs) != 1:
        continue
    c = next(iter(cs))
    ns = cases[c]
    if len(ns) != 1:
        continue
    n = next(iter(ns))
    if len(numbers[n]) != 1 or (n not in names and n not in see_also):
        continue
    d = 'R/D' + tr[3:]
    id = str(int(tr[3:]))
    source = 'https://www.courts.go.jp/assets/hanrei/hanrei-pdf-' + id + '.pdf'
    if (
        sources.get(d) != source
        or ids[tr] != ids[d]
        or ids[d] != {d[3:]}
        or 'O/Trial' not in types[tr]
        or 'O/CaseLawDocument' not in types[d]
    ):
        continue
    row = {'source': source, 'number': n[2:]}
    if n in names:
        items = []
        for label in sorted(names[n]):
            matched = [u for u in sorted(raw_urls[n]) if wiki_label(u) == label]
            pick = matched[0] if len(matched) == 1 else (next(iter(raw_urls[n])) if len(raw_urls[n]) == 1 else None)
            item = {'label': label}
            if pick:
                item['url'] = wiki_url(pick)
                item['dbpedia'] = dbp_url(pick)
            items.append(item)
        if items:
            row['names'] = items
    if n in see_also:
        rel = [
            {'label': wiki_label(u), 'url': wiki_url(u), 'dbpedia': dbp_url(u)}
            for u in sorted(see_also[n], key=lambda u: (wiki_label(u), u))
        ]
        if rel:
            row['related'] = rel
    if 'names' in row or 'related' in row:
        expected[id] = row
assert actual == expected, (len(actual), len(expected), list(set(actual) ^ set(expected))[:10])
review = json.loads(Path(sys.argv[3]).read_text()) if len(sys.argv) > 3 else []
verified = []
candidate = []
reviewed = {(p['id'], p['label']): p for p in review}
assert len(reviewed) == len(review)
for id, row in actual.items():
    rec = read_shard(root / 'data' / f'{id[-2:].zfill(2)}.json.gz')[id]
    assert rec['source'] == row['source']
    fields = dict(
        e['label'].split(': ', 1)
        for g in rec['groups']
        if g['title'] == '事件情報'
        for e in g['items']
        if ': ' in e['label']
    )
    for e in row.get('names', []):
        p = reviewed.get((id, e['label']))
        if p:
            assert (
                p['article'] == e.get('url')
                and p['number'] == row['number']
                and p['court'] == fields['裁判所']
                and p['date'] == fields['裁判年月日']
                and p['caseName'] == fields['事件名']
            )
            assert p['official'] == f'https://www.courts.go.jp/hanrei/{id}/detail2/index.html'
            verified.append((id, e['label']))
        else:
            candidate.append((id, e['label']))
assert len(verified) == len(review)
print(
    json.dumps(
        {
            'source_numbers': len(names),
            'source_related_numbers': len(see_also),
            'joined_cases': len(actual),
            'joined_name_cases': sum('names' in x for x in actual.values()),
            'joined_labels': sum(len(x.get('names', [])) for x in actual.values()),
            'joined_related_cases': sum('related' in x for x in actual.values()),
            'joined_related_labels': sum(len(x.get('related', [])) for x in actual.values()),
            'optional_external_review_cases': len({id for id, _ in verified}),
            'optional_external_review_labels': len(verified),
            'unreviewed_cases': len({id for id, _ in candidate}),
            'unreviewed_labels': len(candidate),
            'reviewed': verified,
        },
        ensure_ascii=False,
        indent=2,
    )
)
