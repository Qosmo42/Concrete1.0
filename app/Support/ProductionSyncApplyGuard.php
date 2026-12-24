<?php

namespace App\Support;

use App\Models\AdminAudit;
use Illuminate\Support\Facades\DB;
use PDO;
use RuntimeException;
use stdClass;
use Symfony\Component\Process\Process;

/** A production permit is bound to one target, revision, backup, restore and plan. */
class ProductionSyncApplyGuard
{
    /** @return array{operator: string, nonce: string} */
    public function authorize(stdClass $identity, string $plan, ?string $permitPath): array
    {
        $target = config('collectiva.production_sync');
        $connection = DB::connection();
        $database = $connection->getConfig();
        self::assertTarget(app()->environment(), $connection->getDriverName(), $identity, $database, $target);
        $runtimeUid = (int) $target['runtime_uid'];
        if (function_exists('posix_geteuid') && posix_geteuid() === $runtimeUid) {
            throw new RuntimeException('Production synchronization cannot run as the application runtime account.');
        }
        if (! app()->configurationIsCached()) {
            throw new RuntimeException('Production synchronization requires a protected cached configuration.');
        }
        self::verifyProtectedFile(app()->getCachedConfigPath(), $runtimeUid, false);
        $revisionPath = self::verifyProtectedFile(base_path('bootstrap/release-revision'), $runtimeUid, false);
        if (trim((string) file_get_contents($revisionPath)) !== $target['release_revision']) {
            throw new RuntimeException('The deployed release revision differs from the approved production target.');
        }

        $path = self::permitPath($permitPath, $runtimeUid);
        $permitContents = file_get_contents($path);
        if ($permitContents === false || ! hash_equals($target['permit_sha256'], hash('sha256', $permitContents))) {
            throw new RuntimeException('Production permit checksum differs from the operator-approved value.');
        }
        $permit = json_decode($permitContents, true, flags: JSON_THROW_ON_ERROR);
        if (! is_array($permit)) {
            throw new RuntimeException('Invalid production permit.');
        }
        self::assertPermit($permit, $identity, $plan, $target);
        if (AdminAudit::query()->whereIn('action', ['event_information.provisioned', 'event_information.synchronized'])
            ->where('metadata->authorization_nonce', $permit['nonce'])->exists()) {
            throw new RuntimeException('Production permit was already consumed.');
        }

        $backupPath = self::verifyProtectedFile($permit['backup_path'], $runtimeUid, true);
        if (filemtime($backupPath) === false || filemtime($backupPath) < time() - 3600
            || ! hash_equals($permit['backup_sha256'], (string) hash_file('sha256', $backupPath))) {
            throw new RuntimeException('Fresh production backup checksum verification failed.');
        }
        $archive = new Process(['pg_restore', '--list', $backupPath]);
        $archive->run();
        if (! $archive->isSuccessful()) {
            throw new RuntimeException('Production backup archive cannot be listed.');
        }

        $restore = new PDO(
            sprintf('pgsql:host=%s;port=%d;dbname=%s', $target['host'], $target['port'], $target['restore_database']),
            $database['username'],
            $database['password'],
            [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION],
        );
        $restoredIdentity = self::query($restore, 'select current_database() as database, current_user as role, inet_server_addr()::text as address, inet_server_port() as port')->fetch(PDO::FETCH_OBJ);
        if (! $restoredIdentity || $restoredIdentity->database !== $target['restore_database']
            || $restoredIdentity->role !== $target['role'] || $restoredIdentity->address !== $target['server_address']
            || (int) $restoredIdentity->port !== (int) $target['port']) {
            throw new RuntimeException('Isolated production restore identity differs from the approved target.');
        }
        $tables = array_map(static fn (stdClass $row): string => $row->tablename,
            $connection->select("select tablename from pg_tables where schemaname = 'public' order by tablename"));
        if (self::query($restore, 'select pg_get_userbyid(datdba) from pg_database where datname = current_database()')->fetchColumn() !== $target['role']) {
            throw new RuntimeException('Isolated production restore has the wrong database owner.');
        }
        $restoredTables = self::query($restore, "select tablename from pg_tables where schemaname = 'public' order by tablename")->fetchAll(PDO::FETCH_COLUMN);
        if ($tables !== $restoredTables) {
            throw new RuntimeException('Isolated production restore schema differs from the target.');
        }
        foreach ($tables as $table) {
            if ($table === 'sessions') {
                continue;
            }
            $quoted = '"'.str_replace('"', '""', $table).'"';
            $sql = "select md5(coalesce(string_agg(md5(row_to_json(t)::text), ',' order by md5(row_to_json(t)::text)), '')) as fingerprint from public.{$quoted} t";
            if ($connection->selectOne($sql)->fingerprint !== self::query($restore, $sql)->fetchColumn()) {
                throw new RuntimeException('Isolated production restore data differs from the target.');
            }
        }

        return ['operator' => $permit['approved_by'], 'nonce' => $permit['nonce']];
    }

