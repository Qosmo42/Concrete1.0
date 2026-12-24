<?php

use App\Models\AccountRegistrationSetting;
use App\Models\LegalDocumentVersion;
use App\Models\User;
use Illuminate\Foundation\Testing\DatabaseTransactions;

uses(DatabaseTransactions::class);

it('opens and closes account registration independently of existing login', function (): void {
    $this->withoutVite();
    $admin = User::factory()->admin()->withTwoFactor()->create();
    foreach (['privacy', 'terms'] as $type) {
        $document = LegalDocumentVersion::query()->where('type', $type)->firstOrFail();
        $document->effective_date = now('Asia/Jakarta')->subDay()->toDateString();
        $document->save();
        $document->publish($admin);
    }
    AccountRegistrationSetting::setOpen($admin, false);
    $this->get('/register')->assertNotFound();
    $this->get('/login')->assertOk();
    AccountRegistrationSetting::setOpen($admin, true);
    $this->get('/register')->assertOk();
    AccountRegistrationSetting::setOpen($admin, false);
    $this->get('/register')->assertNotFound();
    $this->get('/login')->assertOk();
});
