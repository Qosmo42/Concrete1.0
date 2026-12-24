import json
import os
import runpy
import unittest
from types import SimpleNamespace
from unittest.mock import patch


class DatabaseGuardTest(unittest.TestCase):
    def run_guard(self, changes=None, identity_changes=None):
        environment = {
            'APP_ENV': 'testing', 'DB_CONNECTION': 'pgsql', 'DB_HOST': '127.0.0.1',
            'DB_PORT': '5432', 'DB_DATABASE': 'plai_collectiva_test',
            'DB_USERNAME': 'collectiva_test', 'DB_URL': '',
        }
        environment.update(changes or {})
        identity = {
            'database': 'plai_collectiva_test', 'role': 'collectiva_test',
            'address': '127.0.0.1', 'port': 5432, 'marker': 'collectiva-isolated-test-v1',
            'privileged': False, 'role_membership': False, 'other_database_access': False,
        }
        identity.update(identity_changes or {})
        result = SimpleNamespace(returncode=0, stdout=json.dumps(identity))
        with patch.dict(os.environ, environment, clear=True), patch('subprocess.run', return_value=result):
            runpy.run_path('infra/ci/assert-test-db.py', run_name='__main__')

    def test_valid_identity_passes(self):
        self.run_guard()

    def test_rejects_unsafe_configuration_and_identity(self):
        cases = [
            ({'DB_DATABASE': 'production'}, {}),
            ({'DB_USERNAME': 'postgres'}, {}),
            ({'APP_ENV': 'production'}, {}),
            ({'DB_HOST': '192.0.2.1'}, {}),
            ({}, {'marker': None}),
            ({}, {'role': 'postgres'}),
            ({}, {'privileged': True}),
            ({}, {'role_membership': True}),
            ({}, {'other_database_access': True}),
            ({}, {'address': '192.0.2.1'}),
        ]
        for configuration, identity in cases:
            with self.subTest(configuration=configuration, identity=identity):
                with self.assertRaises(SystemExit):
                    self.run_guard(configuration, identity)
