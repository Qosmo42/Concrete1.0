<?php

namespace Tests\Feature\Api;

use App\Models\ProgramMember;
use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Http\Middleware\PreventRequestForgery;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use PHPUnit\Framework\Attributes\DataProvider;

class HaiClosedRegistrationTest extends HaiApiTestCase
{
    private function candidate(): ProgramMember
    {
        $user = User::factory()->create(['status' => 'inactive', 'phone' => '+6281234567890', 'phone_e164' => '+6281234567890']);

        return $this->member(attributes: ['status' => 'approved'], user: $user);
    }

    private function invite(?ProgramMember $member = null): array
    {
        $member ??= $this->candidate();
        $response = $this->actingAs($this->admin())->postJson('/api/admin/program-members/'.$member->public_id.'/invitations',
            ['reason' => 'Approved closed intake'])->assertCreated()->assertHeader('Cache-Control', 'no-store, private');
        parse_str(parse_url($response->json('data.invitation_url'), PHP_URL_FRAGMENT), $fragment);
        Auth::guard('web')->logout();

        return [$member, $fragment['invitation_token'], $response->json('data.id')];
    }

    private function completion(array $extra = []): array
    {
        return $extra + ['name' => 'Completed KOL', 'password' => 'SyntheticPassword123!',
            'password_confirmation' => 'SyntheticPassword123!', 'consents' => ['program_terms' => 'v1']];
    }

    private function start(string $token): void
    {
        $this->postJson('/api/activation/session', ['invitation_token' => $token])->assertOk()
            ->assertExactJson(['data' => ['purpose' => 'activation', 'expires_in' => 900]]);
    }

    public function test_manual_invitation_contains_only_public_metadata_and_one_time_secret_with_24_hour_expiry(): void
    {
        [$member, $token, $id] = $this->invite();
        $invitation = DB::table('account_invitations')->where('public_id', $id)->first();
        $this->assertMatchesRegularExpression('/\A[a-f0-9]{64}\z/', $token);
        $this->assertSame(hash('sha256', $token), $invitation->token_hash);
        $this->assertSame(86400, CarbonImmutable::parse($invitation->expires_at, 'UTC')->timestamp - now()->timestamp);
        $this->assertSame('inactive', $member->user->fresh()->status);
        $this->assertNull($invitation->consumed_at);
        $this->assertNull($invitation->revoked_at);
        $this->assertDatabaseEmpty('outbound_messages');
        $this->assertStringNotContainsString($token, json_encode(DB::table('audit_logs')->get(), JSON_THROW_ON_ERROR));
        $this->actingAs($this->admin())->getJson('/api/admin/message-deliveries')->assertOk()->assertJsonPath('data', []);
    }

    public function test_new_invitation_revokes_old_token_and_existing_grant_immediately(): void
    {
        [$member, $old, $oldId] = $this->invite();
        $this->start($old);
        $grant = $this->app['session']->get('account_grant');
        [, $new] = $this->invite($member);
        $this->assertNotSame($old, $new);
        $this->assertNotNull(DB::table('account_invitations')->where('public_id', $oldId)->value('revoked_at'));
        $this->postJson('/api/activation/session', ['invitation_token' => $old])->assertForbidden()->assertExactJson(['message' => 'Forbidden.']);
        $this->withSession(['account_grant' => $grant])->getJson('/api/activation/policies')->assertForbidden();
        $this->postJson('/api/activation/completion', $this->completion())->assertForbidden();
        $this->start($new);
        $this->postJson('/api/activation/completion', $this->completion())->assertNoContent();
        $this->assertDatabaseCount('point_transactions', 1);
        $this->assertNull($member->user->fresh()->phone_verified_at);
    }

