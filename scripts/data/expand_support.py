"""Build the single index directly from a strict source projection.
Usage: python scripts/expand-support.py GRAPH.tsv ONTOLOGY.tsv NAMES.tsv DBPEDIA.tsv OUTPUT WORK.sqlite CORRECTIONS RAW_SHA256
The BY-SA dataset is independent of the CC BY index. Original documents are untouched.
"""

import json
import re
import sqlite3
import sys
import sys as _sys
from collections import Counter, defaultdict
from functools import lru_cache
from pathlib import Path
from pathlib import Path as _Path
from urllib.parse import quote, unquote

if str(_Path(__file__).resolve().parent) not in _sys.path:
    _sys.path.insert(0, str(_Path(__file__).resolve().parent))
from index_json import write_gzip
from law_index import apply_corrections, law_items

URL = re.compile(r'https://www\.courts\.go\.jp/assets/hanrei/hanrei-pdf-([0-9]+)\.pdf\Z')
LAW_ID = re.compile(r'[0-9]{3}(?:[A-Z]{2}[0-9]{10}|CONSTITUTION)\Z')
ESC = {'n': '\n', 'r': '\r', 't': '\t', '\\': '\\'}
DETAIL_CATEGORIES = [
    ('O/最高裁判例', 2),
    ('O/高裁判例', 3),
    ('O/知財高裁裁判例', 8),
    ('O/知的財産裁判例', 7),
    ('O/行政事件裁判例', 5),
    ('O/労働事件裁判例', 6),
    ('O/下級裁裁判例', 4),
]
DETAIL_CATEGORY_MAP = dict(DETAIL_CATEGORIES)


def detail_section(categories):
    cats = set(categories)
    unknown = cats - DETAIL_CATEGORY_MAP.keys()
    if unknown:
        raise ValueError(('unknown caselawcategory', sorted(unknown)))
    if not cats:
        raise ValueError('missing caselawcategory')
    for uri, num in DETAIL_CATEGORIES:
        if uri in cats:
            return num
    raise ValueError(('unresolved caselawcategory', sorted(cats)))


def rows(path):
    with open(path, encoding='utf-8') as f:
        for line in f:
            fields = line.rstrip('\n').split('\t')
            if len(fields) != 4:
                raise ValueError(('bad projection row', line[:120]))
            yield tuple(re.sub(r'\\([nrt\\])', lambda m: ESC[m[1]], x) for x in fields)


def wikipedia_url(uri):
    if not uri.startswith('W/') or len(uri) <= 2:
        return None
    return 'https://ja.wikipedia.org/wiki/' + quote(unquote(uri[2:]), safe='')


def dbpedia_url(uri):
    if not uri.startswith('W/') or len(uri) <= 2:
        return None
    return 'http://ja.dbpedia.org/resource/' + quote(unquote(uri[2:]), safe='')


def wiki_label(uri):
    if not uri.startswith('W/') or len(uri) <= 2:
        return None
    return unquote(uri[2:]).replace('_', ' ')


def build_law_links(dbpedia_path):
    result = {}
    for s, p, o, t in rows(dbpedia_path):
        if not s.startswith('L/') or '_' in s[2:] or p != '@sameAs' or t != 'U':
            continue
        wiki = wikipedia_url(o)
        if not wiki:
            continue
        law_id = s[2:]
        entry = {'label': wiki_label(o), 'url': wiki, 'dbpedia': dbpedia_url(o)}
        if law_id in result and result[law_id] != entry:
            raise ValueError(('conflicting law link', law_id, result[law_id], entry))
        result[law_id] = entry
    return {k: result[k] for k in sorted(result)}


