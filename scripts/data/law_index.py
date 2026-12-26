"""Source-identity law list and explicitly approved URI corrections."""

import re

R = 'http://ds.rois.ac.jp/caselaw/resource/'
P = 'http://ds.rois.ac.jp/caselaw/property/'
L = 'http://lod4all.net/law/resource/'


def law_items(general, core, project):
    general = set(general)
    core = set(core)
    if not core <= general:
        raise ValueError(('core not in general', sorted(core - general)))
    if any(not u.startswith('L/') or len(u) <= 2 for u in general):
        raise ValueError('Invalid source law URI')
    return [dict(project(u), id=u, core=u in core) for u in sorted(general)]


def apply_corrections(db, ledger, raw_sha):
    if (
        set(ledger) != {'raw_sha256', 'corrections'}
        or ledger['raw_sha256'] != raw_sha
        or not isinstance(ledger['corrections'], list)
    ):
        raise ValueError('Correction RAW identity or schema mismatch')
    ids = set()
    targets = set()
    changes = []

    def exists(s, p, o, t):
        return db.execute('SELECT 1 FROM graph WHERE s=? AND p=? AND o=? AND t=?', (s, p, o, t)).fetchone() is not None

    for e in ledger['corrections']:
        if (
            set(e) != {'id', 'operation', 'subject', 'predicate', 'object', 'evidence', 'approval'}
            or not all(isinstance(v, str) and v.strip() for v in e.values())
            or e['id'] in ids
        ):
            raise ValueError('Invalid or duplicate correction')
        ids.add(e['id'])
        s, p, o = e['subject'], e['predicate'], e['object']
        action = e['operation']
        if (
            not s.startswith(R)
            or not re.fullmatch('[DJT][0-9]+', s[len(R) :])
            or p not in (P + 'reflaw', P + 'reflawCore')
            or not o.startswith(L)
            or len(o) <= len(L)
            or action not in ('add', 'remove')
        ):
            raise ValueError('Unsupported correction triple')
        s = 'R/' + s[len(R) :]
        p = p[len(P) :]
        o = 'L/' + o[len(L) :]
        target = (s, p, o, 'U')
        if target in targets:
            raise ValueError('Conflicting correction operations')
        targets.add(target)
        d = 'R/D' + s[3:]
        ident = db.execute("SELECT o FROM graph WHERE s=? AND p='id' AND t='L'", (d,)).fetchall()
        if (
            len(ident) != 1
            or not ident[0][0].isdigit()
            or int(ident[0][0]) != int(d[3:])
            or not exists(d, '@type', 'O/CaseLawDocument', 'U')
            or not exists(d, '@pdf', f'https://www.courts.go.jp/assets/hanrei/hanrei-pdf-{int(d[3:])}.pdf', 'U')
            or not exists(s, 'id', ident[0][0], 'L')
            or not exists(s, '@type', {'D': 'O/CaseLawDocument', 'J': 'O/Judgment', 'T': 'O/Trial'}[s[2]], 'U')
            or not db.execute('SELECT 1 FROM graph WHERE s=? LIMIT 1', (o,)).fetchone()
        ):
            raise ValueError('Unidentified case or law resource')
        if exists(*target) != (action == 'remove'):
            raise ValueError('Correction precondition failed')
        changes.append((action, target))
    with db:
        for action, target in changes:
            if action == 'remove':
                db.execute('DELETE FROM graph WHERE s=? AND p=? AND o=? AND t=?', target)
            else:
                db.execute('INSERT INTO graph VALUES(?,?,?,?)', target)
    return len(changes)
