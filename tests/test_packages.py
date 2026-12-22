import runpy
import unittest
from pathlib import Path

scripts = Path(__file__).resolve().parents[1] / 'scripts'
setup = runpy.run_path(str(scripts / 'install.py'))
restore = setup['helper']
old, new = restore['VERSION'], setup['NEW']
base = dict.fromkeys(setup['CORE'], old)


class Checks(unittest.TestCase):
    def test_selection(self):
        for extra in ({}, {'nemo-dbg': old}):
            self.assertEqual(set(base | extra), setup['packages'](base | extra))
        self.assertEqual(restore['targets'](base), set())
        self.assertEqual(restore['targets'](base | {'nemo': new}), {'nemo'})

    def test_versions(self):
        for bad in [base | {'nemo': '7.0'}, base | {'libnemo-extension-dev': old}, {}]:
            with self.assertRaises(SystemExit):
                setup['packages'](bad)
        with self.assertRaises(SystemExit):
            restore['targets']({'nemo': '7.0'})

    def test_apt(self):
        for version in [old, new]:
            plan = f'Inst nemo ({version} local-deb [amd64])\nConf nemo ({version} local-deb [amd64])'
            restore['check_plan'](plan, {'nemo'}, version)
            for bad in ['', plan+'\nRemv cinnamon', plan+'\nInst other (1)', plan.replace(version,'7')]:
                with self.assertRaises(SystemExit):
                    restore['check_plan'](bad, {'nemo'}, version)


if __name__ == '__main__':
    unittest.main()
