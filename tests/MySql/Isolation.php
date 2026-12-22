<?php

namespace Tests\MySql;

use PDO;
use RuntimeException;

final class Isolation
{
    public static function settings(): array
    {
        if (getenv('APP_ENV') !== 'testing' || ! extension_loaded('pdo_mysql')) {
            throw new RuntimeException('Disposable MySQL requires APP_ENV=testing and PDO MySQL.');
        }

        $directory = str_replace('\\', '/', (string) getenv('PHASE2_MYSQL_DATADIR'));
        $root = str_replace('\\', '/', dirname(__DIR__, 2)).'/storage/app/testing/mysql-phase2';
        $token = (string) getenv('PHASE2_MYSQL_TOKEN');
        $port = (string) getenv('PHASE2_MYSQL_PORT');
        $schema = (string) getenv('PHASE2_MYSQL_SCHEMA');

        if (! preg_match('~^'.preg_quote($root, '~').'/([a-f0-9]{32})/data$~D', $directory, $matches)
            || ! preg_match('/^[a-f0-9]{64}$/D', $token)
            || ! ctype_digit($port) || (int) $port < 49152 || (int) $port > 65535
            || $schema !== 'hai_phase2_'.$matches[1]) {
            throw new RuntimeException('Missing or invalid disposable MySQL run identity.');
        }

        self::verifyPath($directory);
        $marker = $directory.'/.phase2-mysql.json';
        self::verifyPath($marker);
        $sentinel = json_decode(file_get_contents($marker), true, 16, JSON_THROW_ON_ERROR);

        if (! is_array($sentinel) || ($sentinel['datadir'] ?? null) !== $directory
            || ($sentinel['schema'] ?? null) !== $schema || ($sentinel['port'] ?? null) !== (int) $port
            || ! hash_equals($token, (string) ($sentinel['token'] ?? ''))) {
            throw new RuntimeException('Disposable MySQL sentinel does not match this run.');
        }

        self::verifyPath($directory.'/auto.cnf');
        $identity = parse_ini_file($directory.'/auto.cnf', true, INI_SCANNER_RAW);
        $uuid = $identity['auto']['server-uuid'] ?? '';
        if (! preg_match('/^[a-f0-9-]{36}$/D', $uuid)) {
            throw new RuntimeException('Disposable MySQL server UUID is missing.');
        }

        return ['datadir' => $directory, 'schema' => $schema, 'port' => (int) $port,
            'token' => $token, 'uuid' => $uuid, 'run' => dirname($directory)];
    }

    public static function verifyPath(string $path): void
    {
        if (strcasecmp(str_replace('\\', '/', (string) realpath($path)), $path) !== 0) {
            throw new RuntimeException('Disposable MySQL paths must exist without symlinks or junctions.');
        }
    }

    public static function connect(bool $administrator = false): PDO
    {
        $settings = self::settings();
        $pdo = new PDO('mysql:host=127.0.0.1;port='.$settings['port'].';charset=utf8mb4',
            $administrator ? 'root' : 'phase2', $administrator ? '' : $settings['token'], [
                PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
                PDO::ATTR_TIMEOUT => 2,
                PDO::ATTR_EMULATE_PREPARES => false,
            ]);
        self::verifyServer($pdo, $settings, false);

        if (! $administrator) {
            $pdo->exec('USE `'.$settings['schema'].'`');
            self::verifyServer($pdo, $settings);
        }

        return $pdo;
    }

    public static function verifyServer(PDO $pdo, array $settings, bool $requireSchema = true): void
    {
        $actual = $pdo->query('SELECT @@datadir AS datadir, @@port AS port, @@server_uuid AS uuid,
            @@version AS version, @@bind_address AS bind_address, DATABASE() AS db')->fetch(PDO::FETCH_ASSOC);

        self::verifyIdentity($actual, $settings, $requireSchema);
    }

    public static function verifyIdentity(array $actual, array $settings, bool $requireSchema = true): void
    {
        if (strcasecmp(rtrim(str_replace('\\', '/', $actual['datadir']), '/'), $settings['datadir']) !== 0
            || (int) $actual['port'] !== $settings['port'] || $actual['uuid'] !== $settings['uuid']
            || $actual['version'] !== '8.4.3' || $actual['bind_address'] !== '127.0.0.1'
            || ($requireSchema && $actual['db'] !== $settings['schema'])) {
            throw new RuntimeException('Disposable MySQL server identity mismatch. No writes allowed.');
        }
    }

    public static function connection(array $settings): array
    {
        return [
            'driver' => 'mysql', 'url' => null, 'host' => '127.0.0.1', 'port' => $settings['port'],
            'database' => $settings['schema'], 'username' => 'phase2', 'password' => $settings['token'],
            'unix_socket' => '', 'charset' => 'utf8mb4', 'collation' => 'utf8mb4_unicode_ci',
            'prefix' => '', 'prefix_indexes' => true, 'strict' => true, 'engine' => 'InnoDB',
            'options' => [PDO::ATTR_TIMEOUT => 2],
        ];
    }
}
