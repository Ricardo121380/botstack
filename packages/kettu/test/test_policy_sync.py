import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from host import policy_sync as sync


class ScopedUpdate(unittest.TestCase):
    def test_scoped_replacement(self):
        text = '---\ntitle: Policy\n---\n- obsolete statement [policy:123]\n- unrelated content\n'
        new, removed = sync.propose(text, '- New [policy:456]', ['obsolete statement'])
        self.assertIn('unrelated content', new)
        self.assertNotIn('obsolete statement', new)
        self.assertEqual(len(removed), 1)
        for clause in ('obsolete', 'unrelated content', 'missing clause'):
            with self.assertRaises(ValueError):
                sync.propose(text + '- obsolete rule [policy:789]\n', '- New', [clause])

    def test_capture_changes_and_restore_on_failure(self):
        with tempfile.TemporaryDirectory(dir=Path.cwd()) as temp:
            root = Path(temp)
            a, b = root / 'first', root / 'second'
            a.write_bytes(b'old')
            b.write_bytes(b'old')
            edit = [(p, b'old', b'new') for p in (a, b)]
            change = sync.atomic

            def fail(path, data):
                if path == b:
                    raise OSError()
                change(path, data)
            with patch.object(sync, 'atomic', fail), self.assertRaises(OSError):
                sync.commit(edit, root, 'failed')
            self.assertEqual(a.read_bytes(), b'old')
            sync.commit(edit, root, 'success')
            self.assertEqual((root / 'success/0').read_bytes(), b'old')
            self.assertEqual(b.read_bytes(), b'new')
            with self.assertRaises(ValueError):
                sync.commit(edit, root, 'stale')
