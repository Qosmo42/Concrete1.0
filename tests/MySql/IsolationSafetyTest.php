<?php

namespace Tests\MySql;

use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use RuntimeException;

final class IsolationSafetyTest extends TestCase
{
    #[DataProvider('unsafeEnvironments')]
    public function test_unsafe_environment_is_rejected_before_connecting(array $overrides): void
    {
        $saved = [];
        foreach (['APP_ENV' => 'testing', 'PHASE2_MYSQL_DATADIR' => '', 'PHASE2_MYSQL_TOKEN' => '',
            'PHASE2_MYSQL_PORT' => '', 'PHASE2_MYSQL_SCHEMA' => '', ...$overrides] as $name => $value) {
            $saved[$name] = getenv($name);
            putenv($name.'='.$value);
        }

        try {
            $this->expectException(RuntimeException::class);
            Isolation::connect();
        } finally {
            foreach ($saved as $name => $value) {
                putenv($value === false ? $name : $name.'='.$value);
            }
        }
    }

    public static function unsafeEnvironments(): array
    {
        return [
            'ordinary environment' => [['APP_ENV' => 'local']],
            'missing sentinel identity' => [[]],
            'ordinary datadir' => [['PHASE2_MYSQL_DATADIR' => 'C:/laragon/data/mysql']],
            'ordinary port' => [['PHASE2_MYSQL_PORT' => '3306']],
        ];
    }

    #[DataProvider('wrongIdentities')]
    public function test_actual_server_identity_must_match_before_writes(array $override): void
    {
        $settings = ['datadir' => 'C:/workspace/testing/data', 'port' => 55001,
            'uuid' => '12345678-1234-4234-8234-123456789abc', 'schema' => 'hai_phase2_fixture'];
        $actual = ['datadir' => $settings['datadir'].'/', 'port' => $settings['port'],
            'uuid' => $settings['uuid'], 'version' => '8.4.3', 'bind_address' => '127.0.0.1', 'db' => $settings['schema']];

        $this->expectException(RuntimeException::class);
        Isolation::verifyIdentity(array_replace($actual, $override), $settings);
    }

    public static function wrongIdentities(): array
    {
        return [
            'ordinary datadir' => [['datadir' => 'C:/laragon/data/mysql/']],
            'ordinary port' => [['port' => 3306]],
            'other server UUID' => [['uuid' => 'other-server']],
            'other schema' => [['db' => 'ordinary_database']],
            'missing schema' => [['db' => null]],
            'other version' => [['version' => '8.0.36']],
            'public bind' => [['bind_address' => '*']],
        ];
    }

    public function test_sentinel_tampering_and_outside_paths_are_rejected(): void
    {
        $runId = bin2hex(random_bytes(16));
        $directory = str_replace('\\', '/', dirname(__DIR__, 2)).'/storage/app/testing/mysql-phase2/'.$runId.'/data';
        mkdir($directory, 0777, true);
        $marker = $directory.'/.phase2-mysql.json';
        $identity = $directory.'/auto.cnf';
        $token = bin2hex(random_bytes(32));
        $sentinel = ['datadir' => $directory, 'token' => $token, 'port' => 55001, 'schema' => 'hai_phase2_'.$runId];
        file_put_contents($marker, json_encode($sentinel, JSON_THROW_ON_ERROR));
        file_put_contents($identity, "[auto]\nserver-uuid=12345678-1234-4234-8234-123456789abc\n");
        $saved = [];

        try {
            foreach (['APP_ENV' => 'testing', 'PHASE2_MYSQL_DATADIR' => $directory,
                'PHASE2_MYSQL_TOKEN' => $token, 'PHASE2_MYSQL_PORT' => '55001',
                'PHASE2_MYSQL_SCHEMA' => $sentinel['schema']] as $name => $value) {
                $saved[$name] = getenv($name);
                putenv($name.'='.$value);
            }
            $this->assertSame($directory, Isolation::settings()['datadir']);
            file_put_contents($marker, json_encode([...$sentinel, 'token' => str_repeat('0', 64)], JSON_THROW_ON_ERROR));
            $this->expectException(RuntimeException::class);
            Isolation::settings();
        } finally {
            foreach ($saved as $name => $value) {
                putenv($value === false ? $name : $name.'='.$value);
            }
            unlink($marker);
            unlink($identity);
            rmdir($directory);
            rmdir(dirname($directory));
        }
    }
}
