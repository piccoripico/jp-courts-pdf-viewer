"""Independent small-fixture tests for URI merge, correction, Firefox manifest, and deterministic packaging."""

import sqlite3
import sys
import tempfile
import unittest
from pathlib import Path
from zipfile import ZipFile

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'scripts'))
sys.path[:0] = [
    str(Path(__file__).resolve().parents[2] / 'scripts/data'),
    str(Path(__file__).resolve().parents[2] / 'scripts/assets'),
]
from firefox_manifest import FIREFOX_GECKO_SETTINGS, to_firefox_manifest
from law_index import apply_corrections, law_items
from release_archive import inventory, write_archive

R = 'http://ds.rois.ac.jp/caselaw/resource/'
P = 'http://ds.rois.ac.jp/caselaw/property/'
L = 'http://lod4all.net/law/resource/'


class TestLawBuild(unittest.TestCase):
    def test_source_identity(self):
        self.assertEqual(
            law_items(['L/b', 'L/a', 'L/a'], ['L/b'], lambda u: {'label': 'same', 'match': 'same'}),
            [
                {'label': 'same', 'match': 'same', 'id': 'L/a', 'core': False},
                {'label': 'same', 'match': 'same', 'id': 'L/b', 'core': True},
            ],
        )
        self.assertRaises(ValueError, law_items, ['L/a'], ['L/b'], lambda u: {'label': u})

    def test_corrections(self):
        c = sqlite3.connect(':memory:')
        c.execute('CREATE TABLE graph(s TEXT,p TEXT,o TEXT,t TEXT,PRIMARY KEY(s,p,o,t)) WITHOUT ROWID')
        c.executemany(
            'INSERT INTO graph VALUES(?,?,?,?)',
            [
                ('R/D000001', '@type', 'O/CaseLawDocument', 'U'),
                ('R/D000001', 'id', '1', 'L'),
                ('R/D000001', '@pdf', 'https://www.courts.go.jp/assets/hanrei/hanrei-pdf-1.pdf', 'U'),
                ('L/a', '@label', 'A', 'L'),
                ('L/b', '@label', 'B', 'L'),
                ('R/D000001', 'reflaw', 'L/a', 'U'),
            ],
        )
        base = list(c.execute('SELECT * FROM graph'))
        h = 'a' * 64

        def op(id, action, obj):
            return {
                'id': id,
                'operation': action,
                'subject': R + 'D000001',
                'predicate': P + 'reflaw',
                'object': L + obj,
                'evidence': 'fixed PDF p1',
                'approval': 'explicit test approval',
            }

        ledger = {'raw_sha256': h, 'corrections': [op('1', 'remove', 'a'), op('2', 'add', 'b')]}
        with self.assertRaises(ValueError):
            apply_corrections(c, ledger, 'b' * 64)
        self.assertEqual(list(c.execute('SELECT * FROM graph')), base)
        with self.assertRaises(ValueError):
            apply_corrections(c, {'raw_sha256': h, 'corrections': [op('1', 'remove', 'a'), op('2', 'remove', 'b')]}, h)
        self.assertEqual(list(c.execute('SELECT * FROM graph')), base)
        self.assertEqual(apply_corrections(c, ledger, h), 2)
        self.assertEqual(c.execute("SELECT o FROM graph WHERE p='reflaw'").fetchall(), [('L/b',)])
        with self.assertRaises(ValueError):
            apply_corrections(c, ledger, h)

    def test_archive(self):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d)
            e = p / 'extension'
            e.mkdir()
            (e / 'manifest.json').write_text('{}')
            (e / 'a.js').write_text('hello')
            a = p / 'a.zip'
            b = p / 'b.zip'
            write_archive(e, a)
            (e / 'a.js').touch()
            write_archive(e, b)
            self.assertEqual(a.read_bytes(), b.read_bytes())
            self.assertEqual(set(inventory(e)), {'manifest.json', 'a.js'})
            with ZipFile(a) as z:
                self.assertEqual(z.namelist(), ['a.js', 'manifest.json'])

    def test_firefox_manifest_transform(self):
        src = {
            'manifest_version': 3,
            'name': 'Test',
            'version': '0.1.0',
            'minimum_chrome_version': '144',
            'background': {'service_worker': 'js/background.js', 'type': 'module'},
        }
        ff = to_firefox_manifest(src)
        self.assertNotIn('minimum_chrome_version', ff)
        self.assertEqual(ff['background'], {'scripts': ['js/background.js'], 'type': 'module'})
        self.assertEqual(ff['browser_specific_settings'], {'gecko': FIREFOX_GECKO_SETTINGS})
        self.assertIn('minimum_chrome_version', src)
        with self.assertRaises(ValueError):
            to_firefox_manifest({'manifest_version': 3, 'version': '0.1.0'})


if __name__ == '__main__':
    unittest.main()