def build_names(sources, trial_cases, case_numbers, names, related=None):
    related = related or {}
    reverse = defaultdict(set)
    for case, numbers in case_numbers.items():
        for n in numbers:
            reverse[n].add(case)
    result = {}
    stats = Counter()
    for id, cases in trial_cases.items():
        if id not in sources or len(cases) != 1:
            if any(n in names or n in related for c in cases for n in case_numbers.get(c, ())):
                stats['ambiguous_trial'] += 1
            continue
        case = cases[0]
        numbers = case_numbers.get(case, ())
        if len(numbers) != 1:
            if any(n in names or n in related for n in numbers):
                stats['ambiguous_case_number'] += 1
            continue
        n = numbers[0]
        if n not in names and n not in related:
            continue
        if len(reverse[n]) != 1:
            stats['ambiguous_across_cases'] += 1
            continue
        if not n.startswith('R/C'):
            raise ValueError(('invalid case number', n))
        row = {'source': sources[id], 'number': n[2:]}
        if names.get(n):
            row['names'] = names[n]
        if related.get(n):
            row['related'] = related[n]
        if 'names' in row or 'related' in row:
            result[id] = row
            stats['matched'] += 1
    stats['source_numbers'] = len(names)
    stats['source_related_numbers'] = len(related)
    stats['matched_numbers'] = len({r['number'] for r in result.values()})
    stats['joined_cases'] = len(result)
    stats['joined_name_cases'] = sum('names' in r for r in result.values())
    stats['joined_related_cases'] = sum('related' in r for r in result.values())
    return result, dict(stats)


def issue_outcome(values, texts, sources):
    if len(values) != 1 or len(texts) != 1:
        return []
    return [
        '結論（機械推定・正確性未確認）: '
        + values[0]
        + (' / 根拠区分: ' + ' / '.join(sources) if sources else '')
        + '\n根拠文: '
        + texts[0]
    ]


class Graph:
    def __init__(self, db, paths):
        self.db = sqlite3.connect(db)
        self.db.execute('PRAGMA journal_mode=OFF')
        self.db.execute('PRAGMA synchronous=OFF')
        self.db.execute('PRAGMA cache_size=-150000')
        self.db.execute('PRAGMA temp_store=FILE')
        self.db.execute('CREATE TABLE graph(s TEXT,p TEXT,o TEXT,t TEXT,PRIMARY KEY(s,p,o,t)) WITHOUT ROWID')
        for path in paths:
            batch = []
            count = 0
            for r in rows(path):
                batch.append(r)
                count += 1
                if len(batch) >= 20000:
                    self.db.executemany('INSERT OR IGNORE INTO graph VALUES(?,?,?,?)', batch)
                    batch = []
            if batch:
                self.db.executemany('INSERT OR IGNORE INTO graph VALUES(?,?,?,?)', batch)
            self.db.commit()
            print('loaded', path, count, flush=True)

    @lru_cache(maxsize=60000)  # noqa: B019
    def props(self, s):
        result = defaultdict(list)
        for p, o, t in self.db.execute('SELECT p,o,t FROM graph WHERE s=?', (s,)):
            result[p].append((o, t))
        return result

    def vals(self, s, p, kind=None):
        return [o for o, t in self.props(s).get(p, []) if kind is None or kind == t]

    def label(self, s):
        if s.startswith('B/'):
            return ''
        labels = self.vals(s, '@label', 'L')
        return (
            ' / '.join(sorted(set(labels)))
            if labels
            else (s[2:] if s[:2] in ('R/', 'O/', 'L/', 'W/') else s.rsplit('/', 1)[-1])
        )

    def labels(self, s, p):
        return sorted(
            set(
                o if t == 'L' else self.label(o)
                for o, t in self.props(s).get(p, [])
                if t == 'L' or not o.startswith('B/')
            )
        )

    def selected(self, fields):
        sql = 'SELECT s,p,o,t FROM graph WHERE p IN (' + ','.join('?' * len(fields)) + ')'
        return self.db.execute(sql, fields)


