<?php

use App\Support\LocalSyncApplyGuard;

function releasePermit(): array
{
    return [
        'operation' => 'sync-event-information:2027',
        'database' => 'plai_collectiva',
        'host' => '127.0.0.1',
        'port' => 5432,
        'role' => 'collectiva',
        'plan' => str_repeat('a', 64),
        'approved_by' => 'local-operator',
        'approved_at' => gmdate(DATE_ATOM),
        'backup_path' => '/private/backup.dump',
        'backup_sha256' => str_repeat('b', 64),
        'restore_backup_sha256' => str_repeat('b', 64),
        'restore_verified_at' => gmdate(DATE_ATOM),
        'restore_database' => 'plai_collectiva_release_restore_example',
    ];
}

it('accepts only a current permit bound to the exact operation, target, plan and backup', function () {
    $identity = (object) ['database' => 'plai_collectiva', 'role' => 'collectiva'];
    LocalSyncApplyGuard::assertPermit(releasePermit(), $identity, str_repeat('a', 64));

    foreach (['operation', 'database', 'host', 'port', 'role', 'plan', 'restore_backup_sha256'] as $field) {
        $permit = releasePermit();
        $permit[$field] = 'other';
        expect(fn () => LocalSyncApplyGuard::assertPermit($permit, $identity, str_repeat('a', 64)))
            ->toThrow(RuntimeException::class);
    }
    $expired = releasePermit();
    $expired['approved_at'] = gmdate(DATE_ATOM, time() - 3600);
    expect(fn () => LocalSyncApplyGuard::assertPermit($expired, $identity, str_repeat('a', 64)))
        ->toThrow(RuntimeException::class);
});