    public function test_explicit_revocation_is_ops_only_and_invalidates_grants_and_downloads(): void
    {
        [$member, $token] = $this->invite();
        $path = '/api/admin/program-members/'.$member->public_id.'/invitations';
        $this->deleteJson($path, ['reason' => 'Cancel'])->assertUnauthorized();
        $this->actingAs($this->member()->user)->deleteJson($path, ['reason' => 'Cancel'])->assertForbidden();
        Auth::guard('web')->logout();
        $this->start($token);
        $grant = $this->app['session']->get('account_grant');
        $this->actingAs($this->admin())->deleteJson($path, ['reason' => 'Cancel approved intake'])->assertNoContent();
        Auth::guard('web')->logout();
        $this->withSession(['account_grant' => $grant])->getJson('/api/activation/agreements')->assertForbidden();
        $this->getJson('/api/activation/agreements/'.Str::uuid().'/download')->assertForbidden();
        $this->postJson('/api/activation/session', ['invitation_token' => $token])->assertForbidden();
        $this->assertSame('inactive', $member->user->fresh()->status);
        $this->assertDatabaseEmpty('point_transactions');
    }

    public function test_invalid_expired_revoked_and_consumed_tokens_have_same_generic_response(): void
    {
        [, $token, $id] = $this->invite();
        $expected = ['message' => 'Forbidden.'];
        $this->postJson('/api/activation/session', ['invitation_token' => str_repeat('0', 64)])->assertForbidden()->assertExactJson($expected);
        foreach (['revoked_at' => now(), 'consumed_at' => now(), 'expires_at' => now()] as $field => $value) {
            DB::table('account_invitations')->where('public_id', $id)->update(['revoked_at' => null, 'consumed_at' => null,
                'expires_at' => now()->addDay(), $field => $value]);
            $this->postJson('/api/activation/session', ['invitation_token' => $token])->assertForbidden()->assertExactJson($expected);
        }
        foreach (['', 'bad', str_repeat('A', 64), ['token']] as $invalid) {
            $this->postJson('/api/activation/session', ['invitation_token' => $invalid])->assertUnprocessable()->assertJsonValidationErrors('invitation_token');
        }
        $this->assertGuest('web');
    }

    public function test_grant_never_extends_invitation_expiry_and_expires_after_15_minutes(): void
    {
        [, $token] = $this->invite();
        $this->start($token);
        $this->travel(15)->minutes();
        $this->getJson('/api/activation/policies')->assertForbidden();
        $this->travel(23)->hours();
        $this->travel(35)->minutes();
        $this->postJson('/api/activation/session', ['invitation_token' => $token])->assertOk()->assertJsonPath('data.expires_in', 600);
        $this->travel(10)->minutes();
        $this->postJson('/api/activation/completion', $this->completion())->assertForbidden();
        $this->postJson('/api/activation/session', ['invitation_token' => $token])->assertForbidden();
        $this->assertDatabaseEmpty('point_transactions');
    }

    public static function ineligibleStates(): array
    {
        return [['account'], ['role'], ['enrollment'], ['joined'], ['onboarded'], ['phone'], ['version'], ['parent']];
    }

    #[DataProvider('ineligibleStates')]
    public function test_every_activation_step_rechecks_account_enrollment_and_invitation(string $state): void
    {
        [$member, $token] = $this->invite();
        $this->start($token);
        match ($state) {
            'account' => $member->user->forceFill(['status' => 'active'])->save(),
            'role' => $member->user->forceFill(['role' => User::OPERATIONAL_ADMIN])->save(),
            'enrollment' => $member->forceFill(['status' => 'rejected'])->save(),
            'joined' => $member->forceFill(['joined_at' => now()])->save(),
            'onboarded' => $member->user->forceFill(['onboarded_at' => now()])->save(),
            'phone' => $member->user->forceFill(['phone_e164' => '+6281234567891'])->save(),
            'version' => $member->user->increment('auth_version'),
            'parent' => DB::table('account_invitations')->update(['program_member_id' => $this->member()->id]),
        };
        $this->getJson('/api/activation/policies')->assertForbidden();
        $this->postJson('/api/activation/completion', $this->completion())->assertForbidden();
        $this->postJson('/api/activation/session', ['invitation_token' => $token])->assertForbidden();
        $this->assertDatabaseEmpty('point_transactions');
    }

