"""Generate a host-local plugin and a separate, inactive enrollment proposal."""
import argparse
import hashlib
import json
from pathlib import Path
import re
import subprocess

from preflight import CHECKS


def stage(project, jobs, target, ids=None):
    project = project.resolve(strict=True)
    source = Path(__file__).resolve().parent
    if not jobs or not isinstance(jobs, list):
        raise ValueError('Expected a nonempty job list')
    seen = set()
    hashes = {}
    for job in jobs:
        if set(job) != {'id', 'bot', 'check'} or job['check'] not in CHECKS:
            raise ValueError('Invalid mapping')
        if not all(re.fullmatch(r'[A-Za-z0-9_-]{1,96}', job[k]) for k in ('id', 'bot')):
            raise ValueError('Bad Bot or Routine identifier')
        key = job['check']
        if job['id'] in seen or key in hashes:
            raise ValueError('Duplicate mapping')
        seen.add(job['id'])
        path = project / 'tools/orca-bots/scripts' / ('precheck_' + key + '.sh')
        if path.is_symlink() or project not in path.resolve(strict=True).parents:
            raise ValueError('Unsafe precheck path')
        hashes[key] = {'sha256': hashlib.sha256(path.read_bytes()).hexdigest()}
    owners = {x['bot'] for x in jobs}
    role_ids = owners if ids is None else set(ids)
    if not owners <= role_ids or any(not re.fullmatch(r'[A-Za-z0-9_-]{1,96}', bot) for bot in role_ids):
        raise ValueError('Bad role scope or missing Routine owner')
    site = json.dumps(dict(project=str(project), jobs=jobs, ids=sorted(role_ids)))
    script = (source / 'sh.kettu/main.js').read_text()
    script, matches = re.subn(r'/\* LOCAL_SITE \*/.*', lambda _: site, script)
    if matches != 1:
        raise ValueError('Missing deployment marker')
    subprocess.run(['node', str(source / 'host/pack.mjs'), str(target), '--plugin'], check=True)
    (target / 'plugin/sh.kettu/main.js').write_text(script)
    (target / 'proposed.json').write_text(json.dumps(hashes, indent=2) + '\n')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ('project', 'mapping', 'target'):
        parser.add_argument(name, type=Path)
    parser.add_argument('--roles', type=Path, help='Host roles.json keyed by Kettu Bot ID')
    args = parser.parse_args()
    roles = json.loads(args.roles.read_text()) if args.roles else None
    stage(args.project, json.loads(args.mapping.read_text()), args.target, roles)
