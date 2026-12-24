<?php

use App\Filament\Admin\Pages\AccountRegistration;
use App\Filament\Admin\Resources\CompetitionResource\Pages\ViewCompetition;
use App\Models\AccountRegistrationSetting;
use App\Models\AdminAudit;
use App\Models\Competition;
use App\Models\User;
use Filament\Facades\Filament;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Livewire\Livewire;
use Symfony\Component\HttpKernel\Exception\HttpException;

uses(DatabaseTransactions::class);

it('keeps competition registration closed when configuration is incomplete', function (): void {
    $admin = User::factory()->admin()->withTwoFactor()->create(['email_verified_at' => now()]);
    $competition = Competition::factory()->create(['registration_enabled' => false]);
    Filament::setCurrentPanel(Filament::getPanel('admin'));
    Livewire::actingAs($admin)->test(ViewCompetition::class, ['record' => $competition->id])->callAction('activateRegistration');
    expect($competition->fresh()->registration_enabled)->toBeFalse();
    expect(AdminAudit::query()->where('action', 'competition.registration_activated')->exists())->toBeFalse();
});

it('does not allow an admin without confirmed two-factor to change account registration', function (): void {
    $admin = User::factory()->admin()->create();
    expect(fn () => AccountRegistrationSetting::setOpen($admin, false))->toThrow(HttpException::class);
    expect(AccountRegistrationSetting::isOpen())->toBeTrue();
    expect(AdminAudit::query()->where('action', 'account_registration.closed')->exists())->toBeFalse();
});

it('opens and closes account registration from the Filament action', function (): void {
    $admin = User::factory()->admin()->withTwoFactor()->create(['email_verified_at' => now()]);
    AccountRegistrationSetting::query()->whereKey(1)->update(['is_open' => false]);
    Filament::setCurrentPanel(Filament::getPanel('admin'));
    $page = Livewire::actingAs($admin)->test(AccountRegistration::class);
    $page->callAction('setRegistration', ['is_open' => true])->assertHasNoActionErrors();
    expect(AccountRegistrationSetting::isOpen())->toBeTrue();
    $page->callAction('setRegistration', ['is_open' => false])->assertHasNoActionErrors();
    expect(AccountRegistrationSetting::isOpen())->toBeFalse();
    expect(AdminAudit::query()->whereIn('action', ['account_registration.opened', 'account_registration.closed'])->count())->toBe(2);
});
