import importlib.util
import pathlib
import tempfile
import unittest


path = pathlib.Path('scripts/deployment/release_lock.py')
spec = importlib.util.spec_from_file_location('release_lock', path)
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


class ReleaseLockTest(unittest.TestCase):
    def test_concurrent_and_disabled_deployments_are_rejected(self):
        with tempfile.TemporaryDirectory() as directory:
            lock = pathlib.Path(directory) / 'lock'
            disabled = pathlib.Path(directory) / 'disabled'
            with module.release_lock(lock, disabled):
                with self.assertRaisesRegex(RuntimeError, 'holds the lock'):
                    with module.release_lock(lock, disabled):
                        pass
            disabled.touch()
            with self.assertRaisesRegex(RuntimeError, 'disabled'):
                with module.release_lock(lock, disabled):
                    pass
            disabled.unlink()
            with module.release_lock(lock, disabled):
                pass

    def test_symlink_lock_is_rejected(self):
        with tempfile.TemporaryDirectory() as directory:
            lock = pathlib.Path(directory) / 'lock'
            lock.symlink_to(pathlib.Path(directory) / 'target')
            with self.assertRaises(OSError):
                with module.release_lock(lock, pathlib.Path(directory) / 'disabled'):
                    pass
