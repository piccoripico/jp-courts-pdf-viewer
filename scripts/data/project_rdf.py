"""Streaming Turtle projection using pyoxigraph with strict IRI normalization.

Cross-platform Turtle projection implementation (Windows / Linux / macOS).
"""

from __future__ import annotations

import gzip
import heapq
import io
import re
import sys
import tempfile
from collections.abc import Iterable, Iterator
from pathlib import Path

PREFIXES: dict[str, str] = {
    'caselaw:': 'http://ds.rois.ac.jp/caselaw/resource/',
    'caselawo:': 'http://ds.rois.ac.jp/caselaw/ontology/',
    'caselawp:': 'http://ds.rois.ac.jp/caselaw/property/',
    'caselawjos:': 'http://ds.rois.ac.jp/caselaw/judicalopstruct/',
    'law:': 'http://lod4all.net/law/resource/',
    'lawp:': 'http://lod4all.net/law/property/',
    'churoi:': 'http://ds.rois.ac.jp/churoi/resource/',
    'dbp:': 'http://ja.dbpedia.org/resource/',
}

P = 'http://ds.rois.ac.jp/caselaw/property/'
R = 'http://ds.rois.ac.jp/caselaw/resource/'
O = 'http://ds.rois.ac.jp/caselaw/ontology/'  # noqa: E741
L = 'http://lod4all.net/law/resource/'
LP = 'http://lod4all.net/law/property/'
W = 'http://ja.dbpedia.org/resource/'

RDFS_LABEL = 'http://www.w3.org/2000/01/rdf-schema#label'
RDF_TYPE = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#type'

FIXED_PREDICATES: dict[str, str] = {
    RDFS_LABEL: '@label',
    RDF_TYPE: '@type',
    'http://xmlns.com/foaf/0.1/primaryTopic': '@pdf',
    'http://www.w3.org/2002/07/owl#sameAs': '@sameAs',
    'http://www.w3.org/2000/01/rdf-schema#seeAlso': '@seeAlso',
    'http://purl.org/dc/elements/1.1/identifier': '@identifier',
    'http://purl.org/dc/elements/1.1/title': '@title',
    'http://qudt.org/schema/qudt/numericValue': '@amount',
    'http://www.w3.org/2004/02/skos/core#broader': '@broader',
    'http://www.w3.org/2004/02/skos/core#related': '@related',
    'http://www.w3.org/2004/02/skos/core#altLabel': '@altLabel',
}

FIELDS: frozenset[str] = frozenset(
    {
        'id',
        'case',
        'casenumber',
        'caseno',
        'casename',
        'court',
        'judgmentdate',
        '口頭弁論終結日',
        '裁判種別',
        'caselawcategory',
        'disposition_meta',
        'judgment_result',
        'disposition',
        '判示事項',
        '判示事項の要旨',
        '裁判要旨',
        '参照法条',
        '原審裁判所名',
        '原審事件番号',
        '原審裁判年月日',
        'reflaw',
        'refcase',
        'citedcaselaw',
        '原審判例',
        '上訴審判例',
        '不服申立ての対象判例',
        '不服申立ての判例',
        'sameJudgmentAs',
        '論点キーワード',
        '事案キーワード',
        'similarTo',
        '部名',
        '判例集等巻・号・頁',
        '高裁判例集登載巻・号・頁',
        '原審結果',
        '上告提起等の有無',
        '上告審の結果',
        '分野',
        '事件種類',
        '事件種別',
        '訴訟類型',
        '主な争点',
        'instance',
        'procedure',
        'caseType',
        'judgmentType',
        'legalfield',
        'legalfieldByRule',
        'legalfieldByTopic',
        'legalIssue',
        'legalIssueCandidate',
        'topic',
        'topicCore',
        'issue',
        'issueNo',
        'issueName',
        'issueType',
        'issueFavors',
        'issueNorm',
        'issueReason',
        'issueReasonSource',
        'issueText',
        'issueHeadnote',
        'issueOutcome',
        'issueOutcomeSource',
        'issueOutcomeText',
        'issueTerm',
        'issueClause',
        'judgmentStart',
        'judged',
        'reflawCore',
        'refreporter',
        'precedentChange',
        'overrules',
        'overruledBy',
        'overrulesCase',
        'statement',
        'judge',
        'role',
        'person',
        'separateOpinion',
        'opinionKind',
        'author',
        'concurredBy',
        'similar',
        'similarDocument',
        'rank',
        'similarity',
        'sharedCitedCaseLaw',
        'sharedRefLaw',
        'sharedKeyword',
        'crimeName',
        'sentenceRequest',
        'requestedMonths',
        'sentenceKind',
        'sentenceMonths',
        'sentenceStatus',
        'fineYen',
        'judgment',
        'punishment',
        'verdict',
        'termDays',
        'termMonths',
        'amount',
        'suspendedMonths',
        'pretrialDays',
        'ancillaryDisposition',
        'jointAndSeveral',
        'sentenceIn',
        'penalProvision',
        'penalProvisionByName',
        'refpatent',
        '権利種別',
        '発明等の名称等',
        'pdfDefect',
        'pdfDefectDetail',
        'defectType',
        'defectCount',
        'defectExample',
        'pdfFeature',
        'pdfImagePages',
        'pdfOcrPages',
        'pdfTextExtraction',
        'popularname',
    }
)

