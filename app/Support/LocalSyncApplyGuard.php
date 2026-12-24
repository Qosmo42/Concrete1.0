<?php

namespace App\Support;

use Illuminate\Support\Facades\DB;
use PDO;
use PDOStatement;
use RuntimeException;
use stdClass;
use Symfony\Component\Process\Process;

/** Local development only. A permit is bound to one database snapshot and one reviewed plan. */
class LocalSyncApplyGuard
{
    public function authorize(stdClass $identity, string $plan, ?string $permitPath): string
    {
        $connection = DB::connection();
        $config = $connection->getConfig();
        if (! app()->environment('local') || $identity->database !== 'plai_collectiva'
            || $identity->address !== '127.0.0.1/32' || (int) $identity->port !== 5432
            || $identity->role !== 'collectiva' || ($config['host'] ?? null) !== '127.0.0.1'
            || (int) ($config['port'] ?? 0) !== 5432 || ($config['database'] ?? null) !== 'plai_collectiva') {
            throw new RuntimeException('Non-test apply target is not the explicitly approved local database.');
        }

        if (! is_string($permitPath) || $permitPath === '' || is_link($permitPath)) {
            throw new RuntimeException('A private, target-bound operator permit is required.');
        }
        $path = realpath($permitPath);
        $project = realpath(base_path());
        if ($path === false || ! is_file($path) || ($project !== false && str_starts_with($path, $project.DIRECTORY_SEPARATOR))
            || (fileperms($path) & 0077) !== 0 || (function_exists('posix_geteuid') && fileowner($path) !== posix_geteuid())) {
            throw new RuntimeException('Operator permit must be a private file outside the project, owned by the CLI actor.');
        }
        $permit = json_decode((string) file_get_contents($path), true, flags: JSON_THROW_ON_ERROR);
        if (! is_array($permit)) {
            throw new RuntimeException('Invalid operator permit.');
        }
        self::assertPermit($permit, $identity, $plan);

        $backupPath = $permit['backup_path'];
        $resolvedBackup = is_string($backupPath) ? realpath($backupPath) : false;
        if (! is_string($backupPath) || is_link($backupPath) || $resolvedBackup === false || ! is_file($resolvedBackup)
            || ($project !== false && str_starts_with($resolvedBackup, $project.DIRECTORY_SEPARATOR))
            || (fileperms($backupPath) & 0077) !== 0
            || (function_exists('posix_geteuid') && fileowner($backupPath) !== posix_geteuid())
            || ! hash_equals($permit['backup_sha256'], (string) hash_file('sha256', $backupPath))) {
            throw new RuntimeException('Private backup verification failed.');
        }
        $archive = new Process(['pg_restore', '--list', $backupPath]);
        $archive->run();
        if (! $archive->isSuccessful()) {
            throw new RuntimeException('The backup archive cannot be listed.');
        }

        $restoreName = $permit['restore_database'];
        if (! is_string($restoreName) || ! preg_match('/^plai_collectiva_release_restore_[a-z0-9_]+$/', $restoreName)
            || $restoreName === $identity->database) {
            throw new RuntimeException('An independently provisioned release restore database is required.');
        }
        $restore = new PDO('pgsql:host=127.0.0.1;port=5432;dbname='.$restoreName, $config['username'], $config['password'], [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
        $restoreIdentity = self::query($restore, 'select current_database() as database, current_user as role, inet_server_addr()::text as address, inet_server_port() as port')->fetch(PDO::FETCH_ASSOC);
        if (! is_array($restoreIdentity)) {
            throw new RuntimeException('Restore database identity is unavailable.');
        }
        if ($restoreIdentity['database'] !== $restoreName || $restoreIdentity['role'] !== 'collectiva'
            || $restoreIdentity['address'] !== '127.0.0.1/32' || (int) $restoreIdentity['port'] !== 5432) {
            throw new RuntimeException('Restore database identity does not match the reviewed target.');
        }
        if (self::query($restore, 'select pg_get_userbyid(datdba) from pg_database where datname = current_database()')->fetchColumn() !== 'collectiva') {
            throw new RuntimeException('Restore database is not owned by the approved local role.');
        }

        $tables = $connection->select("select tablename from pg_tables where schemaname = 'public' order by tablename");
        $restoredTables = self::query($restore, "select tablename from pg_tables where schemaname = 'public' order by tablename")->fetchAll(PDO::FETCH_COLUMN);
        $sourceTables = [];
        foreach ($tables as $table) {
            $name = get_object_vars($table)['tablename'] ?? null;
            if (! is_string($name)) {
                throw new RuntimeException('Source table inventory is invalid.');
            }
            $sourceTables[] = $name;
        }
        if ($sourceTables !== $restoredTables) {
            throw new RuntimeException('Restore schema differs from the current local database.');
        }
        foreach ($sourceTables as $table) {
            // Sessions are volatile. All other tables, including migrations and audits, must match.
            if ($table === 'sessions') {
                continue;
            }
            $quoted = '"'.str_replace('"', '""', $table).'"';
            $sql = "select md5(coalesce(string_agg(md5(row_to_json(t)::text), ',' order by md5(row_to_json(t)::text)), '')) as fingerprint from public.{$quoted} t";
            if ($connection->selectOne($sql)->fingerprint !== self::query($restore, $sql)->fetchColumn()) {
                throw new RuntimeException("Restore data differs for table {$table}; take and rehearse a new backup.");
            }
        }

        return $permit['approved_by'];
    }

    /** @param array<string, mixed> $permit */
    public static function assertPermit(array $permit, stdClass $identity, string $plan): void
    {
        foreach (['operation' => 'sync-event-information:2027', 'database' => $identity->database,
            'host' => '127.0.0.1', 'port' => 5432, 'role' => $identity->role, 'plan' => $plan] as $field => $expected) {
            if (($permit[$field] ?? null) !== $expected) {
                throw new RuntimeException("Operator permit does not match {$field}.");
            }
        }
        if (! is_string($permit['approved_by'] ?? null) || trim($permit['approved_by']) === ''
            || ! is_string($permit['approved_at'] ?? null)
            || ($approved = strtotime($permit['approved_at'])) === false || $approved > time()
            || $approved < time() - 1800
            || ! is_string($permit['backup_sha256'] ?? null)
            || ! preg_match('/^[a-f0-9]{64}$/', $permit['backup_sha256'])
            || ($permit['restore_backup_sha256'] ?? null) !== $permit['backup_sha256']
            || ! is_string($permit['restore_verified_at'] ?? null)
            || ($restored = strtotime($permit['restore_verified_at'])) === false || $restored > time()
            || $restored < time() - 86400
            || ! is_string($permit['backup_path'] ?? null)
            || ! is_string($permit['restore_database'] ?? null)) {
            throw new RuntimeException('Operator permit is incomplete or expired.');
        }
    }

    private static function query(PDO $database, string $sql): PDOStatement
    {
        $statement = $database->query($sql);
        if ($statement === false) {
            throw new RuntimeException('Restore verification query failed.');
        }

        return $statement;
    }
}
