import hashlib
import importlib.util
import pathlib
import tempfile
import unittest


spec = importlib.util.spec_from_file_location('backup_integrity', 'scripts/deployment/backup_integrity.py')
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


class BackupIntegrityTest(unittest.TestCase):
    def test_backup_requires_both_unchanged_regular_files(self):
        with tempfile.TemporaryDirectory() as directory:
            root = pathlib.Path(directory)
            files = {'database.dump': b'synthetic database', 'private-storage.tar': b'synthetic files'}
            checksums = {name: hashlib.sha256(data).hexdigest() for name, data in files.items()}
            for name, data in files.items():
                (root / name).write_bytes(data)
            module.verify_backup(root, checksums)
            with self.assertRaises(ValueError):
                module.verify_backup(root, {'database.dump': checksums['database.dump']})
            (root / 'database.dump').write_bytes(b'tampered')
            with self.assertRaisesRegex(ValueError, 'checksum mismatch'):
                module.verify_backup(root, checksums)
            (root / 'database.dump').unlink()
            (root / 'database.dump').symlink_to(root / 'private-storage.tar')
            with self.assertRaises(OSError):
                module.verify_backup(root, checksums)