LAWFIELDS: frozenset[str] = frozenset(
    {
        'historicalTitle',
        'caption',
        'commonCaption',
        'clauseStatus',
        'del_flg',
        'lastAmendmentDate',
        'promulgationDate',
        'law',
        'lawID',
        'lawNum',
        'lawTitle',
        'lawType',
        'repealKind',
        'repealedBy',
        'repealedDate',
        'succeededBy',
        'supersededDate',
        'commentary',
    }
)

BOUNDARY_CHARS = frozenset(';,.[]()<>"\'^')
FORBIDDEN_LOCAL_CHARS = frozenset('\\%{}|`')

_NORMAL_RE = re.compile(r'"""|\'\'\'|"|\'|<|#|(?:' + '|'.join(re.escape(k) for k in PREFIXES) + r')')
_STOP_RE = re.compile(r'[\s;,\[\]()<>"\'#^]')
_QUOTE_END_RE = {
    ('"', False): re.compile(r'\\.|"'),
    ("'", False): re.compile(r"\\.|'"),
    ('"', True): re.compile(r'\\.|"""'),
    ("'", True): re.compile(r"\\.|'''"),
}


def _is_pn(c: int) -> bool:
    return (
        (0xC0 <= c <= 0xD6)
        or (0xD8 <= c <= 0xF6)
        or (0xF8 <= c <= 0x2FF)
        or (0x370 <= c <= 0x37D)
        or (0x37F <= c <= 0x1FFF)
        or (0x200C <= c <= 0x200D)
        or (0x2070 <= c <= 0x218F)
        or (0x2C00 <= c <= 0x2FEF)
        or (0x3001 <= c <= 0xD7FF)
        or (0xF900 <= c <= 0xFDCF)
        or (0xFDF0 <= c <= 0xFFFD)
        or (0x10000 <= c <= 0xEFFFF)
        or c == 0xB7
        or (0x300 <= c <= 0x36F)
        or (0x203F <= c <= 0x2040)
    )


def _invalid_pn(local: str) -> bool:
    bad = False
    for ch in local:
        if ch in FORBIDDEN_LOCAL_CHARS:
            return False
        cp = ord(ch)
        if cp >= 128 and not _is_pn(cp):
            bad = True
    return bad


def _is_boundary(ch: str) -> bool:
    return ch.isspace() or ch in BOUNDARY_CHARS


