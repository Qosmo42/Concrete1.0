<?php

use App\Support\ProductionSyncApplyGuard;

it('rejects an actual apply request while production synchronization is disabled', function () {
    $identity = (object) ['database' => 'plai_collectiva_test', 'role' => 'collectiva', 'address' => '127.0.0.1/32', 'port' => 5432];

    expect(fn () => app(ProductionSyncApplyGuard::class)->authorize($identity, str_repeat('a', 64), null))
        ->toThrow(RuntimeException::class);
});

it('requires evidence files that the configured runtime uid cannot modify or replace', function () {
    $path = tempnam(sys_get_temp_dir(), 'collectiva-permit-');
    expect($path)->not->toBeFalse();
    chmod($path, 0600);
    file_put_contents($path, 'synthetic permit');
    $runtimeUid = (int) fileowner($path) + 1000;

    try {
        expect(fn () => ProductionSyncApplyGuard::verifyProtectedFile($path, $runtimeUid, true))
            ->toThrow(RuntimeException::class);
        expect(ProductionSyncApplyGuard::verifyProtectedFile($path, $runtimeUid, false))->toBe($path);
        expect(fn () => ProductionSyncApplyGuard::verifyProtectedFile($path, (int) fileowner($path), false))
            ->toThrow(RuntimeException::class);

        chmod($path, 0666);
        clearstatcache(true, $path);
        expect(fn () => ProductionSyncApplyGuard::verifyProtectedFile($path, $runtimeUid, false))
            ->toThrow(RuntimeException::class);
        chmod($path, 0600);
        clearstatcache(true, $path);

        $link = $path.'.link';
        symlink($path, $link);
        try {
            expect(fn () => ProductionSyncApplyGuard::verifyProtectedFile($link, $runtimeUid, false))
                ->toThrow(RuntimeException::class);
        } finally {
            unlink($link);
        }
    } finally {
        unlink($path);
    }
});

function productionTarget(): array
{
    return [
        'enabled' => true,
        'host' => '127.0.0.1',
        'port' => '5432',
        'database' => 'approved_production_database',
        'role' => 'approved_production_role',
        'server_address' => '127.0.0.1/32',
        'release_revision' => str_repeat('a', 40),
        'restore_database' => 'approved_production_restore',
        'runtime_uid' => '2000',
        'permit_sha256' => str_repeat('b', 64),
    ];
}

function productionPermit(): array
{
    return [
        'operation' => 'sync-event-information:2027:production',
        'database' => 'approved_production_database',
        'host' => '127.0.0.1',
        'port' => 5432,
        'role' => 'approved_production_role',
        'server_address' => '127.0.0.1/32',
        'release_revision' => str_repeat('a', 40),
        'restore_database' => 'approved_production_restore',
        'plan' => str_repeat('c', 64),
        'nonce' => str_repeat('d', 32),
        'approved_by' => 'release-operator',
        'approved_at' => gmdate(DATE_ATOM),
        'backup_path' => '/protected/backup.dump',
        'backup_sha256' => str_repeat('e', 64),
        'restore_backup_sha256' => str_repeat('e', 64),
        'restore_verified_at' => gmdate(DATE_ATOM),
    ];
}

it('denies production sync unless the complete environment and database identity match', function () {
    $identity = (object) ['database' => 'approved_production_database', 'role' => 'approved_production_role', 'address' => '127.0.0.1/32', 'port' => 5432];
    $database = ['host' => '127.0.0.1', 'port' => 5432, 'database' => 'approved_production_database', 'username' => 'approved_production_role'];
    ProductionSyncApplyGuard::assertTarget('production', 'pgsql', $identity, $database, productionTarget());

    foreach (['environment', 'driver', 'database', 'role', 'address', 'port', 'release_revision', 'enabled', 'permit_sha256'] as $change) {
        $target = productionTarget();
        $changedIdentity = clone $identity;
        $environment = 'production';
        $driver = 'pgsql';
        match ($change) {
            'environment' => $environment = 'local',
            'driver' => $driver = 'sqlite',
            'database' => $changedIdentity->database = 'other_database',
            'role' => $changedIdentity->role = 'other_role',
            'address' => $changedIdentity->address = '10.0.0.1/32',
            'port' => $changedIdentity->port = 5433,
            'release_revision' => $target['release_revision'] = str_repeat('x', 40),
            'enabled' => $target['enabled'] = false,
            'permit_sha256' => $target['permit_sha256'] = null,
        };
        expect(fn () => ProductionSyncApplyGuard::assertTarget($environment, $driver, $changedIdentity, $database, $target))
            ->toThrow(RuntimeException::class);
    }
});

it('binds a fresh production permit to operation target release plan and restore', function () {
    $identity = (object) ['database' => 'approved_production_database', 'role' => 'approved_production_role', 'address' => '127.0.0.1/32', 'port' => 5432];
    ProductionSyncApplyGuard::assertPermit(productionPermit(), $identity, str_repeat('c', 64), productionTarget());

    foreach (['operation', 'database', 'host', 'port', 'role', 'server_address', 'release_revision', 'restore_database', 'plan', 'backup_sha256', 'restore_backup_sha256', 'nonce'] as $field) {
        $permit = productionPermit();
        $permit[$field] = 'wrong';
        expect(fn () => ProductionSyncApplyGuard::assertPermit($permit, $identity, str_repeat('c', 64), productionTarget()))
            ->toThrow(RuntimeException::class);
    }
    foreach (['approved_at', 'restore_verified_at'] as $field) {
        $permit = productionPermit();
        $permit[$field] = gmdate(DATE_ATOM, time() - 7200);
        expect(fn () => ProductionSyncApplyGuard::assertPermit($permit, $identity, str_repeat('c', 64), productionTarget()))
            ->toThrow(RuntimeException::class);
    }
});