    /** @param array<string, mixed> $database
     * @param  array<string, mixed>  $target
     */
    public static function assertTarget(string $environment, string $driver, stdClass $identity, array $database, array $target): void
    {
        foreach (['host', 'port', 'database', 'role', 'server_address', 'release_revision', 'restore_database', 'runtime_uid', 'permit_sha256'] as $key) {
            if (! isset($target[$key]) || $target[$key] === '' || str_contains((string) $target[$key], '*')) {
                throw new RuntimeException("Production synchronization target is missing {$key}.");
            }
        }
        if ($environment !== 'production' || $driver !== 'pgsql' || ($target['enabled'] ?? false) !== true
            || ! preg_match('/^[a-f0-9]{40}$/', (string) $target['release_revision'])
            || ! preg_match('/^[a-f0-9]{64}$/', (string) $target['permit_sha256'])
            || ! ctype_digit((string) $target['runtime_uid'])
            || ! ctype_digit((string) $target['port'])
            || ! preg_match('/^[a-zA-Z_][a-zA-Z0-9_]*$/', (string) $target['restore_database'])
            || $target['database'] === $target['restore_database']
            || in_array($target['database'], ['plai_collectiva', 'plai_collectiva_test', 'plai_collectiva_migration_rehearsal', 'plai_collectiva_legacy_rehearsal'], true)
            || $database['host'] !== $target['host'] || (int) $database['port'] !== (int) $target['port']
            || $database['database'] !== $target['database'] || $database['username'] !== $target['role']
            || $identity->database !== $target['database'] || $identity->role !== $target['role']
            || $identity->address !== $target['server_address'] || (int) $identity->port !== (int) $target['port']) {
            throw new RuntimeException('Production synchronization target identity is not authorized.');
        }
    }

    /** @param array<string, mixed> $permit
     * @param  array<string, mixed>  $target
     */
    public static function assertPermit(array $permit, stdClass $identity, string $plan, array $target): void
    {
        foreach (['operation' => 'sync-event-information:2027:production', 'database' => $identity->database,
            'host' => $target['host'], 'port' => (int) $target['port'], 'role' => $identity->role,
            'server_address' => $identity->address, 'release_revision' => $target['release_revision'],
            'restore_database' => $target['restore_database'], 'plan' => $plan] as $field => $expected) {
            if (($permit[$field] ?? null) !== $expected) {
                throw new RuntimeException("Production permit does not match {$field}.");
            }
        }
        if (! is_string($permit['approved_by'] ?? null) || trim($permit['approved_by']) === ''
            || ! is_string($permit['nonce'] ?? null) || ! preg_match('/^[a-f0-9]{32}$/', $permit['nonce'])
            || ! is_string($permit['approved_at'] ?? null)
            || ($approved = strtotime($permit['approved_at'])) === false || $approved > time() || $approved < time() - 1800
            || ! is_string($permit['backup_sha256'] ?? null) || ! preg_match('/^[a-f0-9]{64}$/', $permit['backup_sha256'])
            || ($permit['restore_backup_sha256'] ?? null) !== $permit['backup_sha256']
            || ! is_string($permit['restore_verified_at'] ?? null)
            || ($restored = strtotime($permit['restore_verified_at'])) === false || $restored > time() || $restored < time() - 3600
            || ! is_string($permit['backup_path'] ?? null)) {
            throw new RuntimeException('Production permit is incomplete or expired.');
        }
    }

    private static function permitPath(?string $path, int $runtimeUid): string
    {
        if (! is_string($path) || $path === '') {
            throw new RuntimeException('Production operator permit is required.');
        }

        return self::verifyProtectedFile($path, $runtimeUid, true);
    }

    public static function verifyProtectedFile(string $path, int $runtimeUid, bool $outsideRelease): string
    {
        if (! str_starts_with($path, '/')) {
            throw new RuntimeException('Production evidence path must be absolute.');
        }
        $piece = '';
        foreach (explode('/', trim($path, '/')) as $segment) {
            if ($segment === '' || $segment === '.' || $segment === '..') {
                throw new RuntimeException('Production evidence path is not canonical.');
            }
            $piece .= '/'.$segment;
            if (is_link($piece)) {
                throw new RuntimeException('Production evidence path cannot contain symlinks.');
            }
        }
        $resolved = realpath($path);
        $project = realpath(base_path());
        if ($resolved === false || $resolved !== $path || ! is_file($resolved)
            || ($outsideRelease && $project !== false && str_starts_with($resolved, $project.DIRECTORY_SEPARATOR))
            || ($outsideRelease && fileowner($resolved) !== 0)
            || (fileperms($resolved) & 0027) !== 0 || fileowner($resolved) === $runtimeUid) {
            throw new RuntimeException('Production evidence must be a protected file outside the release, inaccessible for runtime modification.');
        }
        $child = $resolved;
        for ($directory = dirname($resolved); $directory !== '/'; $directory = dirname($directory)) {
            $mode = fileperms($directory);
            if ($mode === false || fileowner($directory) === $runtimeUid
                || ($outsideRelease && fileowner($directory) !== 0)
                || (($mode & 0022) !== 0 && (($mode & 01000) === 0 || fileowner($child) === $runtimeUid))) {
                throw new RuntimeException('Production evidence directory can be modified by the runtime account.');
            }
            $child = $directory;
        }

        return $resolved;
    }

    private static function query(PDO $database, string $sql): \PDOStatement
    {
        $statement = $database->query($sql);
        if ($statement === false) {
            throw new RuntimeException('Restore verification query failed.');
        }

        return $statement;
    }
}
