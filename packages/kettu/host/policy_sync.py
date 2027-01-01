"""Review and explicitly commit one shared policy fact in the seven Kettu Bot files."""
import argparse
import fcntl
import hashlib
import json
import os
from pathlib import Path
import re
import runpy
import subprocess
import tempfile

BASE = Path(__file__).resolve().parent
CHECK = BASE.parent / 'scripts/model-policy.sh'
STORE = Path.home() / 'Library/Application Support/BotStack/memory'
BOTS = STORE.parents[1] / 'Kettu/memory/bots'


def sha(data):
    return hashlib.sha256(data).hexdigest()


def required(condition, reason):
    if not condition:
        raise ValueError(reason)


def atomic(path, data):
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as fp:
        fp.write(data)
    os.replace(fp.name, path)


def verify(text):
    p = subprocess.run([str(CHECK), 'check', '-'], text=True, input=text,
                       capture_output=True, timeout=15)
    return p.returncode == 0


def body(text):
    parts = text.split('\n---\n', 1)
    required(text.startswith('---\n') and len(parts) == 2, 'Expected a Kettu memory file')
    return parts


def propose(text, line, old):
    header, content = body(text)
    lines = content.splitlines(keepends=True)
    required(line not in content.splitlines(), 'Duplicate rule')
    removed = []
    for needle in old:
        required(len(needle.strip()) >= 8 and '\n' not in needle, 'Use a distinct policy clause')
        matches = [s for s in lines if s.startswith('- ') and '[policy:' in s and needle in s]
        required(len(matches) == 1, 'Expected exactly one matching policy fact per Bot')
        removed.append(matches[0].strip())
        lines.remove(matches[0])
    return header + '\n---\n' + ''.join(lines).rstrip('\n') + '\n' + line + '\n', removed


def commit(changes, root, digest):
    backup = root / digest
    backup.mkdir(mode=0o700, parents=True, exist_ok=False)
    for i, (path, old, _) in enumerate(changes):
        required(not path.is_symlink() and path.read_bytes() == old, 'Changed since preview')
        (backup / str(i)).write_bytes(old)
    (backup / 'paths.json').write_text(json.dumps([str(p) for p, _, _ in changes]))
    applied = []
    try:
        for path, old, new in changes:
            required(path.read_bytes() == old, 'Changed during commit')
            atomic(path, new)
            applied.append((path, old, new))
        required(all(p.read_bytes() == n for p, _, n in applied), 'Readback failed')
    except BaseException:
        for path, old, new in reversed(applied):
            if path.read_bytes() == new:
                atomic(path, old)
        raise


def run(args):
    audit = runpy.run_path(str(BASE / 'inspection.py'))
    if args.check:
        print(audit[args.check]())
        return
    bindings = audit['roles']()
    pointers = json.loads((STORE / 'policy-files.json').read_text())
    index = STORE / 'migration-index.json'
    previous = index.read_bytes()
    baseline = json.loads(previous)
    policy = subprocess.check_output([str(CHECK), 'hash'], text=True).strip()[:12]
    required(re.fullmatch('[a-f0-9]{12}', policy), 'Invalid policy hash')
    changes = []
    if args.append_memory:
        line = args.append_memory.strip().removeprefix('- ').strip()
        required(0 < len(line) <= 1500 and not any(c in line for c in '\n\r\x00')
                 and '[policy:' not in line, 'Expected one new fact without policy marker')
        line = f'- {line} [policy:{policy}]'
        required(verify(line), 'New fact violates workspace policy')
    conflicts = []
    for bot, spec in bindings.items():
        name = pointers[bot]
        required(re.fullmatch(r'[\w-]+\.md', name) and name != 'MEMORY.md', 'Invalid policy file')
        folder = BOTS / bot
        path = folder / name
        required(not folder.is_symlink() and not path.is_symlink() and
                 '](' + name + ')' in (folder / 'MEMORY.md').read_text(), 'Unlinked policy file')
        content = path.read_bytes()
        if args.verify_conflicts:
            if not verify(body(content.decode())[1]):
                conflicts.append(spec['key'])
            continue
        new, removed = propose(content.decode(), line, args.supersede)
        required(verify(body(new)[1]), 'Review remaining conflicts in ' + spec['key'])
        hashes = set(baseline[bot])
        hashes.difference_update(sha(s.encode()) for s in removed)
        hashes.add(sha(line.encode()))
        baseline[bot] = sorted(hashes)
        changes.append((path, content, new.encode()))
    if args.verify_conflicts:
        print(json.dumps(dict(checked=len(bindings), conflicts=conflicts)))
        return int(bool(conflicts))
    changes.append((index, previous, json.dumps(baseline, indent=2).encode()))
    digest = sha(json.dumps([(str(p), sha(a), sha(b)) for p, a, b in changes]).encode())
    if args.apply:
        required(args.apply == digest, 'Preview expired or mismatched')
        commit(changes, STORE.parent / 'backups/policy', digest)
    print(json.dumps(dict(roles=len(bindings), policy=policy, supersededPerBot=len(args.supersede),
                          preview=digest, applied=bool(args.apply))))


if __name__ == '__main__':
    os.umask(0o077)
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument('--check', choices=['automations', 'mirrors'])
    mode.add_argument('--verify-conflicts', action='store_true')
    mode.add_argument('--append-memory')
    parser.add_argument('--supersede', action='append', default=[])
    parser.add_argument('--apply')
    args = parser.parse_args()
    if args.append_memory is not None and not args.append_memory.strip():
        parser.error('Expected a nonempty fact')
    if not args.append_memory and (args.apply or args.supersede):
        parser.error('Missing fact')
    try:
        with (STORE / '.writer.lock').open('a+') as lock:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            raise SystemExit(run(args))
    except (OSError, ValueError, KeyError, subprocess.SubprocessError) as error:
        raise SystemExit(str(error) if isinstance(error, ValueError) else 'Check bindings, files and writer lock')
