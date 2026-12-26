"""Independent strict reader for the ordinary JSON gzip distribution."""

import gzip
import json
import re


def read_shard(path):
    records = json.loads(gzip.decompress(path.read_bytes()))
    assert isinstance(records, dict) and all(
        re.fullmatch(r'[0-9]+', k) and isinstance(v, dict) for k, v in records.items()
    )
    return records
