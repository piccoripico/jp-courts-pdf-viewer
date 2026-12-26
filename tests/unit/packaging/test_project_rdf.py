"""Unit tests for Windows-native RDF Turtle normalization and projection."""

import gzip
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(ROOT / 'scripts' / 'data'))


class TestProjectRdf(unittest.TestCase):
    def test_normalize_prefixed_non_pn_iris_without_touching_literals_or_comments(self):
        import project_rdf

        sample = (
            '@prefix caselaw: <http://ds.rois.ac.jp/caselaw/resource/> .\n'
            '@prefix caselawp: <http://ds.rois.ac.jp/caselaw/property/> .\n'
            '@prefix dbp: <http://ja.dbpedia.org/resource/> .\n'
            '# comment with caselaw:C\u2460 should stay untouched\n'
            'caselaw:C\u2460 caselawp:casename "caselaw:C\u2460" ;\n'
            '  caselawp:popularname dbp:Art\u00a71 .\n'
            '<http://ds.rois.ac.jp/caselaw/resource/already\u2460> caselawp:id "1" .\n'
        )
        normalized = ''.join(project_rdf.normalize_turtle_lines(sample.splitlines(keepends=True)))
        self.assertIn('<http://ds.rois.ac.jp/caselaw/resource/C\u2460>', normalized)
        self.assertIn('<http://ja.dbpedia.org/resource/Art\u00a71>', normalized)
        self.assertIn('# comment with caselaw:C\u2460 should stay untouched', normalized)
        self.assertIn('"caselaw:C\u2460"', normalized)
        self.assertIn('<http://ds.rois.ac.jp/caselaw/resource/already\u2460>', normalized)

    def test_project_turtle_and_gzip_with_escaping_compaction_dedup_and_deterministic_bnodes(self):
        import project_rdf

        ttl = (
            '@prefix caselaw: <http://ds.rois.ac.jp/caselaw/resource/> .\n'
            '@prefix caselawo: <http://ds.rois.ac.jp/caselaw/ontology/> .\n'
            '@prefix caselawp: <http://ds.rois.ac.jp/caselaw/property/> .\n'
            '@prefix law: <http://lod4all.net/law/resource/> .\n'
            '@prefix lawp: <http://lod4all.net/law/property/> .\n'
            '@prefix dbp: <http://ja.dbpedia.org/resource/> .\n'
            '@prefix foaf: <http://xmlns.com/foaf/0.1/> .\n'
            '@prefix owl: <http://www.w3.org/2002/07/owl#> .\n'
            '@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .\n'
            'caselaw:D000001 a caselawo:CaseLawDocument ;\n'
            '  caselawp:id "1" ;\n'
            '  caselawp:casename "line1\\nline2\\t\\\\end" ;\n'
            '  caselawp:caselawcategory caselawo:\u6700\u9ad8\u88c1\u5224\u4f8b ;\n'
            '  foaf:primaryTopic <https://www.courts.go.jp/assets/hanrei/hanrei-pdf-1.pdf> ;\n'
            '  caselawp:ignoredProperty "skip me" ;\n'
            '  caselawp:judge [ caselawp:person "JudgeA" ; caselawp:role "Chief" ] ,\n'
            '                 [ caselawp:person "JudgeB" ; caselawp:role "Member" ] ;\n'
            '  caselawp:similar [ caselawp:rank "1" ; caselawp:similarDocument caselaw:D000002 ] .\n'
            'caselaw:D000001 caselawp:id "1" .\n'
            'law:321CONSTITUTION owl:sameAs dbp:\u65e5\u672c\u56fd\u61b2\u6cd5 ;\n'
            '  lawp:lawTitle "\u65e5\u672c\u56fd\u61b2\u6cd5" ;\n'
            '  rdfs:label "\u65e5\u672c\u56fd\u61b2\u6cd5" .\n'
        )
        with tempfile.TemporaryDirectory() as d:
            src_gz = Path(d) / 'sample.ttl.gz'
            out1 = Path(d) / 'out1.tsv'
            out2 = Path(d) / 'out2.tsv'
            src_gz.write_bytes(gzip.compress(ttl.encode('utf-8')))
            project_rdf.project_rdf(src_gz, out1)
            project_rdf.project_rdf(src_gz, out2)
            self.assertEqual(out1.read_bytes(), out2.read_bytes())
            lines = out1.read_text(encoding='utf-8').splitlines()
            self.assertEqual(lines, sorted(set(lines)))
            self.assertIn('R/D000001\t@type\tO/CaseLawDocument\tU', lines)
            self.assertIn('R/D000001\tid\t1\tL', lines)
            self.assertIn('R/D000001\tcasename\tline1\\nline2\\t\\\\end\tL', lines)
            self.assertIn('R/D000001\tcaselawcategory\tO/\u6700\u9ad8\u88c1\u5224\u4f8b\tU', lines)
            self.assertIn('R/D000001\t@pdf\thttps://www.courts.go.jp/assets/hanrei/hanrei-pdf-1.pdf\tU', lines)
            self.assertIn('L/321CONSTITUTION\t@sameAs\tW/\u65e5\u672c\u56fd\u61b2\u6cd5\tU', lines)
            self.assertIn('L/321CONSTITUTION\tlawTitle\t\u65e5\u672c\u56fd\u61b2\u6cd5\tL', lines)
            self.assertIn('L/321CONSTITUTION\t@label\t\u65e5\u672c\u56fd\u61b2\u6cd5\tL', lines)
            self.assertFalse(any('ignoredProperty' in line for line in lines))
            self.assertIn('B/b000000001\tperson\tJudgeA\tL', lines)
            self.assertIn('B/b000000002\tperson\tJudgeB\tL', lines)
            self.assertIn('B/b000000003\trank\t1\tL', lines)
            self.assertIn('B/b000000003\tsimilarDocument\tR/D000002\tU', lines)

    def test_rejects_malformed_turtle(self):
        import project_rdf

        with tempfile.TemporaryDirectory() as d:
            bad = Path(d) / 'bad.ttl'
            out = Path(d) / 'out.tsv'
            bad.write_text('not valid turtle at all <<<', encoding='utf-8')
            with self.assertRaises((SyntaxError, ValueError)):
                project_rdf.project_rdf(bad, out)


if __name__ == '__main__':
    unittest.main()
