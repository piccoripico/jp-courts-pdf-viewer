"""Contract tests for the RDF expansion and the independent BY-SA nickname index."""

import importlib.util
import sys
import unittest
from pathlib import Path

p = Path(__file__).resolve().parents[2] / 'scripts' / 'data' / 'expand_support.py'
sys.path.insert(0, str(p.parent))
spec = importlib.util.spec_from_file_location('expand_support', p)
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)


class Tests(unittest.TestCase):
    def test_names_no_cross_court_or_unresolved_case(self):
        n = {'R/C令和1受777': [{'label': '日本郵便格差訴訟', 'url': 'https://ja.wikipedia.org/wiki/日本郵便格差訴訟'}]}
        ids = {'10': 'https://www.courts.go.jp/assets/hanrei/hanrei-pdf-10.pdf'}
        c = {'R/CaseA': ['R/C令和1受777']}
        result, stats = mod.build_names(ids, {'10': ['R/CaseA']}, c, n)
        self.assertEqual(result['10']['number'], 'C令和1受777')
        self.assertEqual(result['10']['names'][0]['label'], '日本郵便格差訴訟')
        result, _ = mod.build_names(ids, {'10': ['R/CaseA']}, {**c, 'R/CaseB': ['R/C令和1受777']}, n)
        self.assertEqual(result, {})
        result, _ = mod.build_names(ids, {'10': ['R/Unknown']}, c, n)
        self.assertEqual(result, {})
        result, _ = mod.build_names(ids, {'10': ['R/CaseA', 'R/CaseB']}, c, n)
        self.assertEqual(result, {})

    def test_ambiguous_link_and_literal_label(self):
        self.assertEqual(
            mod.wikipedia_url('W/日本郵便格差訴訟'),
            'https://ja.wikipedia.org/wiki/%E6%97%A5%E6%9C%AC%E9%83%B5%E4%BE%BF%E6%A0%BC%E5%B7%AE%E8%A8%B4%E8%A8%9F',
        )
        self.assertEqual(
            mod.dbpedia_url('W/日本郵便格差訴訟'),
            'http://ja.dbpedia.org/resource/%E6%97%A5%E6%9C%AC%E9%83%B5%E4%BE%BF%E6%A0%BC%E5%B7%AE%E8%A8%B4%E8%A8%9F',
        )
        self.assertEqual(mod.wiki_label('W/%E6%97%A5%E6%9C%AC_%E6%B3%95'), '日本 法')
        self.assertIsNone(mod.wikipedia_url('https://evil.invalid/wiki/a'))
        self.assertIsNone(mod.dbpedia_url('https://evil.invalid/wiki/a'))
        self.assertIsNone(mod.wikipedia_url('W/'))
        self.assertIsNone(mod.dbpedia_url('W/'))

    def test_related_and_multi_name_exact_slug_pairing(self):
        ids = {
            '10': 'https://www.courts.go.jp/assets/hanrei/hanrei-pdf-10.pdf',
            '11': 'https://www.courts.go.jp/assets/hanrei/hanrei-pdf-11.pdf',
        }
        c = {'R/CaseA': ['R/C平成16行ツ328'], 'R/CaseB': ['R/C令和2あ1']}
        names = {
            'R/C平成16行ツ328': [
                {'label': '甲事件', 'url': mod.wikipedia_url('W/甲事件'), 'dbpedia': mod.dbpedia_url('W/甲事件')},
                {'label': '乙事件', 'url': mod.wikipedia_url('W/乙事件'), 'dbpedia': mod.dbpedia_url('W/乙事件')},
            ],
        }
        related = {
            'R/C令和2あ1': [
                {'label': '関連項目', 'url': mod.wikipedia_url('W/関連項目'), 'dbpedia': mod.dbpedia_url('W/関連項目')},
            ],
        }
        result, stats = mod.build_names(ids, {'10': ['R/CaseA'], '11': ['R/CaseB']}, c, names, related)
        self.assertEqual(result['10']['names'], names['R/C平成16行ツ328'])
        self.assertNotIn('related', result['10'])
        self.assertNotIn('names', result['11'])
        self.assertEqual(result['11']['related'], related['R/C令和2あ1'])
        self.assertEqual(stats['joined_cases'], 2)
        self.assertEqual(stats['joined_related_cases'], 1)

    def test_build_law_links(self):
        import tempfile

        with tempfile.TemporaryDirectory() as d:
            tsv = Path(d) / 'dbpedia.tsv'
            tsv.write_text(
                '\n'.join(
                    [
                        'L/321CONSTITUTION\t@sameAs\tW/日本国憲法\tU',
                        'L/321CONSTITUTION_13\t@sameAs\tW/幸福追求権\tU',
                        'L/140AC0000000045\t@label\t刑法\tL',
                        'L/140AC0000000045\t@sameAs\thttps://evil.invalid/x\tU',
                    ]
                )
                + '\n',
                encoding='utf-8',
            )
            links = mod.build_law_links(tsv)
            self.assertEqual(list(links.keys()), ['321CONSTITUTION'])
            self.assertEqual(links['321CONSTITUTION']['label'], '日本国憲法')
            self.assertEqual(links['321CONSTITUTION']['url'], mod.wikipedia_url('W/日本国憲法'))
            self.assertEqual(links['321CONSTITUTION']['dbpedia'], mod.dbpedia_url('W/日本国憲法'))

    def test_result_requires_evidence(self):
        self.assertEqual(mod.issue_outcome(['認容'], [], []), [])
        self.assertIn('推定', mod.issue_outcome(['認容'], ['理由の結論です。'], [])[0])
        self.assertEqual(mod.issue_outcome(['棄却'], ['結論。', '結論2。'], []), [])

    def test_detail_section(self):
        self.assertEqual(mod.detail_section(['O/最高裁判例']), 2)
        self.assertEqual(mod.detail_section(['O/高裁判例']), 3)
        self.assertEqual(mod.detail_section(['O/下級裁裁判例']), 4)
        self.assertEqual(mod.detail_section(['O/行政事件裁判例']), 5)
        self.assertEqual(mod.detail_section(['O/労働事件裁判例']), 6)
        self.assertEqual(mod.detail_section(['O/知的財産裁判例']), 7)
        self.assertEqual(mod.detail_section(['O/知財高裁裁判例']), 8)
        self.assertEqual(mod.detail_section(['O/下級裁裁判例', 'O/高裁判例']), 3)
        self.assertEqual(mod.detail_section(['O/下級裁裁判例', 'O/行政事件裁判例']), 5)
        self.assertEqual(mod.detail_section(['O/最高裁判例', 'O/知的財産裁判例']), 2)
        self.assertEqual(mod.detail_section(['O/下級裁裁判例', 'O/行政事件裁判例', 'O/高裁判例']), 3)
        with self.assertRaises(ValueError):
            mod.detail_section([])
        with self.assertRaises(ValueError):
            mod.detail_section(['O/未知区分'])


if __name__ == '__main__':
    unittest.main()
