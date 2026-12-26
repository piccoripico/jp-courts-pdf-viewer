import sys as _sys
from pathlib import Path as _Path

if str(_Path(__file__).resolve().parents[1] / 'helpers') not in _sys.path:
    _sys.path.insert(0, str(_Path(__file__).resolve().parents[1] / 'helpers'))
"""Independent full verification of extension/data/commentaries/cases.json.gz against RAW TOC v3.0.0."""
import gzip
import json
import re
import sys
from collections import Counter
from pathlib import Path

from read_shard import read_shard

root = Path(__file__).resolve().parents[2]
if len(sys.argv) > 1:
    toc_path = Path(sys.argv[1])
else:
    if str(root) not in sys.path:
        sys.path.insert(0, str(root))
    from scripts.raw_inputs import resolve_raw_input

    toc_path = resolve_raw_input(root, 'hanrei-publications-toc-list.json.gz')
data_dir = Path(sys.argv[2]) if len(sys.argv) > 2 else root / 'extension/data'

NDL_URL = re.compile(r'^https://ndlsearch\.ndl\.go\.jp/books/[A-Za-z0-9-]+$')
REVIEW_SERIES = {'判例百選', '新・判例解説Watch', '私法判例リマークス'}
OFFICIAL_SERIES = {'最高裁判所判例解説（法曹時報）', '最高裁時の判例（ジュリスト）'}

sources = {}
for shard in sorted(data_dir.glob('[0-9][0-9].json.gz')):
    for hid, rec in read_shard(shard).items():
        assert hid not in sources
        sources[hid] = rec['source']
assert len(sources) == 67825

toc = json.loads(gzip.decompress(toc_path.read_bytes()).decode('utf-8'))
assert toc['schema_version'] == 6 and toc['data_version'] == 3

expected = {}
seen_official = set()
row_count = 0
series_counts = Counter()
for row in toc['rows']:
    hid = row.get('hanrei_id')
    if hid is None:
        continue
    assert isinstance(hid, str) and hid in sources, ('unknown hanrei_id', hid)
    assert row['court_full_text_pdf_url'] == sources[hid], ('pdf url mismatch', hid)
    series = row['series']
    ctype = row['commentary_type']
    entry = {
        'series': series,
        'pub': row['publication_title'],
        'period': row['publication_period'],
    }
    if ctype == '判例評釈':
        assert series in REVIEW_SERIES
        url = row.get('ndl_search_article_url') or row.get('ndl_search_bib_url')
        assert url and NDL_URL.fullmatch(url), ('invalid review url', hid, url)
        entry['url'] = url
        entry['heading'] = row['toc_heading']
        assert isinstance(entry['heading'], str) and entry['heading'].strip()
        if row.get('entry_no') is not None:
            entry['no'] = row['entry_no']
    elif ctype == '調査官解説':
        assert series in OFFICIAL_SERIES
        assert (hid, series) not in seen_official, ('dup official', hid, series)
        seen_official.add((hid, series))
        url = row.get('ndl_search_article_url')
        assert url and NDL_URL.fullmatch(url), ('invalid official url', hid, url)
        entry['url'] = url
    else:
        raise AssertionError(('unexpected commentary_type', ctype))
    expected.setdefault(hid, {'source': sources[hid], 'items': []})['items'].append(entry)
    row_count += 1
    series_counts[series] += 1

ordered = {k: expected[k] for k in sorted(expected, key=int)}
actual_path = data_dir / 'commentaries/cases.json.gz'
raw_bytes = gzip.decompress(actual_path.read_bytes())
actual = json.loads(raw_bytes.decode('utf-8'))
assert actual == ordered, 'commentaries payload mismatch'
assert list(actual.keys()) == list(ordered.keys()), 'commentaries key order mismatch'
assert b'jftc' not in raw_bytes and b'yuhikaku.com' not in raw_bytes
assert (data_dir / 'commentaries/NOTICE.txt').read_bytes() == (
    root / 'data/notices/commentaries/NOTICE.txt'
).read_bytes()
assert row_count == 6983 and len(actual) == 3978, (row_count, len(actual))
print(
    json.dumps(
        {
            'rows': row_count,
            'cases': len(actual),
            'series': dict(series_counts),
            'gz_bytes': actual_path.stat().st_size,
        },
        ensure_ascii=False,
        indent=2,
    )
)
