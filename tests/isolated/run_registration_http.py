#!/usr/bin/env python3
"""Provision a disposable PostgreSQL cluster for targeted HTTP tests."""
import os
import pathlib
import secrets
import subprocess
import sys
import tempfile

with tempfile.TemporaryDirectory(prefix='plai-collectiva-test-') as path:
    nonce = secrets.token_hex(32)
    subprocess.run(['initdb', '-D', path, '--auth=trust', '--no-instructions'], check=True, stdout=subprocess.DEVNULL)
    subprocess.run(['pg_ctl', '-D', path, '-o', f'-h 127.0.0.1 -p 55432 -k {path}', '-l', path + '/server.log', '-w', 'start'], check=True, stdout=subprocess.DEVNULL)
    try:
        psql = ['psql', '-h', '127.0.0.1', '-p', '55432', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-c']
        for statement in [
            'CREATE ROLE collectiva_test LOGIN',
            'REVOKE CONNECT ON DATABASE postgres, template1, template0 FROM PUBLIC',
            'CREATE DATABASE plai_collectiva_test OWNER collectiva_test',
            f"COMMENT ON DATABASE plai_collectiva_test IS 'collectiva-isolated-test-v1:{nonce}'",
        ]:
            subprocess.run(psql + [statement], check=True, stdout=subprocess.DEVNULL)
        env = {**os.environ, 'APP_ENV': 'testing', 'DB_CONNECTION': 'pgsql', 'DB_HOST': '127.0.0.1',
               'DB_PORT': '55432', 'DB_DATABASE': 'plai_collectiva_test', 'DB_USERNAME': 'collectiva_test',
               'DB_PASSWORD': '', 'DB_URL': '', 'PLAI_TEST_EPHEMERAL_DATA_DIR': path,
               'PLAI_TEST_CLUSTER_NONCE': nonce, 'CACHE_STORE': 'array', 'SESSION_DRIVER': 'array',
               'QUEUE_CONNECTION': 'sync', 'MAIL_MAILER': 'array'}
        bootstrap = pathlib.Path(path) / 'test-bootstrap.php'
        bootstrap.write_text("<?php require " + repr(str(pathlib.Path.cwd() / 'vendor/autoload.php')) + "; Illuminate\\Foundation\\Testing\\RefreshDatabaseState::$migrated = true;\n")
        command = ['php', '-d', 'memory_limit=512M', 'vendor/bin/pest', '--bootstrap', str(bootstrap), 'tests/Feature/Auth/RegistrationAvailabilityTest.php', 'tests/Feature/Auth/RegistrationTest.php', 'tests/Feature/Auth/AuthenticationTest.php', 'tests/Feature/Auth/CrossFrameworkNavigationTest.php', 'tests/Feature/Auth/TwoFactorChallengeTest.php', 'tests/Feature/Auth/OauthTest.php', 'tests/Feature/LegalReacceptanceTest.php', 'tests/Feature/RegistrationLegalSubmissionTest.php', 'tests/Feature/LegalDocumentsTest.php', 'tests/Feature/SchoolConsentWithdrawalTest.php', 'tests/Feature/RegistrationActivationTest.php', 'tests/Feature/ApprovedTeamSize2027Test.php', 'tests/Feature/AdminManagementTest.php', 'tests/Feature/ClashFinalRulesTest.php', 'tests/Feature/CompetitionBusinessRulesTest.php', 'tests/Feature/CompetitionWizardSubmissionTest.php', 'tests/Feature/FilamentRegistrationWizardTest.php', 'tests/Feature/IndividualStudentDocumentsTest.php', 'tests/Feature/RegistrationWizardIdentityTest.php', 'tests/Feature/FilamentActivationGateTest.php', 'tests/Feature/FilamentPanelAccessTest.php', 'tests/Feature/FilamentParticipantAccountTest.php', 'tests/Feature/AccountRegistrationIsolationTest.php', 'tests/Feature/RegistrationSafetyTest.php', 'tests/Unit/GoogleSmtpConfigurationTest.php', 'tests/Feature/PublicCalendarTest.php', 'tests/Feature/WelcomeAnnouncementTest.php', 'tests/Feature/PublicContactPublicationTest.php']
        if len(sys.argv) > 1:
            selection = [] if sys.argv[1:] == ['--full'] else sys.argv[1:]
            command = ['php', '-d', 'memory_limit=512M', 'vendor/bin/pest', '--bootstrap', str(bootstrap), *selection]
        guard_test = ['php', '-d', 'memory_limit=512M', 'vendor/bin/pest', '--bootstrap', str(bootstrap), 'tests/Feature/Auth/RegistrationAvailabilityTest.php']
        denied = subprocess.run(guard_test, env={**env, 'PLAI_TEST_CLUSTER_NONCE': '0' * 64}, capture_output=True, text=True)
        if denied.returncode == 0 or 'Unsafe isolated PostgreSQL test target' not in denied.stdout + denied.stderr:
            raise RuntimeError('Test database guard accepted an incorrect cluster marker')
        subprocess.run(['php', 'artisan', 'migrate', '--force', '--no-interaction'], check=True, env=env, stdout=subprocess.DEVNULL)
        subprocess.run(command, check=True, env=env)
        if len(sys.argv) == 1:
            subprocess.run(['php', '-d', 'memory_limit=512M', 'vendor/bin/pest', '--bootstrap', str(bootstrap), 'tests/Feature/RegistrationUploadSessionTest.php', '--filter', 'test_participant_can_initialize_resume_upload_chunks_retry_and_finalize_to_quarantine_when_scanner_is_unavailable'], check=True, env=env)
    finally:
        subprocess.run(['pg_ctl', '-D', path, '-m', 'fast', '-w', 'stop'], check=True, stdout=subprocess.DEVNULL)