def normalize_turtle_lines(lines: Iterable[str]) -> Iterator[str]:
    """Canonicalize prefixed IRIs with non-PN Unicode local names to <IRI>."""
    quote = ''
    triple = False
    iri = False
    line_no = 0
    changed = 0

    for line in lines:
        line_no += 1
        n = len(line)
        i = 0
        out: list[str] | None = None

        while i < n:
            if quote:
                m = _QUOTE_END_RE[(quote, triple)].search(line, i)
                if m is None:
                    if out is not None:
                        out.append(line[i:])
                    i = n
                    break
                tok = m.group(0)
                if out is not None:
                    out.append(line[i : m.end()])
                i = m.end()
                if not tok.startswith('\\'):
                    quote = ''
                    triple = False
                continue

            if iri:
                end = line.find('>', i)
                if end < 0:
                    if out is not None:
                        out.append(line[i:])
                    i = n
                    break
                if out is not None:
                    out.append(line[i : end + 1])
                i = end + 1
                iri = False
                continue

            m = _NORMAL_RE.search(line, i)
            if m is None:
                if out is not None:
                    out.append(line[i:])
                i = n
                break

            tok = m.group(0)
            pos = m.start()

            if tok == '#':
                if out is not None:
                    out.append(line[i:])
                i = n
                break
            if tok == '<':
                if out is not None:
                    out.append(line[i : m.end()])
                i = m.end()
                iri = True
                continue
            if tok in ('"', "'", '"""', "'''"):
                if out is not None:
                    out.append(line[i : m.end()])
                i = m.end()
                quote = tok[0]
                triple = len(tok) == 3
                continue

            if pos == 0 or _is_boundary(line[pos - 1]):
                start = m.end()
                sm = _STOP_RE.search(line, start)
                end = sm.start() if sm is not None else n
                while end > start and line[end - 1] == '.':
                    end -= 1
                if end > start:
                    local = line[start:end]
                    if _invalid_pn(local):
                        if out is None:
                            out = [line[:pos]]
                        else:
                            out.append(line[i:pos])
                        out.append('<')
                        out.append(PREFIXES[tok])
                        out.append(local)
                        out.append('>')
                        changed += 1
                        i = end
                        continue

            if out is not None:
                out.append(line[i : m.end()])
            i = m.end()

        yield ''.join(out) if out is not None else line

    print(
        f'IRI normalization: lines={line_no} rewritten={changed}',
        file=sys.stderr,
        flush=True,
    )


class _NormalizedByteStream(io.RawIOBase):
    def __init__(self, line_iter: Iterator[str]) -> None:
        self._iter = line_iter
        self._buf = bytearray()

    def readable(self) -> bool:
        return True

    def readinto(self, b: bytearray | memoryview) -> int:
        want = len(b)
        while len(self._buf) < want:
            try:
                chunk = next(self._iter)
            except StopIteration:
                break
            self._buf.extend(chunk.encode('utf-8'))
        take = min(want, len(self._buf))
        if take == 0:
            return 0
        b[:take] = self._buf[:take]
        del self._buf[:take]
        return take


def _escape(s: str) -> str:
    return s.replace('\\', '\\\\').replace('\n', '\\n').replace('\r', '\\r').replace('\t', '\\t')


def _compact(iri: str) -> str:
    if iri.startswith(R):
        return 'R/' + _escape(iri[len(R) :])
    if iri.startswith(O):
        return 'O/' + _escape(iri[len(O) :])
    if iri.startswith(L):
        return 'L/' + _escape(iri[len(L) :])
    if iri.startswith(W):
        return 'W/' + _escape(iri[len(W) :])
    return _escape(iri)


def _predicate_key(pr: str) -> str | None:
    fixed = FIXED_PREDICATES.get(pr)
    if fixed is not None:
        return fixed
    if pr.startswith(P):
        name = pr[len(P) :]
        if name in FIELDS:
            return name
    elif pr.startswith(LP):
        name = pr[len(LP) :]
        if name in LAWFIELDS:
            return name
    return None


