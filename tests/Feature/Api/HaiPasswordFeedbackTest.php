<?php

namespace Tests\Feature\Api;

use App\Support\PasswordPolicy;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Validator;

class HaiPasswordFeedbackTest extends HaiApiTestCase
{
    public function test_login_validation_and_failed_credentials_do_not_disclose_account_existence(): void
    {
        $admin = $this->admin();
        $this->postJson('/api/login', [])->assertUnprocessable()
            ->assertJsonValidationErrors(['email', 'password'])
            ->assertJsonPath('errors.email.0', 'Masukkan email Anda.');
        $this->postJson('/api/login', ['email' => 'invalid', 'password' => 'SyntheticWrong123'])
            ->assertUnprocessable()->assertJsonPath('errors.email.0', 'Masukkan email yang valid.');
        foreach ([$admin->email, 'missing@example.test'] as $email) {
            $this->postJson('/api/login', ['email' => $email, 'password' => 'SyntheticWrong123'])
                ->assertUnprocessable()->assertJsonPath('errors.email.0', 'Email atau kata sandi salah.');
        }
        $this->assertGuest('web');
        $admin->forceFill(['password' => 'legacy'])->save();
        $this->postJson('/api/login', ['email' => $admin->email, 'password' => 'legacy'])
            ->assertOk()->assertJsonPath('data.role', 'operational_admin');
    }

    public function test_shared_password_policy_requires_every_requirement_and_preserves_the_hashing_limit(): void
    {
        foreach (['Aa1!aaa', 'aa1!aaaa', 'AA1!AAAA', 'Aa!!aaaa', 'Aa11aaaa', 'Aa11aaa ',
            'Éa1!aaaa', "Aa1!aaa\0", 'Aa1!'.str_repeat('é', 35), ['invalid']] as $password) {
            $this->assertTrue(Validator::make(['password' => $password], ['password' => PasswordPolicy::rules()])->fails());
        }
        foreach (['Aa1!aaaa', 'Aa1!'.str_repeat('é', 34)] as $password) {
            $this->assertTrue(Validator::make(['password' => $password], ['password' => PasswordPolicy::rules()])->passes());
        }
    }

    public function test_admin_password_changes_only_after_current_password_policy_and_confirmation_are_valid(): void
    {
        $admin = $this->admin();
        $admin->forceFill(['password' => 'SyntheticCurrent123'])->save();
        $this->actingAs($admin);
        $payload = ['current_password' => 'SyntheticCurrent123', 'password' => 'Aa1!aaaa',
            'password_confirmation' => 'Aa1!aaaa'];
        $this->patchJson('/api/admin/account/password', array_replace($payload, ['current_password' => 'WrongCurrent123']))
            ->assertUnprocessable()->assertJsonPath('errors.current_password.0', 'Kata sandi saat ini tidak sesuai.');
        $this->patchJson('/api/admin/account/password', array_replace($payload, ['password_confirmation' => 'Mismatch123']))
            ->assertUnprocessable()->assertJsonPath('errors.password_confirmation.0', 'Konfirmasi kata sandi tidak cocok.');
        $this->patchJson('/api/admin/account/password', array_replace($payload, ['password' => 'short', 'password_confirmation' => 'short']))
            ->assertUnprocessable()->assertJsonPath('errors.password.0', 'Kata sandi belum memenuhi ketentuan.');
        $this->assertTrue(Hash::check('SyntheticCurrent123', $admin->fresh()->password));
        $this->assertDatabaseMissing('audit_logs', ['action' => 'account.password_updated']);

        $version = $admin->fresh()->auth_version;
        $this->get('/api/csrf-cookie')->assertNoContent();
        $session = $this->app['request']->session();
        $sessionId = $session->getId();
        $token = $session->token();
        $this->patchJson('/api/admin/account/password', $payload)->assertOk()->assertJsonMissingPath('data.password');
        $updated = $admin->fresh();
        $this->assertTrue(Hash::check('Aa1!aaaa', $updated->password));
        $this->assertFalse(Hash::check('SyntheticCurrent123', $updated->password));
        $this->assertEquals($version + 1, $updated->auth_version);
        $this->assertNull($updated->remember_token);
        $this->assertNotSame($sessionId, $session->getId());
        $this->assertNotSame($token, $session->token());
        $this->assertEquals($updated->auth_version, $session->get('auth_version'));
        $audit = DB::table('audit_logs')->where('action', 'account.password_updated')->sole();
        $this->assertSame('{}', $audit->before_json);
        $this->assertSame('{}', $audit->after_json);
        $this->withSession(['auth_version' => $version])->getJson('/api/me')->assertUnauthorized();
    }

    public function test_member_and_guest_cannot_change_admin_password(): void
    {
        $this->patchJson('/api/admin/account/password', [])->assertUnauthorized();
        $this->actingAs($this->member()->user)->patchJson('/api/admin/account/password', [])->assertForbidden();
    }
}