    public function test_completion_ignores_privilege_fields_revokes_sessions_and_never_verifies_phone(): void
    {
        [$member, $token] = $this->invite();
        DB::table('sessions')->insert(['id' => 'old-fixture-session', 'user_id' => $member->user_id, 'payload' => '', 'last_activity' => now()->timestamp]);
        $this->start($token);
        $grant = $this->app['session']->get('account_grant');
        $this->postJson('/api/activation/completion', $this->completion(['role' => User::OPERATIONAL_ADMIN,
            'email' => 'attacker@example.test', 'phone' => '+6281234567899', 'phone_verified_at' => now(),
            'auth_version' => 999, 'public_id' => (string) Str::uuid(), 'points' => 9000]))->assertNoContent();
        $user = $member->user->fresh();
        $this->assertSame(User::MEMBER, $user->role);
        $this->assertSame($member->user->email, $user->email);
        $this->assertSame('+6281234567890', $user->phone_e164);
        $this->assertNull($user->phone_verified_at);
        $this->assertSame(1, (int) $user->auth_version);
        $this->assertTrue(Hash::check('SyntheticPassword123!', $user->password));
        $this->assertContains(password_get_info($user->password)['algoName'], ['bcrypt', 'argon2id']);
        $this->assertDatabaseMissing('sessions', ['id' => 'old-fixture-session']);
        $this->assertNull($this->app['session']->get('account_grant'));
        $this->assertGuest('web');
        $this->withSession(['account_grant' => $grant])->postJson('/api/activation/completion', $this->completion())->assertForbidden();
        $this->postJson('/api/activation/session', ['invitation_token' => $token])->assertForbidden();
        $this->assertSame(1, DB::table('point_transactions')->where('event_type', 'onboarding')->count());
        $this->assertSame(50, (int) DB::table('point_transactions')->sum('points_delta'));
        $this->postJson('/api/login', ['email' => $user->email, 'password' => 'SyntheticPassword123!'])->assertOk()->assertJsonPath('data.role', 'member');
    }

    public function test_missing_legal_policy_point_policy_and_short_password_cannot_partially_activate(): void
    {
        [$member, $token, $id] = $this->invite();
        $this->start($token);
        foreach (['Abcdefg1234', str_repeat('A', 73).'1a', str_repeat('é', 36).'1Aa', ['invalid']] as $password) {
            $this->postJson('/api/activation/completion', $this->completion(['password' => $password, 'password_confirmation' => $password]))
                ->assertUnprocessable()->assertJsonValidationErrors('password');
        }
        $this->postJson('/api/activation/completion', $this->completion(['consents' => []]))->assertUnprocessable();
        config(['hai.policies.program_terms' => ['version' => null, 'url' => null]]);
        $this->postJson('/api/activation/completion', $this->completion())->assertServiceUnavailable();
        config(['hai.policies.program_terms' => ['version' => 'v1', 'url' => 'https://example.test/terms']]);
        DB::table('point_rules')->where('event_type', 'onboarding')->update(['is_active' => false]);
        $this->postJson('/api/activation/completion', $this->completion())->assertServiceUnavailable();
        $this->assertDatabaseCount('user_consents', 0);
        $this->assertDatabaseCount('point_transactions', 0);
        $this->assertSame('inactive', $member->user->fresh()->status);
        $this->assertSame('approved', $member->fresh()->status);
        $this->assertNull(DB::table('account_invitations')->where('public_id', $id)->value('consumed_at'));
    }