def _write_sorted_unique(rows: Iterable[bytes], output_path: Path, chunk_limit: int = 500_000) -> int:
    """External merge sort with UTF-8 byte ordering and deduplication (LC_ALL=C sort -u)."""
    with tempfile.TemporaryDirectory(prefix='.cpv-sort-', dir=output_path.parent) as tmp_dir:
        tmp_root = Path(tmp_dir)
        chunk_paths: list[Path] = []
        buf: set[bytes] = set()

        def flush() -> None:
            if not buf:
                return
            chunk = tmp_root / f'chunk-{len(chunk_paths):05d}.tsv'
            with chunk.open('wb') as f:
                for row in sorted(buf):
                    f.write(row)
            chunk_paths.append(chunk)
            buf.clear()

        for row in rows:
            buf.add(row)
            if len(buf) >= chunk_limit:
                flush()

        if not chunk_paths:
            ordered = sorted(buf)
            with output_path.open('wb') as dest:
                for row in ordered:
                    dest.write(row)
            return len(ordered)

        flush()
        files = [p.open('rb') for p in chunk_paths]
        unique_count = 0
        try:
            with output_path.open('wb') as dest:
                prev: bytes | None = None
                for row in heapq.merge(*files):
                    if row != prev:
                        dest.write(row)
                        prev = row
                        unique_count += 1
        finally:
            for f in files:
                f.close()
        return unique_count


def project_rdf(source_path: Path, output_path: Path) -> None:
    from pyoxigraph import BlankNode, Literal, RdfFormat, parse

    source_path = Path(source_path)
    output_path = Path(output_path)
    output_path.parent.mkdir(parents=True, exist_ok=True)

    seen = 0
    kept = 0
    bnode_map: dict[str, str] = {}

    def canon_bnode(raw_id: str) -> str:
        mapped = bnode_map.get(raw_id)
        if mapped is None:
            mapped = f'b{len(bnode_map) + 1:09d}'
            bnode_map[raw_id] = mapped
        return mapped

    def iter_rows() -> Iterator[bytes]:
        nonlocal seen, kept
        opener = (
            gzip.open(source_path, 'rt', encoding='utf-8', newline='')
            if source_path.suffix == '.gz'
            else source_path.open('rt', encoding='utf-8', newline='')
        )
        with opener as text_in:
            raw_stream = _NormalizedByteStream(normalize_turtle_lines(text_in))
            buffered = io.BufferedReader(raw_stream, buffer_size=1024 * 1024)
            for stmt in parse(buffered, format=RdfFormat.TURTLE):
                seen += 1
                key = _predicate_key(stmt.predicate.value)
                if key is None:
                    continue
                subj = stmt.subject
                s_blank = isinstance(subj, BlankNode)
                s_val = subj.value
                if not (
                    s_blank
                    or s_val.startswith(R)
                    or s_val.startswith(O)
                    or s_val.startswith(L)
                    or key not in ('@label', '@type')
                ):
                    continue
                s_out = ('B/' + canon_bnode(s_val)) if s_blank else _compact(s_val)
                obj = stmt.object
                if isinstance(obj, Literal):
                    o_out = _escape(obj.value)
                    kind = 'L'
                elif isinstance(obj, BlankNode):
                    o_out = 'B/' + canon_bnode(obj.value)
                    kind = 'U'
                else:
                    o_out = _compact(obj.value)
                    kind = 'U'
                kept += 1
                yield f'{s_out}\t{key}\t{o_out}\t{kind}\n'.encode()

    unique_rows = _write_sorted_unique(iter_rows(), output_path)
    print(
        f'Turtle status=0 statements={seen} selected={kept} unique={unique_rows}',
        file=sys.stderr,
        flush=True,
    )


def main(argv: list[str] | None = None) -> int:
    args = sys.argv[1:] if argv is None else argv
    if len(args) != 2:
        print('Usage: python scripts/project_rdf.py <input.ttl[.gz]> <output.tsv>', file=sys.stderr)
        return 2
    project_rdf(Path(args[0]), Path(args[1]))
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
