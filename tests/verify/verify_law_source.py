import sys as _sys
from pathlib import Path as _Path

if str(_Path(__file__).resolve().parents[1] / 'helpers') not in _sys.path:
    _sys.path.insert(0, str(_Path(__file__).resolve().parents[1] / 'helpers'))
"""Independent relation audit: source triples, not law_index or index builder."""
import json
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

from read_shard import read_shard

projection, data, ledger = map(Path, sys.argv[1:])
records = defaultdict(lambda: defaultdict(set))
labels = defaultdict(lambda: defaultdict(set))
counts = Counter()
cases = set()
escaped = {'n': '\n', 'r': '\r', 't': '\t', '\\': '\\'}


def unescape(value):
    return re.sub(r'\\([nrt\\])', lambda m: escaped[m[1]], value)


with projection.open('rb') as f:
    for line in f:
        if not line.startswith((b'R/D', b'R/J', b'R/T')):
            continue
        s, p, o, t = line.rstrip(b'\n').split(b'\t')
        if p in (b'@pdf', b'id', b'@type', b'reflaw', b'reflawCore') and re.fullmatch(rb'R/[DJT][0-9]+', s):
            records[s.decode()][p.decode()].add((unescape(o.decode()), t.decode()))
# Reconstruct the approved operations independently (no generator import).
for c in json.loads(ledger.read_text())['corrections']:
    subject = 'R/' + c['subject'].split('/resource/', 1)[1]
    pred = c['predicate'].split('/property/', 1)[1]
    obj = 'L/' + c['object'].split('/resource/', 1)[1]
    relation = records[subject][pred]
    pair = (obj, 'U')
    if c['operation'] == 'remove':
        relation.remove(pair)
    elif c['operation'] == 'add':
        assert pair not in relation
        relation.add(pair)
    else:
        raise AssertionError(c)


def vals(s, p, t):
    return {o for o, k in records.get(s, {}).get(p, set()) if k == t}


expected = {}
for d in records:
    if not d.startswith('R/D') or 'O/CaseLawDocument' not in vals(d, '@type', 'U'):
        continue
    ids = vals(d, 'id', 'L')
    urls = vals(d, '@pdf', 'U')
    matching = [
        (m[1], u)
        for u in urls
        if (m := re.fullmatch(r'https://www\.courts\.go\.jp/assets/hanrei/hanrei-pdf-([0-9]+)\.pdf', u))
    ]
    if len(matching) != 1 or len(ids) != 1:
        continue
    id, url = matching[0]
    assert int(id) == int(next(iter(ids))) and id not in expected
    expected[id] = (d, url, ids)
referenced = {
    o for props in records.values() for p in ('reflaw', 'reflawCore') for o, t in props.get(p, ()) if t == 'U'
}
with projection.open('rb') as f:
    for line in f:
        if not line.startswith(b'L/'):
            continue
        s, p, o, t = line.rstrip(b'\n').split(b'\t')
        u = s.decode()
        if u in referenced and p in (b'@label', b'historicalTitle') and t == b'L':
            labels[u][p.decode()].add(unescape(o.decode()))
for f in sorted(data.glob('[0-9][0-9].json.gz')):
    counts['shards'] += 1
    for id, row in read_shard(f).items():
        assert id not in cases
        cases.add(id)
        d, url, ids = expected[id]
        assert row['source'] == url
        peers = [d] + [
            s
            for kind, typ in [('J', 'Judgment'), ('T', 'Trial')]
            if vals(s := 'R/' + kind + d[3:], 'id', 'L') == ids and 'O/' + typ in vals(s, '@type', 'U')
        ]
        general = set().union(*(vals(s, 'reflaw', 'U') for s in peers))
        core = set().union(*(vals(s, 'reflawCore', 'U') for s in peers))
        assert core <= general
        groups = [g for g in row['groups'] if g['title'] == '\u53c2\u7167\u6cd5\u4ee4']
        assert len(groups) == bool(general)
        items = groups[0]['items'] if groups else []
        assert (
            len(items) == len(general)
            and {e['id'] for e in items} == general
            and {e['id'] for e in items if e['core'] is True} == core
        ), (id, 'URI or core mismatch')
        assert [e['id'] for e in items] == sorted(general), (id, 'order')
        for e in items:
            u = e['id']
            name = ' / '.join(sorted(labels[u].get('historicalTitle') or labels[u].get('@label') or {u[2:]}))
            assert e['label'] == name, (id, u, 'label')
            lawid = u[2:].split('_', 1)[0]
            url = (
                'https://laws.e-gov.go.jp/law/' + lawid
                if re.fullmatch(r'[0-9]{3}(?:[A-Z]{2}[0-9]{10}|CONSTITUTION)', lawid)
                else None
            )
            assert e.get('url') == url, (id, u, 'URL')
        counts.update(
            cases=1,
            general=len(general),
            core=len(core),
            noncore=len(general - core),
            general_cases=bool(general),
            core_cases=bool(core),
        )
assert cases == set(expected) and counts['shards'] == 100 and counts['cases'] == 67825
if not json.loads(ledger.read_text())['corrections']:
    assert (counts['general'], counts['core'], counts['noncore']) == (742375, 578283, 164092)
print(json.dumps(dict(counts), indent=2))
