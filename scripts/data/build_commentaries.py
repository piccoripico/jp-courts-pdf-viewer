"""Build extension/data/commentaries/cases.json.gz from RAW TOC v3.0.0.
Usage: python scripts/data/build_commentaries.py TOC_JSON_GZ DATA_DIR OUT_FILE
Only court-matched rows are retained; zero jftc_* fields or yuhikaku.com URLs.
Official investigator commentary (調査官解説) omits duplicate toc_heading.
"""

import gzip
import json
import re
import sys
from pathlib import Path

if str(Path(__file__).resolve().parent) not in sys.path:
    sys.path.insert(0, str(Path(__file__).resolve().parent))
from index_json import write_gzip

NDL_URL = re.compile(r'^https://ndlsearch\.ndl\.go\.jp/books/[A-Za-z0-9-]+$')
REVIEW_SERIES = {'判例百選', '新・判例解説Watch', '私法判例リマークス'}
OFFICIAL_SERIES = {'最高裁判所判例解説（法曹時報）', '最高裁時の判例（ジュリスト）'}


def build(toc_path: Path, data_dir: Path, out_file: Path):
    sources = {}
    for shard in sorted(data_dir.glob('[0-9][0-9].json.gz')):
        records = json.loads(gzip.decompress(shard.read_bytes()).decode('utf-8'))
        for hid, rec in records.items():
            if hid in sources:
                raise ValueError(('duplicate hanrei_id', hid))
            sources[hid] = rec['source']
    if len(sources) != 67825:
        raise ValueError(('unexpected shard case count', len(sources)))

    toc = json.loads(gzip.decompress(toc_path.read_bytes()).decode('utf-8'))
    if toc.get('schema_version') != 6 or toc.get('data_version') != 3:
        raise ValueError(('unexpected TOC versions', toc.get('schema_version'), toc.get('data_version')))

    grouped = {}
    seen_official = set()
    rows = 0
    for row in toc['rows']:
        hid = row.get('hanrei_id')
        if hid is None:
            continue
        if not isinstance(hid, str) or hid not in sources:
            raise ValueError(('unknown hanrei_id', hid))
        if row.get('court_full_text_pdf_url') != sources[hid]:
            raise ValueError(('court PDF URL mismatch', hid, row.get('court_full_text_pdf_url')))
        series = row['series']
        ctype = row['commentary_type']
        entry = {
            'series': series,
            'pub': row['publication_title'],
            'period': row['publication_period'],
        }
        if ctype == '判例評釈':
            if series not in REVIEW_SERIES:
                raise ValueError(('unexpected review series', series))
            url = row.get('ndl_search_article_url') or row.get('ndl_search_bib_url')
            if not url or not NDL_URL.fullmatch(url):
                raise ValueError(('invalid review NDL URL', hid, url))
            heading = row.get('toc_heading')
            if not isinstance(heading, str) or not heading.strip():
                raise ValueError(('missing review toc_heading', hid, series))
            entry['url'] = url
            entry['heading'] = heading
            if row.get('entry_no') is not None:
                entry['no'] = row['entry_no']
        elif ctype == '調査官解説':
            if series not in OFFICIAL_SERIES:
                raise ValueError(('unexpected official series', series))
            if (hid, series) in seen_official:
                raise ValueError(('duplicate official commentary', hid, series))
            seen_official.add((hid, series))
            url = row.get('ndl_search_article_url')
            if not url or not NDL_URL.fullmatch(url):
                raise ValueError(('invalid official NDL URL', hid, url))
            entry['url'] = url
        else:
            raise ValueError(('unexpected commentary_type', ctype))
        grouped.setdefault(hid, {'source': sources[hid], 'items': []})['items'].append(entry)
        rows += 1

    ordered = {k: grouped[k] for k in sorted(grouped, key=int)}
    out_file.parent.mkdir(parents=True, exist_ok=True)
    raw_size = write_gzip(out_file, ordered)
    print(
        json.dumps(
            {
                'commentary_rows': rows,
                'commentary_cases': len(ordered),
                'raw_bytes': raw_size,
                'gz_bytes': out_file.stat().st_size,
            },
            ensure_ascii=False,
        ),
        flush=True,
    )


if __name__ == '__main__':
    if len(sys.argv) != 4:
        raise SystemExit(__doc__)
    build(*map(Path, sys.argv[1:]))