def build(graph_path, ontology_path, names_path, dbpedia_path, out, db, corrections, raw_sha):
    graph = Graph(db, [graph_path, ontology_path])
    v = graph.vals
    label = graph.label
    labels = graph.labels
    print('applied corrections', apply_corrections(graph.db, json.loads(corrections.read_text()), raw_sha), flush=True)
    out.mkdir(parents=True, exist_ok=True)
    (out / 'names').mkdir(exist_ok=True)
    sources = {}
    docids = {}
    by_subject = {}
    trial_cases = {}
    case_numbers = defaultdict(list)
    for s, p, o, t in graph.selected(['@pdf', 'casenumber']):
        if p == 'casenumber' and t == 'U':
            case_numbers[s].append(o)
        elif t == 'U' and (m := URL.fullmatch(o)) and re.fullmatch(r'R/D\d+', s):
            id = m[1]
            if id in sources:
                raise ValueError(('duplicate PDF', id))
            sources[id] = o
            docids[id] = s
    if len(sources) != 67825:
        raise ValueError(('unexpected source count', len(sources)))
    peers = {}
    case_docs = defaultdict(set)
    for id, d in docids.items():
        peers[id] = {'D': d}
        by_subject[d] = id
        ids = v(d, 'id', 'L')
        if len(ids) != 1 or int(ids[0]) != int(id) or 'O/CaseLawDocument' not in v(d, '@type', 'U'):
            raise ValueError(('invalid document identity', id, d, ids))
        for kind, typ in [('T', 'Trial'), ('J', 'Judgment')]:
            s = 'R/' + kind + d[3:]
            if v(s, 'id', 'L') == ids and 'O/' + typ in v(s, '@type', 'U'):
                peers[id][kind] = s
                by_subject[s] = id
        t = peers[id].get('T', '')
        cases = v(t, 'case', 'U')
        trial_cases[id] = cases
        for c in cases:
            case_docs[c].add(id)
    # Separate caseinfo and DBpedia law-link projections. Names/links only; no article body/intro retained.
    name_nodes = defaultdict(lambda: defaultdict(set))
    for s, p, o, t in rows(names_path):
        if p == 'popularname' and t == 'L':
            name_nodes[s]['names'].add(o)
        if p == '@sameAs' and t == 'U' and wikipedia_url(o):
            name_nodes[s]['links'].add(o)
        if p == '@seeAlso' and t == 'U' and wikipedia_url(o):
            name_nodes[s]['related'].add(o)
    names = {}
    related_articles = {}
    for s, x in name_nodes.items():
        if x['names']:
            links = sorted(x['links'])
            items = []
            for name in sorted(x['names']):
                item = {'label': name}
                matched = [u for u in links if wiki_label(u) == name]
                pick = matched[0] if len(matched) == 1 else (links[0] if len(links) == 1 else None)
                if pick:
                    item['url'] = wikipedia_url(pick)
                    item['dbpedia'] = dbpedia_url(pick)
                items.append(item)
            names[s] = items
        if x['related']:
            related_articles[s] = [
                {'label': wiki_label(u), 'url': wikipedia_url(u), 'dbpedia': dbpedia_url(u)}
                for u in sorted(x['related'], key=lambda u: (wiki_label(u), u))
            ]
    aliases, names_stats = build_names(sources, trial_cases, case_numbers, names, related_articles)
    (out / 'names' / 'cases.json').write_text(
        json.dumps(aliases, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8', newline='\n'
    )
    law_links = build_law_links(dbpedia_path)
    write_gzip(out / 'names' / 'laws.json.gz', law_links)
    names_stats['law_links'] = len(law_links)
    print('identity and aliases', len(sources), len(peers), len(case_numbers), names_stats, flush=True)

    def resolve(u):
        if u in by_subject:
            return by_subject[u]
        ids = case_docs.get(u, set())
        return next(iter(ids)) if len(ids) == 1 else None

    def related(u, note=None):
        id = resolve(u)
        item = {'label': label(docids[id]), 'url': sources[id]} if id else {'label': label(u)}
        return add_note(item, ' / '.join(x for x in (note, '裁判例 ' + id if id else None) if x))

    def add_note(item, note):
        if note:
            item['note'] = ' / '.join(x for x in [item.get('note'), note] if x)
        return item

    def law(u):
        titles = v(u, 'historicalTitle', 'L')
        name = ' / '.join(titles) if titles else label(u)
        lawid = u[2:].split('_', 1)[0] if u.startswith('L/') else ''
        parent = 'L/' + lawid
        parts = []
        for key, n in [('caption', '現行見出し'), ('commonCaption', '現行共通見出し'), ('clauseStatus', '現行状態')]:
            parts.extend(n + ': ' + x for x in labels(u, key))
        for key, n in [
            ('lawNum', '法令番号'),
            ('lawType', '法令種別'),
            ('lawTitle', '法令題名'),
            ('promulgationDate', '公布日'),
            ('lastAmendmentDate', '最終改正施行日（法令全体）'),
            ('repealedDate', '廃止日'),
            ('repealKind', '廃止・失効'),
            ('repealedBy', '廃止法令番号'),
            ('succeededBy', '後継法令'),
            ('supersededDate', '新法への切替日'),
        ]:
            parts.extend(n + ': ' + x for x in labels(parent, key))
        if '1' in v(parent, 'del_flg'):
            parts.append('廃止法令')
        entry = {'label': name}
        if parts:
            entry['note'] = ' / '.join(dict.fromkeys(parts))
        if LAW_ID.fullmatch(lawid):
            entry['url'] = 'https://laws.e-gov.go.jp/law/' + lawid
        return entry

    def plain_items(subjects, p, prefix=''):
        return [{'label': prefix + x} for x in sorted({x for s in subjects for x in labels(s, p) if x})]

    def strings(subjects, p):
        return sorted({x for s in subjects for x in labels(s, p) if x})

    def uris(subjects, p):
        return sorted({x for s in subjects for x in v(s, p, 'U')})

    def value_items(subjects, fields):
        return [e for p, title in fields for e in plain_items(subjects, p, title + ': ')]

    # Recreate the original base categories from the same verified graph, not an older index.
    # Preserve their former ordering and values; laws use exact URI identity instead.
    citing = defaultdict(set)
    for id, d in docids.items():
        for u in v(d, 'citedcaselaw', 'U'):
            target = by_subject.get(u)
            if target and target != id:
                citing[target].add(d)

    def base_link(u):
        target = by_subject.get(u)
        if target:
            return {'label': label(docids[target]), 'url': sources[target], 'note': '裁判例 ' + target}

    def base_related(u):
        return base_link(u) or {'label': label(u)}

    def base_items(s, p):
        return [{'label': o if t == 'L' else label(o)} for o, t in graph.props(s).get(p, [])]

    def general_law(u):
        entry = law(u)
        details = entry.pop('note', '')
        name = entry['label']
        parent = u.split('_', 1)[0]
        old_notes = [x for key in ('caption', 'commonCaption', 'clauseStatus') for x in sorted(set(v(u, key)))]
        if '1' in v(parent, 'del_flg'):
            old_notes.append('廃止法令')
        note = ' / '.join(dict.fromkeys(old_notes))
        combined = ' / '.join(x for x in (note, details) if x)
        if combined:
            entry['note'] = combined
        if (v(u, 'historicalTitle', 'L') or v(u, '@label', 'L')) and ' / ' not in name:
            entry['match'] = name
        return entry

    stats = Counter()
    coverage = Counter()
    old_ids = set()
    raw_size = 0
    missing = Counter()
    examples = {}
    detail_counts = Counter()
    buckets = defaultdict(list)
    for id in sorted(sources, key=int):
        buckets[id.zfill(2)[-2:]].append(id)
    for shard_id in sorted(buckets):
        shard = {}
        for id in buckets[shard_id]:
            old_ids.add(id)
            d = docids[id]
            t = peers[id].get('T', '')
            j = peers[id].get('J', '')
            subjects = [d, t, j]
            detail_num = detail_section(v(d, 'caselawcategory', 'U'))
            detail_counts[detail_num] += 1
            groups = []
            by_title = {}
            record = {'source': sources[id], 'detail': detail_num, 'groups': groups}
            shard[id] = record

            def group(title, entries, groups=groups, by_title=by_title):
                entries = [e for e in entries if e.get('label', '').strip()]
                unique = {json.dumps(e, ensure_ascii=False, sort_keys=True): e for e in entries}
                if not unique:
                    return
                if title in by_title:
                    target = by_title[title]['items']
                    known = {json.dumps(e, ensure_ascii=False, sort_keys=True) for e in target}
                    target.extend(e for k, e in unique.items() if k not in known)
                else:
                    g = {'title': title, 'items': list(unique.values())}
                    groups.append(g)
                    by_title[title] = g

            group(
                '事件情報',
                [
                    {'label': name + ': ' + e['label']}
                    for s, p, name in [
                        (t, 'caseno', '事件番号'),
                        (t, 'casename', '事件名'),
                        (t, 'court', '裁判所'),
                        (j, 'judgmentdate', '裁判年月日'),
                        (t, '口頭弁論終結日', '口頭弁論終結日'),
                        (j, '裁判種別', '裁判種別'),
                        (j, 'disposition_meta', '裁判結果'),
                        (j, 'judgment_result', '判決結果'),
                        (t, '原審裁判所名', '原審裁判所'),
                        (t, '原審事件番号', '原審事件番号'),
                        (t, '原審裁判年月日', '原審年月日'),
                    ]
                    for e in base_items(s, p)
                ],
            )
            for p, title in [
                ('判示事項', '判示事項'),
                ('裁判要旨', '裁判要旨'),
                ('参照法条', '参照法条（裁判所メタデータ）'),
            ]:
                group(title, base_items(j, p))
            group('参照法令', law_items(uris(subjects, 'reflaw'), uris(subjects, 'reflawCore'), general_law))
            # Emit 判例 groups in exact user-approved display order.
            group('同じ判例（重複掲載）', [related(u) for u in uris(subjects, 'sameJudgmentAs') if resolve(u) != id])
            group('原審判例（直接）', [base_related(u) for u in v(t, '原審判例', 'U')])
            group('上訴審判例（直接）', [base_related(u) for u in v(t, '上訴審判例', 'U')])
            group('引用判例（照合済み）', [x for u in v(d, 'citedcaselaw', 'U') if (x := base_link(u))])
            for e in by_title.get('引用判例（照合済み）', {}).get('items', []):
                m = URL.fullmatch(e.get('url', ''))
                if m:
                    target = peers[m[1]].get('T', '')
                    ns = v(target, 'caseno', 'L')
                    if len(ns) == 1 and len(ns[0]) >= 6:
                        e['match'] = ns[0]
            group('被引用判例（照合済み）', [x for u in sorted(citing[id]) if (x := base_link(u))])
            group(
                '不服申立ての対象判例', [related(u) for u in uris(subjects, '不服申立ての対象判例') if resolve(u) != id]
            )
            group('不服申立ての判例', [related(u) for u in uris(subjects, '不服申立ての判例') if resolve(u) != id])
            group('判例変更（変更した先例・機械抽出）', [related(u) for u in uris(subjects, 'overrules')])
            group('判例変更（後の変更判例・機械抽出）', [related(u) for u in uris(subjects, 'overruledBy')])
            group('判例変更（対象事件・機械抽出）', [related(u) for u in uris(subjects, 'overrulesCase')])
            change = []
            for u in uris(subjects, 'precedentChange'):
                for x in labels(u, 'statement'):
                    change.append({'label': x, 'anchor': {'property': 'statement', 'text': x}})
            for s in subjects:
                for x in v(s, 'precedentChange', 'L'):
                    change.append({'label': x, 'anchor': {'property': 'precedentChange', 'text': x}})
            group('判例変更（該当文・機械抽出）', change)
            group('参照事件（抽出）', [base_related(u) for u in v(d, 'refcase', 'U')])
            group('参照判例集（抽出）', plain_items(subjects, 'refreporter'))
            group('類似判例（機械推定）', [x for u in v(d, 'similarTo', 'U') if (x := base_link(u))])
            for p in ['論点キーワード', '事案キーワード']:
                group(
                    p,
                    [
                        {'label': e['label'], 'match': e['label']}
                        for e in base_items(d, p)
                        if e['label'] and ' / ' not in e['label']
                    ],
                )
            group(
                '事件情報',
                value_items(
                    subjects,
                    [
                        ('部名', '部名'),
                        ('判例集等巻・号・頁', '判例集掲載'),
                        ('高裁判例集登載巻・号・頁', '高裁判例集掲載'),
                        ('原審結果', '原審結果'),
                        ('上告提起等の有無', '上告提起等'),
                        ('上告審の結果', '上告審結果'),
                        ('分野', '分野'),
                        ('事件種類', '事件種類'),
                        ('事件種別', '事件種別'),
                        ('訴訟類型', '訴訟類型'),
                    ],
                ),
            )
            cls_fields = [('instance', '審級'), ('procedure', '手続'), ('caseType', '事件の種類')]
            if not strings(subjects, '裁判種別'):
                cls_fields.append(('judgmentType', '裁判の種類'))
            if not [x for x in strings(subjects, 'disposition_meta') if x != 'その他']:
                cls_fields.append(('disposition', '裁判の結果'))
            cls_fields.extend(
                [
                    ('legalfield', '分野（人手）'),
                    ('legalfieldByRule', '分野（規則）'),
                    ('legalfieldByTopic', '分野（トピック）'),
                ]
            )
            group('事件の分類（機械推定を含む）', value_items(subjects, cls_fields))
            group('判示事項の要旨', plain_items(subjects, '判示事項の要旨'))
            group('主な争点（裁判所メタデータ）', plain_items(subjects, '主な争点'))
            group(
                '法的論点・トピック（機械分類）',
                value_items(
                    subjects,
                    [
                        ('legalIssue', '法的論点（強）'),
                        ('legalIssueCandidate', '法的論点候補'),
                        ('topicCore', 'トピック（強・中）'),
                        ('topic', 'トピック'),
                    ],
                ),
            )
            # Explicit relation nodes preserve issue boundaries. No independent conclusion without source evidence.
            issue_entries = []
            for u in uris(subjects, 'issue'):
                no = ' / '.join(labels(u, 'issueNo'))
                issue_name = ' / '.join(labels(u, 'issueName'))
                issue_type = ' / '.join(labels(u, 'issueType'))
                issue_norm = ' / '.join(labels(u, 'issueNorm'))
                issue_reason = ' / '.join(labels(u, 'issueReason'))
                issue_reason_source = ' / '.join(labels(u, 'issueReasonSource'))
                issue_favors = ' / '.join(labels(u, 'issueFavors'))
                text = ' / '.join(labels(u, 'issueText'))
                head = ' / '.join(labels(u, 'issueHeadnote'))
                start = labels(u, 'judgmentStart')
                outcome_text = labels(u, 'issueOutcomeText')
                detail = []
                if head:
                    detail.append('対応判示事項（機械対応）: ' + head)
                if issue_name:
                    detail.append('争点の名前: ' + issue_name)
                if issue_type:
                    detail.append('争点の型: ' + issue_type)
                if text:
                    detail.append('争点の文: ' + text)
                if start:
                    detail.append('判断開始文: ' + ' / '.join(start))
                if start and len(start) == 1:
                    judged = labels(u, 'judged')
                    if judged == ['true']:
                        detail.append('判断箇所あり（機械推定）')
                if issue_norm:
                    detail.append('争点の規範: ' + issue_norm)
                detail.extend(issue_outcome(labels(u, 'issueOutcome'), outcome_text, labels(u, 'issueOutcomeSource')))
                if outcome_text and not issue_outcome(
                    labels(u, 'issueOutcome'), outcome_text, labels(u, 'issueOutcomeSource')
                ):
                    detail.append('結論の文（機械抽出）: ' + ' / '.join(outcome_text))
                if issue_reason:
                    detail.append('争点の結論の理由: ' + issue_reason)
                if issue_reason_source:
                    detail.append('理由の出どころ: ' + issue_reason_source)
                if issue_favors:
                    detail.append('結論が有利な側: ' + issue_favors)
                terms = labels(u, 'issueTerm')
                if terms:
                    detail.append('特徴語: ' + '・'.join(terms))
                clauses = labels(u, 'issueClause')
                if clauses:
                    detail.append('関連法条: ' + '・'.join(clauses))
                if not detail:
                    missing['issue_without_reading_evidence'] += 1
                    continue
                item = {'label': '争点' + (' ' + no if no else ''), 'note': '\n'.join(detail)}
                if len(start) == 1:
                    item['anchor'] = {'property': 'judgmentStart', 'text': start[0]}
                elif len(outcome_text) == 1:
                    item['anchor'] = {'property': 'issueOutcomeText', 'text': outcome_text[0]}
                issue_entries.append(item)
            group('争点・判断（機械抽出）', issue_entries)
            group(
                '争点別参照法条',
                [law(u) for u in sorted({x for n in uris(subjects, 'issue') for x in v(n, 'issueClause', 'U')})],
            )
            # Judges and opinions retain association without creating a parties/counsel index.
            judges = []
            for u in uris(subjects, 'judge'):
                names = labels(u, 'person') if u.startswith('B/') or v(u, 'person') else [label(u)]
                roles = labels(u, 'role')
                for name in names:
                    if name:
                        judges.append(add_note({'label': name}, ' / '.join(roles)))
            group('裁判官（機械抽出）', judges)
            opinions = []
            for u in uris(subjects, 'separateOpinion'):
                kind = labels(u, 'opinionKind')
                author = labels(u, 'author')
                concur = labels(u, 'concurredBy')
                if kind or author or concur:
                    opinions.append(
                        add_note(
                            {'label': ' / '.join(kind) or '個別意見'},
                            ' / '.join(
                                x
                                for x in [
                                    ('作成者: ' + '・'.join(author)) if author else '',
                                    ('同調者: ' + '・'.join(concur)) if concur else '',
                                ]
                                if x
                            ),
                        )
                    )
            group('個別意見（機械抽出）', opinions)
            # Similarity details are from a relation node, associated by exact target document.
            similar = defaultdict(list)
            for u in uris(subjects, 'similar'):
                targets = v(u, 'similarDocument', 'U')
                if len(targets) != 1 or not (target := resolve(targets[0])):
                    missing['similar_detail_target'] += 1
                    continue
                rank = labels(u, 'rank')
                score = labels(u, 'similarity')
                info = []
                for name, vs in [
                    ('順位', rank),
                    ('類似度（同一判例内の候補間のみ比較）', score),
                    ('共通参照法令', labels(u, 'sharedRefLaw')),
                    ('共通引用判例', labels(u, 'sharedCitedCaseLaw')),
                    ('共通キーワード', labels(u, 'sharedKeyword')),
                ]:
                    if vs:
                        info.append(name + ': ' + '・'.join(vs))
                similar[target].append(
                    (int(rank[0]) if len(rank) == 1 and rank[0].isdigit() else 999, ' / '.join(info))
                )
            existing = by_title.get('類似判例（機械推定）', {}).get('items', [])
            ranks = {}
            for e in existing:
                m = URL.fullmatch(e.get('url', ''))
                if m and len(similar.get(m[1], [])) == 1:
                    rank, detail = similar[m[1]][0]
                    add_note(e, detail)
                    ranks[e['url']] = rank
                    stats['similar_details'] += 1
                else:
                    missing['similar_detail_missing'] += 1
            existing.sort(key=lambda e: (ranks.get(e.get('url'), 999), e['label']))
            # Restrict related terms to the source's selected legal issue keywords; no global personal/party terms.
            term_entries = []
            for u in uris(subjects, '論点キーワード'):
                attrs = []
                for p, n in [('@broader', '上位語'), ('@related', '関連語'), ('@altLabel', '別名')]:
                    vs = labels(u, p)
                    if vs:
                        attrs.append(n + ': ' + '・'.join(vs))
                if attrs:
                    term_entries.append({'label': label(u), 'note': ' / '.join(attrs)})
            group('関連用語（論点キーワード）', term_entries)
            # Case-level sentencing summaries, and per judgment node without identity or defendant labels.
            criminal = value_items(
                subjects,
                [
                    ('crimeName', '罪名'),
                    ('sentenceKind', '量刑の種類'),
                    ('sentenceMonths', '刑期（月・複数被告人の場合は最長）'),
                    ('sentenceStatus', '量刑の確定状況（収録時）'),
                    ('fineYen', '罰金・科料（円）'),
                    ('requestedMonths', '求刑（月）'),
                ],
            )
            for idx, u in enumerate(uris(subjects, 'judgment'), 1):
                values = []
                for p, n in [
                    ('verdict', '判断'),
                    ('suspendedMonths', '執行猶予（月）'),
                    ('pretrialDays', '未決勾留算入（日）'),
                    ('ancillaryDisposition', '付随処分'),
                ]:
                    vs = labels(u, p)
                    if vs:
                        values.append(n + ': ' + '・'.join(vs))
                for q in v(u, 'punishment', 'U'):
                    typ = labels(q, '@type')
                    parts = []
                    if typ:
                        parts.append('・'.join(typ))
                    for p, n in [('termMonths', '刑期（月）'), ('termDays', '刑期（日）')]:
                        vs = labels(q, p)
                        if vs:
                            parts.append(n + ': ' + '・'.join(vs))
                    for a in v(q, 'amount', 'U'):
                        vs = labels(a, '@amount')
                        if vs:
                            parts.append('金額（円）: ' + '・'.join(vs))
                    if parts:
                        values.append(' / '.join(parts))
                if values:
                    criminal.append(
                        {'label': f'判断・刑罰 {idx}（原典の関係ノード、被告人名非収録）', 'note': '\n'.join(values)}
                    )
            # Source excerpts are useful; no generated party identity information is added.
            criminal.extend(plain_items(subjects, 'sentenceRequest', '求刑の記載: '))
            criminal.extend(related(u, '刑のある原審（機械抽出）') for u in uris(subjects, 'sentenceIn'))
            group('刑事・量刑（機械抽出）', criminal)
            group('罰条（抽出）', [law(u) for u in uris(subjects, 'penalProvision')])
            group('罰条（罪名から推定）', [law(u) for u in uris(subjects, 'penalProvisionByName')])
            patents = value_items(subjects, [('権利種別', '権利種別'), ('発明等の名称等', '発明等の名称')])
            for u in uris(subjects, 'refpatent'):
                numbers = labels(u, '@identifier')
                titles = labels(u, '@title')
                patents.append(add_note({'label': ' / '.join(numbers) or label(u)}, ' / '.join(titles)))
            group('特許情報', patents)
            quality = value_items(
                subjects,
                [
                    ('pdfImagePages', '画像のみのページ数'),
                    ('pdfOcrPages', 'OCRページ数'),
                    ('pdfTextExtraction', '原典の抽出方式'),
                    ('pdfDefect', 'PDF化の誤り'),
                    ('pdfFeature', 'PDFの特徴'),
                ],
            )
            for u in uris(subjects, 'pdfDefectDetail'):
                typ = labels(u, 'defectType')
                counts = labels(u, 'defectCount')
                examples_text = labels(u, 'defectExample')
                if typ or counts or examples_text:
                    e = add_note(
                        {'label': ' / '.join(typ) or 'PDF化の誤り'},
                        ' / '.join(
                            x
                            for x in [
                                ('箇所数: ' + '・'.join(counts)) if counts else '',
                                ('実例: ' + '・'.join(examples_text)) if examples_text else '',
                            ]
                            if x
                        ),
                    )
                    if len(examples_text) == 1:
                        e['anchor'] = {'property': 'defectExample', 'text': examples_text[0]}
                    quality.append(e)
            group('PDF品質（知識グラフ）', quality)
            # Preserve original data and meaningful detail fields. Remove exact duplicate match keys pointing to same URL only.
            for g in groups:
                coverage[g['title']] += 1
                stats[g['title']] += len(g['items'])
                for e in g['items']:
                    if e.get('url', '').startswith('https://www.courts.go.jp/'):
                        target = URL.fullmatch(e['url'])
                        if not target or target[1] not in sources:
                            raise ValueError(('bad link', id, e))
                if g['title'] not in examples:
                    examples[g['title']] = id
        raw_size += write_gzip(out / (shard_id + '.json.gz'), shard)
        print('shard', shard_id, 'cases', len(old_ids), 'size', raw_size, flush=True)
    if old_ids != set(sources):
        raise ValueError(('ID difference', len(old_ids), len(sources)))
    print('detail_counts', dict(sorted(detail_counts.items())), flush=True)
    summary = {
        'cases': len(old_ids),
        'groups': {k: {'cases': coverage[k], 'items': stats[k], 'example': examples[k]} for k in sorted(coverage)},
        'total_items': sum(stats[k] for k in coverage),
        'similar_details': stats['similar_details'],
        'unresolved': dict(missing),
        'names': names_stats,
        'raw_size': raw_size,
        'compressed_size': sum(p.stat().st_size for p in out.glob('*.json.gz')),
    }
    (out / 'index-summary.json').write_text(
        json.dumps(summary, ensure_ascii=False, indent=2) + '\n', encoding='utf-8', newline='\n'
    )
    print(json.dumps(summary, ensure_ascii=False, indent=2), flush=True)


if __name__ == '__main__':
    if len(sys.argv) != 9:
        raise SystemExit(__doc__)
    build(*map(Path, sys.argv[1:-1]), sys.argv[-1])
