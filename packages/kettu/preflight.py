"""Local companion. Place beside runtime under <project>/tools/orca-bots/kettu."""
import datetime as dt
import fcntl
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import time

BASE = Path(__file__).resolve().parent
CHECKS = {
    'flow_stems': '*/15 * * * *', 'render_qc': '*/20 * * * *',
    'bgm': '0 * * * *', 'hindsight_sync': '0 */2 * * *',
    'hygiene': '0 9 * * *', 'guanfeng_watch': '0 20 */2 * *',
    'guanfeng_refresh': '0 22 */2 * *', 'out_publish': '*/30 * * * *',
}


def status():
    root = Path.home() / 'Library/Application Support/BotStack/memory'
    summary = json.loads((root / 'last-autosync.json').read_text())
    manifest = json.loads((root / 'manifest.json').read_text())
    total = summary['projects']
    return dict(at=summary['at'], total=total, ok=total-summary['failed'],
                documents=sum(b['status'] == 'active' for b in manifest['blocks'].values()))


def due(name, now):
    minute, hour, day, _, _ = CHECKS[name].split()
    def matches(field, value, start=0):
        if field == '*':
            return True
        if field.startswith('*/'):
            return (value-start) % int(field[2:]) == 0
        return value == int(field)
    return matches(minute, now.minute) and matches(hour, now.hour) and matches(day, now.day, 1)


def save(path, text):
    with tempfile.NamedTemporaryFile(mode='w', dir=path.parent, delete=False) as f:
        f.write(text)
    os.replace(f.name, path)


def tick(name, now, base=BASE, manual=False):
    if name not in CHECKS:
        raise ValueError('Unknown precheck')
    config = base / 'active.json'
    if not config.exists():
        return 'idle'
    row = json.loads(config.read_text()).get(name)
    if not row or (not manual and not due(name, now)):
        return 'idle'
    script = base.parent / 'scripts' / ('precheck_' + name + '.sh')
    if script.is_symlink() or hashlib.sha256(script.read_bytes()).hexdigest() != row['sha256']:
        raise ValueError('Precheck changed')
    state = base / 'state'
    state.mkdir(mode=0o700, exist_ok=True)
    with (state / (name + '.lock')).open('a+') as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            return 'idle'
        claim = state / (name + '.slot')
        slot = now.strftime('%Y%m%d%H%M')
        if claim.exists() and claim.read_text() >= slot:
            return 'idle'
        # Record the slot before running a potentially stateful check. Never retry it.
        save(claim, slot)
        receipt = state / (name + '.json')
        save(receipt, json.dumps({'slot': slot, 'state': 'checking'}))
        result = subprocess.run(['/bin/bash', str(script)], cwd=base.parents[2],
                                capture_output=True, timeout=180 if name == 'hindsight_sync' else 60)
        if result.returncode not in (0, 1) or len(result.stdout) > 256 * 1024:
            raise RuntimeError('Precheck failed or output exceeded budget')
        if result.returncode == 1 and result.stderr.strip():
            raise RuntimeError('Skip with diagnostics needs inspection')
        verdict = 'ready' if result.returncode == 0 else 'skip'
        save(receipt, json.dumps({'slot': slot, 'state': verdict, 'at': int(time.time()),
             'output': result.stdout.decode('utf8') if verdict == 'ready' else ''}, ensure_ascii=False))
        return verdict


def consume(name):
    if name not in CHECKS:
        raise ValueError('Unknown precheck')
    state = BASE / 'state'
    with (state / (name + '.lock')).open('a+') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        receipt = state / (name + '.json')
        row = json.loads(receipt.read_text())
        if row['state'] != 'ready' or not 0 <= time.time() - row['at'] < 600:
            raise RuntimeError('No fresh receipt')
        row['state'] = 'consumed'
        save(receipt, json.dumps(row, ensure_ascii=False))
        print(row['output'])


if __name__ == '__main__':
    os.umask(0o077)
    if sys.argv[1:] == ['status']:
        print(json.dumps(status()))
    elif len(sys.argv) == 3 and sys.argv[1] in ('tick', 'manual'):
        print(tick(sys.argv[2], dt.datetime.now(), manual=sys.argv[1] == 'manual'))
    elif len(sys.argv) == 3 and sys.argv[1] == 'consume':
        consume(sys.argv[2])
    else:
        sys.exit(2)
