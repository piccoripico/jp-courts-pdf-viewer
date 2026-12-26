"""Verify the immutable PDF.js distribution only; generated data has its own gates."""

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))
from scripts.assets.release_archive import digest

expected = {
    n: h
    for h, n in (line.split('  ', 1) for line in (ROOT / 'data/vendor.sha256').read_text(encoding='utf-8').splitlines())
}
actual = {p.relative_to(ROOT).as_posix() for p in (ROOT / 'extension/vendor').rglob('*') if p.is_file()}
if set(expected) != actual:
    raise ValueError(('vendor inventory', set(expected) - actual, actual - set(expected)))
for n, h in expected.items():
    if digest(ROOT / n) != h:
        raise ValueError('Vendor hash mismatch ' + n)
print('PASS fixed vendor', len(expected))