    public function test_grant_scopes_agreement_download_and_rejects_foreign_internal_and_non_v4_ids(): void
    {
        Storage::fake('local')->put('agreements/private.pdf', '%PDF fixture');
        [$member, $token] = $this->invite();
        $own = $this->insert('agreements', ['program_member_id' => $member->id, 'private_file_key' => 'agreements/private.pdf',
            'document_version' => 'v1', 'status' => 'pending']);
        $foreign = $this->insert('agreements', ['program_member_id' => $this->member()->id, 'private_file_key' => 'agreements/private.pdf',
            'document_version' => 'v1', 'status' => 'pending']);
        $this->start($token);
        $this->getJson('/api/activation/agreements')->assertOk()->assertJsonCount(1, 'data')->assertJsonMissingPath('data.0.private_file_key');
        foreach ([$foreign->public_id, $own->id, Str::uuid7(), strtoupper($own->public_id)] as $id) {
            $this->getJson('/api/activation/agreements/'.$id.'/download')->assertNotFound();
        }
        $this->get('/api/activation/agreements/'.$own->public_id.'/download')->assertOk();
        $this->postJson('/api/activation/completion', $this->completion(['agreements' => [$foreign->public_id => 'v1']]))->assertConflict();
        $this->postJson('/api/activation/completion', $this->completion(['agreements' => [$own->id => 'v1']]))->assertUnprocessable();
        $this->assertDatabaseCount('user_consents', 0);
    }

    public function test_final_audit_failure_rolls_back_password_consent_agreement_reward_and_token_consumption(): void
    {
        [$member, $token, $id] = $this->invite();
        $password = $member->user->password;
        $agreement = $this->insert('agreements', ['program_member_id' => $member->id, 'private_file_key' => 'agreements/fixture.pdf',
            'document_version' => 'v1', 'status' => 'pending']);
        DB::table('sessions')->insert(['id' => 'rollback-session', 'user_id' => $member->user_id, 'payload' => '', 'last_activity' => now()->timestamp]);
        $this->start($token);
        $this->rejectDatabaseInsert('deny_final_activation_audit', 'audit_logs', 'account.activation_completed');
        $payload = $this->completion(['agreements' => [$agreement->public_id => 'v1']]);
        $this->postJson('/api/activation/completion', $payload)->assertInternalServerError()->assertExactJson(['message' => 'Internal Server Error.']);
        $user = $member->user->fresh();
        $this->assertSame($password, $user->password);
        $this->assertSame('inactive', $user->status);
        $this->assertSame(0, (int) $user->auth_version);
        $this->assertSame('approved', $member->fresh()->status);
        $this->assertNull($member->fresh()->joined_at);
        $this->assertNull($user->onboarded_at);
        $this->assertDatabaseCount('user_consents', 0);
        $this->assertDatabaseCount('point_transactions', 0);
        $this->assertDatabaseHas('sessions', ['id' => 'rollback-session']);
        $this->assertDatabaseHas('agreements', ['id' => $agreement->id, 'status' => 'pending', 'accepted_at' => null]);
        $this->assertDatabaseHas('account_invitations', ['public_id' => $id, 'consumed_at' => null, 'revoked_at' => null]);
        DB::unprepared('DROP TRIGGER deny_final_activation_audit');
        $this->postJson('/api/activation/completion', $payload)->assertNoContent();
        $this->assertDatabaseCount('point_transactions', 1);
    }

    public function test_closed_legacy_routes_and_legacy_grants_cannot_reset_password_or_bypass_phone_validation(): void
    {
        $member = $this->member();
        $before = $member->user->only(['password', 'phone_e164', 'auth_version']);
        foreach (['/api/register', '/register', '/api/activation/otp', '/api/activation/verification',
            '/api/account-recovery', '/api/member/phone-change', '/forgot-password', '/reset-password'] as $path) {
            $expected = $path === '/register' ? 405 : 404;
            $this->postJson($path, ['phone' => '081234567890', 'code' => '123456'])->assertStatus($expected);
            $this->actingAs($member->user)->postJson($path)->assertStatus($expected);
        }
        $this->withSession(['account_grant' => ['user_id' => $member->user_id, 'membership_id' => null,
            'purpose' => 'recovery', 'auth_version' => 0, 'expires' => now()->addMinutes(15)->timestamp]])
            ->postJson('/api/activation/completion', $this->completion())->assertForbidden();
        $this->assertSame($before, $member->user->fresh()->only(array_keys($before)));
        $this->assertDatabaseEmpty('outbound_messages');
        $this->actingAs($member->user)->patchJson('/api/member/profile', ['phone' => 'invalid'])->assertUnprocessable();
    }

