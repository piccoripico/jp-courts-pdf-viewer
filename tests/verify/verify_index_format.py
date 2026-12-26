import sys as _sys
from pathlib import Path as _Path

if str(_Path(__file__).resolve().parents[1] / 'helpers') not in _sys.path:
    _sys.path.insert(0, str(_Path(__file__).resolve().parents[1] / 'helpers'))
"""Normal wire format and source-generation contract. Historical R043 reader is not a product dependency."""
import gzip
import json
import sys
import tempfile
import unittest
from importlib.util import module_from_spec, spec_from_file_location
from pathlib import Path

root = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(root / 'scripts'))
from compact_note_oracle import REMOVED

spec = spec_from_file_location('expand_support', root / 'scripts/data/expand_support.py')
module = module_from_spec(spec)
spec.loader.exec_module(module)


class Test(unittest.TestCase):
    def test_deterministic_ordinary_json(self):
        with tempfile.TemporaryDirectory() as d:
            a, b = Path(d) / 'a.gz', Path(d) / 'b.gz'
            data = {
                '123': {
                    'source': 'https://www.courts.go.jp/assets/hanrei/hanrei-pdf-123.pdf',
                    'groups': [
                        {
                            'title': '参照法令',
                            'items': [
                                {
                                    'id': 'L/abc',
                                    'core': True,
                                    'label': '判例',
                                    'note': 'A\n\n裁判所PDFへの照合情報なし\nB',
                                }
                            ],
                        }
                    ],
                }
            }
            module.write_gzip(a, data)
            module.write_gzip(b, data)
            self.assertEqual(a.read_bytes(), b.read_bytes())
            self.assertEqual(json.loads(gzip.decompress(a.read_bytes())), data)

    def test_no_generated_annotations_in_build_or_runtime(self):
        for p in [
            root / 'scripts/data/expand_support.py',
            root / 'scripts/data/assemble_support.py',
            root / 'src/support/support.ts',
        ]:
            text = p.read_text(encoding='utf-8')
            for note in REMOVED:
                self.assertNotIn(note, text, (p.name, note))
        self.assertFalse((root / 'scripts/compact_index.py').exists())


if __name__ == '__main__':
    unittest.main()
