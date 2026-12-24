<?php

use App\Models\AccountRegistrationSetting;
use App\Models\User;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Symfony\Component\HttpKernel\Exception\HttpException;

uses(DatabaseTransactions::class);

it('keeps isolated account registration closed until an authorized admin opens it', function (): void {
    $admin = User::factory()->admin()->withTwoFactor()->create();
    AccountRegistrationSetting::setOpen($admin, false);
    $participant = User::factory()->create();
    expect(AccountRegistrationSetting::isOpen())->toBeFalse();
    expect(fn () => AccountRegistrationSetting::setOpen($participant, true))->toThrow(HttpException::class);
    expect(AccountRegistrationSetting::isOpen())->toBeFalse();
    $this->get('/register')->assertNotFound();
});
