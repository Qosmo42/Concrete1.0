<?php

namespace Tests;

use Illuminate\Foundation\Testing\TestCase as BaseTestCase;
use Illuminate\Support\Facades\DB;
use Laravel\Fortify\Features;
use RuntimeException;

abstract class TestCase extends BaseTestCase
{
    public function createApplication()
    {
        $application = parent::createApplication();
        $expectedAddress = '127.0.0.1';
        $expectedRole = 'collectiva_test';
        $ephemeralDataDirectory = getenv('PLAI_TEST_EPHEMERAL_DATA_DIR') ?: '';
        $expectedPort = $ephemeralDataDirectory !== '' ? 55432 : 5432;
        $marker = 'collectiva-isolated-test-v1';
        $nonce = getenv('PLAI_TEST_CLUSTER_NONCE') ?: '';
        if ($ephemeralDataDirectory !== '' && (! str_starts_with($ephemeralDataDirectory, '/tmp/plai-collectiva-test-') || ! is_dir($ephemeralDataDirectory)
            || is_link($ephemeralDataDirectory) || fileowner($ephemeralDataDirectory) !== posix_geteuid()
            || (fileperms($ephemeralDataDirectory) & 0777) !== 0700 || ! preg_match('/^[a-f0-9]{64}$/', $nonce))) {
            throw new RuntimeException('Unsafe ephemeral PostgreSQL test directory.');
        }
        if (getenv('GITHUB_ACTIONS') === 'true') {
            $expectedAddress = getenv('CI_POSTGRES_SERVER_IP') ?: '';
            $runId = getenv('GITHUB_RUN_ID') ?: '';
            $expectedRole = ctype_digit($runId) ? 'collectiva_ci_'.$runId : '';
        }
        if (! $application->environment('testing') || config('database.default') !== 'pgsql'
            || config('database.connections.pgsql.host') !== '127.0.0.1'
            || (int) config('database.connections.pgsql.port') !== $expectedPort
            || config('database.connections.pgsql.database') !== 'plai_collectiva_test'
            || config('database.connections.pgsql.username') !== $expectedRole
            || config('database.connections.pgsql.url')) {
            throw new RuntimeException('Unsafe PostgreSQL test configuration.');
        }
        $connection = DB::connection();
        $identity = $connection->selectOne("select current_database() as database, current_user as role, host(inet_server_addr()) as address, inet_server_port() as port, shobj_description((select oid from pg_database where datname=current_database()), 'pg_database') as marker, (select rolsuper or rolcreatedb or rolcreaterole or rolreplication or rolbypassrls from pg_roles where rolname=current_user) as privileged, exists(select 1 from pg_auth_members where member=(select oid from pg_roles where rolname=current_user)) as role_membership, exists(select 1 from pg_database where datname <> current_database() and has_database_privilege(current_user, oid, 'CONNECT')) as other_database_access");
        if ($ephemeralDataDirectory !== '') {
            $marker .= ':'.$nonce;
        }
        if ($connection->getDriverName() !== 'pgsql'
            || $identity?->database !== 'plai_collectiva_test' || $identity->role !== $expectedRole
            || $identity->marker !== $marker || $identity->privileged || $identity->role_membership || $identity->other_database_access
            || filter_var($expectedAddress, FILTER_VALIDATE_IP, FILTER_FLAG_IPV4) === false
            || $identity->address !== $expectedAddress
            || (int) $identity->port !== $expectedPort || config('cache.default') !== 'array'
            || config('session.driver') !== 'array' || config('queue.default') !== 'sync'
            || config('mail.default') !== 'array') {
            throw new RuntimeException('Unsafe isolated PostgreSQL test target.');
        }

        return $application;
    }

    protected function skipUnlessFortifyHas(string $feature, ?string $message = null): void
    {
        if (! Features::enabled($feature)) {
            $this->markTestSkipped($message ?? "Fortify feature [{$feature}] is not enabled.");
        }
    }
}