    public function test_csrf_session_rotation_and_login_grant_separation(): void
    {
        [$member, $token] = $this->invite();
        $this->app->bind(PreventRequestForgery::class, fn ($app) => new class($app, $app['encrypter']) extends PreventRequestForgery
        {
            protected function runningUnitTests(): bool
            {
                return false;
            }
        });
        $this->get('/api/csrf-cookie')->assertNoContent();
        $this->postJson('/api/activation/session', ['invitation_token' => $token])->assertStatus(419);
        $oldId = $this->app['session']->getId();
        $oldCsrf = $this->app['session']->token();
        $this->postJson('/api/activation/session', ['invitation_token' => $token], ['X-CSRF-TOKEN' => $oldCsrf])->assertOk();
        $this->assertNotSame($oldId, $this->app['session']->getId());
        $this->assertNotSame($oldCsrf, $this->app['session']->token());
        $this->getJson('/api/me')->assertUnauthorized();
        $this->postJson('/api/activation/completion', $this->completion(), ['X-CSRF-TOKEN' => $oldCsrf])->assertStatus(419);
        $this->postJson('/api/activation/completion', $this->completion(), ['X-CSRF-TOKEN' => $this->app['session']->token()])->assertNoContent();
        $this->assertLoginSessionLifecycle($member->user);
        $admin = $this->admin();
        $admin->forceFill(['password' => Hash::make('SyntheticPassword123!')])->save();
        $this->assertLoginSessionLifecycle($admin);
    }

    private function assertLoginSessionLifecycle(User $user): void
    {
        $this->get('/api/csrf-cookie')->assertNoContent();
        $session = $this->app['request']->session();
        $oldId = $session->getId();
        $oldCsrf = $session->token();
        $this->postJson('/api/login', ['email' => $user->email, 'password' => 'SyntheticPassword123!'],
            ['X-CSRF-TOKEN' => $oldCsrf])->assertOk()->assertJsonPath('data.role', $user->role);

        $session = $this->app['request']->session();
        $loginId = $session->getId();
        $loginCsrf = $session->token();
        $this->assertNotSame($oldId, $loginId);
        $this->assertNotSame($oldCsrf, $loginCsrf);
        $this->assertNull($session->get('account_grant'));
        $this->getJson('/api/me')->assertOk()->assertJsonPath('data.role', $user->role);
        $this->deleteJson('/api/session', [], ['X-CSRF-TOKEN' => $oldCsrf])->assertStatus(419);
        $this->assertAuthenticatedAs($user, 'web');

        $this->deleteJson('/api/session', [], ['X-CSRF-TOKEN' => $loginCsrf])->assertNoContent();
        $this->assertNotSame($loginId, $session->getId());
        $this->assertNotSame($loginCsrf, $session->token());
        $this->getJson('/api/me')->assertUnauthorized();
    }

    public static function loginRoles(): array
    {
        return [[User::MEMBER], [User::OPERATIONAL_ADMIN]];
    }

