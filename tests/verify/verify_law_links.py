"""Independent full verification of extension/data/names/laws.json.gz against dbpedia.tsv projection."""

import gzip
import json
import re
import sys
from pathlib import Path
from urllib.parse import quote, unquote

root = Path(__file__).resolve().parents[2]
dbpedia_tsv = Path(sys.argv[1])
data_dir = Path(sys.argv[2]) if len(sys.argv) > 2 else root / 'extension/data'

ESC = {'n': '\n', 'r': '\r', 't': '\t', '\\': '\\'}
expected = {}
for line in dbpedia_tsv.read_text(encoding='utf-8').splitlines():
    s, p, o, t = (re.sub(r'\\([nrt\\])', lambda m: ESC[m[1]], x) for x in line.split('\t'))
    if not s.startswith('L/') or '_' in s[2:] or p != '@sameAs' or t != 'U' or not o.startswith('W/') or len(o) <= 2:
        continue
    law_id = s[2:]
    slug = unquote(o[2:])
    entry = {
        'label': slug.replace('_', ' '),
        'url': 'https://ja.wikipedia.org/wiki/' + quote(slug, safe=''),
        'dbpedia': 'http://ja.dbpedia.org/resource/' + quote(slug, safe=''),
    }
    if law_id in expected:
        assert expected[law_id] == entry, ('conflicting law link', law_id, expected[law_id], entry)
    expected[law_id] = entry

ordered = {k: expected[k] for k in sorted(expected)}
actual_path = data_dir / 'names/laws.json.gz'
actual = json.loads(gzip.decompress(actual_path.read_bytes()).decode('utf-8'))
assert actual == ordered, (len(actual), len(ordered))
assert list(actual.keys()) == list(ordered.keys())
assert len(actual) == 1149, len(actual)
for law_id, e in actual.items():
    assert re.fullmatch(r'[A-Za-z0-9]+', law_id), law_id
    assert re.fullmatch(r'https://ja\.wikipedia\.org/wiki/[^?#\s]+', e['url']), e['url']
    assert re.fullmatch(r'http://ja\.dbpedia\.org/resource/[^?#\s]+', e['dbpedia']), e['dbpedia']
print(json.dumps({'law_links': len(actual), 'gz_bytes': actual_path.stat().st_size}, ensure_ascii=False, indent=2))
