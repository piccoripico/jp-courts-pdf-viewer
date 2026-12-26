"""Single deterministic JSON gzip writer for all index generation stages."""

import gzip
import json


def write_gzip(path, records):
    raw = json.dumps(records, ensure_ascii=False, separators=(',', ':')).encode()
    with path.open('wb') as f:
        with gzip.GzipFile(filename='', fileobj=f, mode='wb', mtime=0, compresslevel=6) as z:
            z.write(raw)
    return len(raw)
