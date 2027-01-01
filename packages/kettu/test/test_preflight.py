import datetime as dt
import hashlib
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import preflight as p


class Gate(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory(dir=Path.cwd())
        self.addCleanup(tmp.cleanup)
        self.base = Path(tmp.name) / 'tools/orca-bots/kettu'
        self.base.mkdir(parents=True)
        self.script = self.base.parent / 'scripts/precheck_flow_stems.sh'
        self.script.parent.mkdir()
        self.start = dt.datetime(2027, 1, 1, 9, 15)

    def configure(self, code):
        self.script.write_text('echo synthetic; exit '+str(code))
        self.base.joinpath('active.json').write_text(json.dumps({'flow_stems': {
            'sha256': hashlib.sha256(self.script.read_bytes()).hexdigest()}}))

    def test_once(self):
        self.assertEqual(p.tick('flow_stems', self.start, self.base), 'idle')
        self.configure(0)
        self.assertEqual(p.tick('flow_stems', self.start, self.base), 'ready')
        self.assertEqual(p.tick('flow_stems', self.start, self.base), 'idle')
        with patch.object(p, 'BASE', self.base), patch('builtins.print') as out:
            p.consume('flow_stems')
            out.assert_called_once_with('synthetic\n')
            with self.assertRaises(RuntimeError):
                p.consume('flow_stems')

    def test_skip_and_hash(self):
        self.configure(1)
        self.assertEqual(p.tick('flow_stems', self.start, self.base), 'skip')
        self.script.write_text('exit 0')
        with self.assertRaises(ValueError):
            p.tick('flow_stems', self.start, self.base)

    def test_error(self):
        self.configure(2)
        with self.assertRaises(RuntimeError):
            p.tick('flow_stems', self.start, self.base)

    def test_cron(self):
        for name, count in zip(p.CHECKS, [96,72,24,12,1,1,1,48]):
            start = self.start.replace(hour=0,minute=0)
            self.assertEqual(sum(p.due(name, start+dt.timedelta(minutes=i)) for i in range(1440)),count)
        self.assertFalse(p.due('guanfeng_watch',dt.datetime(2027,1,2,20)))

    def test_stage_private_copy(self):
        from stage import stage
        job = dict(id='sample', bot='example', check='flow_stems')
        self.configure(1)
        project = self.base.parents[2]
        target = project / 'staging'
        stage(project, [job], target)
        self.assertIn(str(project), (target / 'plugin/sh.kettu/main.js').read_text())
        self.assertEqual(json.loads((target / 'proposed.json').read_text()),
                         json.loads((self.base / 'active.json').read_text()))
        self.assertFalse((target / 'active.json').exists())
        with self.assertRaises(ValueError):
            stage(project, [job, job], project / 'bad')
