"""Append-only checkpoint metadata shared by the episode writer and Kettu."""
import hashlib
import json


def anchor(e):
    data = [e['rev'], e['eventId'], e['decisionId'], e.get('supersedes') or [],
            e.get('rawOwnerQuote') or '', e.get('derivedRule') or '']
    return hashlib.sha256(json.dumps(data, ensure_ascii=False, separators=(',', ':')).encode()).hexdigest()


def require(value):
    if not value:
        raise ValueError('Invalid decision correction')


def replay_history(events):
    rows = [dict(e) for e in events]
    for i, marker in enumerate(rows):
        if 'decisionRepair' not in marker:
            continue
        fix = marker['decisionRepair']
        require(marker['kind'] == 'checkpoint' and marker['expectedRev'] == i
                and marker['rev'] == i+1 and fix['version'] == 1
                and isinstance(fix['operations'], list) and fix['operations'])

        def find(ref):
            require(type(ref['rev']) is int and 0 < ref['rev'] <= i)
            row = rows[ref['rev']-1]
            require(row['kind'] == 'decision' and row['rev'] == ref['rev'] and anchor(row) == ref['sha256'])
            return row

        for op in fix['operations']:
            row = find(op['target'])
            prior = [e for e in rows[:row['rev']-1] if e['kind'] == 'decision']
            name = row['decisionId']
            require(isinstance(name, str) and name)
            if op['kind'] == 'split':
                import re
                raw = row['supersedes']
                require(isinstance(raw, list) and len(raw) == 1 and
                        re.fullmatch(r'D[0-9]+(,D[0-9]+)+', raw[0]))
                ids = raw[0].split(',')
                require(len(set(ids)) == len(ids) and set(ids) <= {e['decisionId'] for e in prior})
                row['supersedes'] = ids
            elif op['kind'] == 'archiveReuse':
                close = find(op['closedBy'])
                alias = name + '-r' + str(row['rev'])
                base = [e for e in prior if e['decisionId'] == name]
                require(len(base) == 1 and any(e['rev'] > base[0]['rev'] and name in (e.get('supersedes') or [])
                                               for e in prior))
                require(close['rev'] > row['rev'] and isinstance(close['supersedes'], list))
                require(not any(e.get('decisionId') == alias or alias in (e.get('supersedes') or []) for e in rows))
                row['decisionId'] = alias
                close['supersedes'] = [*close['supersedes'], alias]
            else:
                raise ValueError('Unsupported decision correction')
    return rows
