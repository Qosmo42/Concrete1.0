<?php

namespace Tests\Feature\Settings;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Inertia\Testing\AssertableInertia as Assert;
use Laravel\Fortify\Features;
use PragmaRX\Google2FA\Google2FA;
use Tests\TestCase;

class SecurityTest extends TestCase
{
    use RefreshDatabase;

    public function test_security_page_is_displayed()
    {
        $this->skipUnlessFortifyHas(Features::twoFactorAuthentication());

        Features::twoFactorAuthentication([
            'confirm' => true,
            'confirmPassword' => true,
        ]);

        $user = User::factory()->create();

        $this->actingAs($user)
            ->withSession(['auth.password_confirmed_at' => time()])
            ->get(route('security.edit'))
            ->assertInertia(fn (Assert $page) => $page
                ->component('settings/Security')
                ->where('canManageTwoFactor', true)
                ->where('twoFactorEnabled', false),
            );
    }

    public function test_security_page_is_available_before_password_confirmation()
    {
        $this->skipUnlessFortifyHas(Features::twoFactorAuthentication());

        $user = User::factory()->create();

        Features::twoFactorAuthentication([
            'confirm' => true,
            'confirmPassword' => true,
        ]);

        $response = $this->actingAs($user)
            ->get(route('security.edit'));

        $response->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('settings/Security')
                ->where('canManageTwoFactor', true)
                ->where('twoFactorEnabled', false),
            );
    }

    public function test_participant_can_view_their_own_security_settings_and_guest_must_authenticate(): void
    {
        $this->get(route('security.edit'))->assertRedirect(route('login'));

        $participant = User::factory()->create();

        $this->actingAs($participant)
            ->get(route('security.edit'))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('settings/Security')
                ->where('isAdministrator', false)
                ->where('twoFactorMandatory', false),
            );
    }

    public function test_admin_can_confirm_password_and_complete_two_factor_enrollment(): void
    {
        $this->skipUnlessFortifyHas(Features::twoFactorAuthentication());

        Features::twoFactorAuthentication(['confirm' => true, 'confirmPassword' => true]);

        $admin = User::factory()->admin()->create();

        $this->actingAs($admin)
            ->get(route('security.edit'))
            ->assertOk();

        $this->get(route('admin.dashboard'))->assertRedirect(route('security.edit'));

        $this->post(route('password.confirm.store'), ['password' => 'password'])
            ->assertRedirect(route('filament.admin.pages.admin-dashboard', absolute: false));

        $this->post(route('two-factor.enable'))
            ->assertRedirect();

        $this->get(route('two-factor.qr-code'))->assertOk()->assertJsonStructure(['svg', 'url']);
        $secretResponse = $this->get(route('two-factor.secret-key'))
            ->assertOk()
            ->assertJsonStructure(['secretKey']);
        $secret = $secretResponse->json('secretKey');

        $this->post(route('two-factor.confirm'), [
            'code' => app(Google2FA::class)->getCurrentOtp($secret),
        ])->assertRedirect();

        $this->assertNotNull($admin->fresh()->two_factor_confirmed_at);
        $this->getJson(route('two-factor.recovery-codes'))
            ->assertOk()
            ->assertJsonCount(8);
        $this->get(route('admin.dashboard'))->assertOk();
    }

    public function test_fortify_setup_and_recovery_endpoints_require_authentication_and_password_confirmation(): void
    {
        $this->get(route('two-factor.secret-key'))->assertRedirect(route('login'));

        $admin = User::factory()->admin()->create();
        $this->actingAs($admin)
            ->getJson(route('two-factor.secret-key'))
            ->assertStatus(423)
            ->assertJson(['message' => 'Password confirmation required.']);
    }

    public function test_security_page_renders_without_two_factor_when_feature_is_disabled()
    {
        $this->skipUnlessFortifyHas(Features::twoFactorAuthentication());

        config(['fortify.features' => []]);

        $user = User::factory()->create();

        $this->actingAs($user)
            ->withSession(['auth.password_confirmed_at' => time()])
            ->get(route('security.edit'))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('settings/Security')
                ->where('canManageTwoFactor', false)
                ->missing('twoFactorEnabled')
                ->missing('requiresConfirmation'),
            );
    }

    public function test_password_can_be_updated()
    {
        $user = User::factory()->create();

        $response = $this
            ->actingAs($user)
            ->from(route('security.edit'))
            ->put(route('user-password.update'), [
                'current_password' => 'password',
                'password' => 'new-password',
                'password_confirmation' => 'new-password',
            ]);

        $response
            ->assertSessionHasNoErrors()
            ->assertRedirect(route('security.edit'));

        $this->assertTrue(Hash::check('new-password', $user->refresh()->password));
    }

    public function test_correct_password_must_be_provided_to_update_password()
    {
        $user = User::factory()->create();

        $response = $this
            ->actingAs($user)
            ->from(route('security.edit'))
            ->put(route('user-password.update'), [
                'current_password' => 'wrong-password',
                'password' => 'new-password',
                'password_confirmation' => 'new-password',
            ]);

        $response
            ->assertSessionHasErrors('current_password')
            ->assertRedirect(route('security.edit'));
    }
}
