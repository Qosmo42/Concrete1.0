<?php

use App\Enums\UserRole;
use App\Filament\Admin\Pages\AdminAccountSecurity;
use App\Filament\Admin\Pages\AdminProfile;
use App\Models\User;
use App\Support\AuthenticatedDestination;
use Filament\Enums\ThemeMode;
use Filament\Facades\Filament;
use Illuminate\Auth\Notifications\VerifyEmail;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Notification;
use Livewire\Livewire;

uses(RefreshDatabase::class);

it('requires a verified administrator with confirmed two-factor authentication for native account pages', function (): void {
    $participant = User::factory()->create();
    $adminWithoutTwoFactor = User::factory()->admin()->create();
    $admin = User::factory()->admin()->withTwoFactor()->create();

    $this->get('/admin-v2/profile')->assertRedirect(route('login'));
    foreach (['profile', 'account-settings', 'security'] as $slug) {
        $this->actingAs($participant)->get("/admin-v2/{$slug}")->assertForbidden();
        $this->actingAs($adminWithoutTwoFactor)->get("/admin-v2/{$slug}")->assertRedirect(route('security.edit'));
        $this->actingAs($admin)->get("/admin-v2/{$slug}")->assertOk();
    }
});

it('updates only the signed-in admin profile without changing role or credentials', function (): void {
    $admin = User::factory()->admin()->withTwoFactor()->create();
    $other = User::factory()->admin()->withTwoFactor()->create();
    Filament::setCurrentPanel(Filament::getPanel('admin'));

    Livewire::actingAs($admin)->test(AdminProfile::class)
        ->callAction('editProfile', [
            'name' => 'Panitia Baru',
            'email' => $admin->email,
            'role' => UserRole::Participant->value,
            'password' => 'compromised',
            'two_factor_secret' => null,
        ])->assertHasNoActionErrors();

    expect($admin->fresh()->name)->toBe('Panitia Baru')
        ->and($admin->fresh()->hasRole(UserRole::Admin))->toBeTrue()
        ->and($admin->fresh()->hasEnabledTwoFactorAuthentication())->toBeTrue()
        ->and(Hash::check('compromised', $admin->fresh()->password))->toBeFalse()
        ->and($other->fresh()->name)->toBe($other->name);
});

it('invalidates admin email verification after a native email change', function (): void {
    Notification::fake();
    $admin = User::factory()->admin()->withTwoFactor()->create();
    Filament::setCurrentPanel(Filament::getPanel('admin'));

    Livewire::actingAs($admin)->test(AdminProfile::class)
        ->callAction('editProfile', ['name' => $admin->name, 'email' => 'new-admin@example.invalid'])
        ->assertHasNoActionErrors()
        ->assertRedirect(route('verification.notice'));

    expect($admin->fresh()->email_verified_at)->toBeNull();
    Notification::assertSentTo($admin, VerifyEmail::class);
    $this->actingAs($admin)->get('/admin-v2/profile')->assertRedirect(route('verification.notice'));
    $this->actingAs($admin)->get(route('verification.notice'))->assertOk();
});

it('requires the current password for native admin password updates', function (): void {
    $admin = User::factory()->admin()->withTwoFactor()->create(['password' => 'old-secret']);
    Filament::setCurrentPanel(Filament::getPanel('admin'));

    Livewire::actingAs($admin)->test(AdminAccountSecurity::class)
        ->callAction('changePassword', ['current_password' => 'wrong', 'password' => 'New-secret-123!', 'password_confirmation' => 'New-secret-123!'])
        ->assertHasErrors();
    expect(Hash::check('old-secret', $admin->fresh()->password))->toBeTrue();

    Livewire::actingAs($admin)->test(AdminAccountSecurity::class)
        ->callAction('changePassword', ['current_password' => 'old-secret', 'password' => 'New-secret-123!', 'password_confirmation' => 'New-secret-123!'])
        ->assertHasNoActionErrors();
    expect(Hash::check('New-secret-123!', $admin->fresh()->password))->toBeTrue();
});

it('protects recovery codes and rejects admin two-factor disablement', function (): void {
    $admin = User::factory()->admin()->withTwoFactor()->create();
    $this->actingAs($admin)->get('/admin-v2/security')
        ->assertOk()->assertDontSee('recovery-code-1')->assertDontSee(route('two-factor.disable'), false);

    $this->withSession(['auth.password_confirmed_at' => time()])->get('/admin-v2/security')
        ->assertOk()->assertDontSee('recovery-code-1')->assertSee(route('two-factor.regenerate-recovery-codes'), false);
    Filament::setCurrentPanel(Filament::getPanel('admin'));
    Livewire::actingAs($admin)->test(AdminAccountSecurity::class)
        ->call('revealRecoveryCodes')->assertSee('recovery-code-1');
    $this->post(route('two-factor.regenerate-recovery-codes'))->assertRedirect();
    expect($admin->fresh()->recoveryCodes())->toHaveCount(8)
        ->and($admin->fresh()->recoveryCodes())->not->toContain('recovery-code-1');
    $this->delete(route('two-factor.disable'))->assertForbidden();
    expect($admin->fresh()->hasEnabledTwoFactorAuthentication())->toBeTrue();
});

it('keeps Google linking participant-only and native admin menu destinations secure', function (): void {
    $admin = User::factory()->admin()->withTwoFactor()->create();
    $this->actingAs($admin)->get(route('oauth.link', ['provider' => 'google']))->assertForbidden();
    $this->get('/admin-v2/account-settings')->assertOk()
        ->assertSee('/admin-v2/profile', false)->assertSee('/admin-v2/security', false)
        ->assertDontSee('/settings/profile', false)->assertDontSee('/settings/security', false);

    Filament::setCurrentPanel(Filament::getPanel('admin'));
    $menu = Filament::getPanel('admin')->getUserMenuItems();
    expect($menu['profile']->getUrl())->toContain('/admin-v2/profile')
        ->and($menu['logout']->getUrl())->toContain('/logout');
});

it('uses shared logout and leaves production admin destination unchanged', function (): void {
    $admin = User::factory()->admin()->withTwoFactor()->create();
    $this->actingAs($admin)->post(route('logout'))->assertRedirect(route('home'));
    $this->get('/admin-v2/profile')->assertRedirect(route('login'));

    config(['app.env' => 'production']);
    expect(AuthenticatedDestination::pathFor($admin))->toBe('/admin');
});

it('defaults both panels to light mode while offering native dark mode', function (): void {
    foreach (['admin', 'participant'] as $panelId) {
        $panel = Filament::getPanel($panelId);
        expect($panel->getDefaultThemeMode())->toBe(ThemeMode::Light)
            ->and($panel->hasDarkMode())->toBeTrue()
            ->and($panel->hasThemeSwitcher())->toBeTrue();
    }

    $admin = User::factory()->admin()->withTwoFactor()->create();
    $this->actingAs($admin)->get('/admin-v2')
        ->assertOk()->assertSee('#101018', false)->assertSee('#fbb83b', false);
});
