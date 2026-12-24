<?php

use App\Models\AccountRegistrationSetting;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Illuminate\Support\Facades\DB;

uses(DatabaseTransactions::class);

it('defaults to open without publishing draft legal documents', function (): void {
    expect(AccountRegistrationSetting::isOpen())->toBeTrue();
    expect(DB::table('legal_document_versions')->whereNotNull('published_at')->count())->toBe(0);
    $this->get('/register')->assertNotFound();
});

it('preserves existing choices and updates the default on upgrade', function (): void {
    $migration = require database_path('migrations/2026_12_19_000005_default_account_registration_open.php');
    DB::statement('ALTER TABLE account_registration_settings ALTER COLUMN is_open SET DEFAULT false');
    foreach ([false, true] as $saved) {
        DB::table('account_registration_settings')->where('id', 1)->update(['is_open' => $saved]);
        $migration->up();
        expect(AccountRegistrationSetting::isOpen())->toBe($saved);
    }
    DB::table('account_registration_settings')->where('id', 1)->delete();
    DB::table('account_registration_settings')->insert(['id' => 1]);
    expect(AccountRegistrationSetting::isOpen())->toBeTrue();
});