    #[DataProvider('loginRoles')]
    public function test_login_destroys_persisted_session_and_rejects_old_cookie(string $role): void
    {
        $user = $role === User::MEMBER ? $this->member()->user : $this->admin();
        $user->forceFill(['password' => Hash::make('SyntheticPassword123')])->save();
        config(['session.driver' => 'database']);
        $this->app['session']->forgetDrivers();
        $this->app->forgetInstance('session.store');
        $this->withCredentials();
        $this->app->bind(PreventRequestForgery::class, fn ($app) => new class($app, $app['encrypter']) extends PreventRequestForgery
        {
            protected function runningUnitTests(): bool
            {
                return false;
            }
        });
        $cookie = config('session.cookie');
        $this->get('/api/csrf-cookie')->assertNoContent();
        $oldId = $this->app['session']->getId();
        $oldCsrf = $this->app['session']->token();
        $this->assertDatabaseHas('sessions', ['id' => $oldId]);
        $this->withCookie($cookie, $oldId)->postJson('/api/login', [
            'email' => $user->email, 'password' => 'SyntheticPassword123',
        ], ['X-CSRF-TOKEN' => $oldCsrf])->assertOk()->assertJsonPath('data.role', $role);
        $newId = $this->app['session']->getId();
        $this->assertNotSame($oldId, $newId);
        $this->assertDatabaseMissing('sessions', ['id' => $oldId]);
        $this->assertDatabaseHas('sessions', ['id' => $newId, 'user_id' => $user->id]);

        Auth::forgetGuards();
        $this->app['session']->forgetDrivers();
        $this->app->forgetInstance('session.store');
        $this->withCookie($cookie, $oldId)->getJson('/api/me')->assertUnauthorized();
        $this->withCookie($cookie, $oldId)->deleteJson('/api/session', [], ['X-CSRF-TOKEN' => $oldCsrf])->assertUnauthorized();

        Auth::forgetGuards();
        $this->app['session']->forgetDrivers();
        $this->app->forgetInstance('session.store');
        $this->withCookie($cookie, $newId)->getJson('/api/me')->assertOk()->assertJsonPath('data.role', $role);
        $csrf = $this->app['session']->token();
        $this->deleteJson('/api/session', [], ['X-CSRF-TOKEN' => $oldCsrf])->assertStatus(419);
        $this->deleteJson('/api/session', [], ['X-CSRF-TOKEN' => $csrf])->assertNoContent();
        $this->assertDatabaseMissing('sessions', ['id' => $newId]);
        Auth::forgetGuards();
        $this->app['session']->forgetDrivers();
        $this->app->forgetInstance('session.store');
        $this->withCookie($cookie, $newId)->getJson('/api/me')->assertUnauthorized();
    }

    public function test_activation_and_admin_invitation_rate_limits_preserve_retry_headers(): void
    {
        for ($i = 0; $i < 10; $i++) {
            $this->postJson('/api/activation/session', ['invitation_token' => str_repeat('0', 64)])->assertForbidden();
        }
        $this->postJson('/api/activation/session', ['invitation_token' => str_repeat('1', 64)])->assertTooManyRequests()->assertHeader('Retry-After');
        $member = $this->candidate();
        $this->actingAs($this->admin());
        for ($i = 0; $i < 5; $i++) {
            $this->postJson('/api/admin/program-members/'.$member->public_id.'/invitations', ['reason' => 'Rate fixture'])->assertCreated();
        }
        $this->postJson('/api/admin/program-members/'.$member->public_id.'/invitations', ['reason' => 'Rate fixture'])
            ->assertTooManyRequests()->assertHeader('Retry-After');
        $this->assertSame(1, DB::table('account_invitations')->whereNull('revoked_at')->count());
    }

    public function test_unknown_inactive_and_ineligible_login_fail_identically(): void
    {
        $inactive = $this->candidate()->user;
        $ineligible = User::factory()->create(['status' => 'active']);
        $responses = [];
        foreach (['unknown@example.test', $inactive->email, $ineligible->email] as $email) {
            $responses[] = $this->postJson('/api/login', ['email' => $email, 'password' => 'password'])->assertUnprocessable()->json();
        }
        $this->assertSame($responses[0], $responses[1]);
        $this->assertSame($responses[0], $responses[2]);
        $this->assertGuest('web');
    }
}
