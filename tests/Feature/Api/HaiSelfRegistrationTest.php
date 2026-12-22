<?php

namespace Tests\Feature\Api;

use App\Models\Program;
use App\Models\ProgramMember;
use App\Models\User;
use App\Support\PublicId;
use Illuminate\Foundation\Http\Middleware\PreventRequestForgery;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Storage;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\Support\ApiTestLog;

class HaiSelfRegistrationTest extends HaiApiTestCase
{
    private function start(?Program $program = null): array
    {
        $program ??= $this->program(['status' => 'active']);
        config(['hai.registration' => ['program_id' => $program->public_id, 'start_date' => '2026-11-01', 'end_date' => '2027-01-29']]);
        $this->getJson('/api/registration/context')->assertOk()->assertJsonPath('data.policies.progress_data.version', 'v1');

        return [null, null, $program];
    }

    private function payload(array $extra = []): array
    {
        return $extra + ['name' => 'Self Registered KOL', 'email' => ' New.Kol@Example.TEST ', 'phone' => '0812-3456-7890',
            'password' => 'SyntheticPassword123!', 'password_confirmation' => 'SyntheticPassword123!',
            'gender' => 'female',
            'initial_weight_kg' => '63.25', 'initial_height_cm' => '167.50',
            'consents' => ['program_terms' => ['version' => 'v1', 'accepted' => true],
                'progress_data' => ['version' => 'v1', 'accepted' => true]]];
    }

    private function register(): ProgramMember
    {
        $this->start();
        $this->postJson('/api/registration', $this->payload())->assertCreated()->assertExactJson(['data' => ['status' => 'active', 'enrollment_status' => 'enrolled']]);

        return ProgramMember::query()->whereNotNull('self_registered_at')->firstOrFail();
    }

    public function test_registration_is_active_atomic_private_and_uses_only_server_program_and_dates(): void
    {
        $member = $this->register();
        $user = $member->user;
        $this->assertSame('active', $user->status);
        $this->assertSame(User::MEMBER, $user->role);
        $this->assertSame('new.kol@example.test', $user->email);
        $this->assertSame('+6281234567890', $user->phone_e164);
        $this->assertSame('female', $user->gender);
        $this->assertTrue(Hash::check('SyntheticPassword123!', $user->password));
        $this->assertNull($user->phone_verified_at);
        $this->assertNotNull($user->onboarded_at);
        $this->assertSame('active', $member->status);
        $this->assertNotNull($member->joined_at);
        $this->assertSame('63.25', $member->initial_weight_kg);
        $this->assertSame('167.50', $member->initial_height_cm);
        $this->assertSame('2026-11-28', $member->start_date);
        $this->assertSame('2027-02-25', $member->end_date);
        $this->assertDatabaseCount('user_consents', 2);
        $this->assertDatabaseCount('point_transactions', 1);
        $this->assertDatabaseEmpty('notifications');
        $this->assertDatabaseEmpty('account_invitations');
        $this->assertAuthenticatedAs($user);
        $this->assertNotNull(session('auth_version'));
        $this->assertSame((int) $user->auth_version, (int) session('auth_version'));
        $this->getJson('/api/csrf-cookie')->assertNoContent();
        $this->getJson('/api/me')->assertOk()->assertJsonPath('data.id', $user->public_id)
            ->assertJsonPath('data.role', 'member');
        $registrationPolicies = $this->getJson('/api/registration/context')->assertOk()->json('data.policies');
        $profilePolicies = collect($this->getJson('/api/member/consents')->assertOk()->json('data'))->keyBy('type');
        foreach (['program_terms', 'progress_data'] as $type) {
            $this->assertSame($registrationPolicies[$type]['document'], $profilePolicies[$type]['document']);
            $this->assertTrue($profilePolicies[$type]['accepted']);
        }
        $this->assertNull(DB::table('kol_registrations')->sole()->initial_weight_kg);
        $this->assertMatchesRegularExpression('/\A'.PublicId::PATTERN.'\z/', DB::table('kol_registrations')->sole()->public_id);
        $this->assertStringNotContainsString('63.25', json_encode($member));
        $this->assertStringNotContainsString('63.25', json_encode(DB::table('audit_logs')->get()));
        $sanitized = json_encode(ApiTestLog::sanitize(['initial_weight_kg' => '63.25', 'initial_height_cm' => '167.50']));
        $this->assertStringNotContainsString('63.25', $sanitized);
        $this->assertStringNotContainsString('167.50', $sanitized);
    }

    public static function invalidInputs(): array
    {
        return [
            ['gender', null], ['gender', ''], ['gender', 'other'],
            ['initial_weight_kg', '19.99'], ['initial_weight_kg', '350.01'], ['initial_weight_kg', '63.251'],
            ['initial_weight_kg', 'NaN'], ['initial_weight_kg', '2e1'], ['initial_weight_kg', null],
            ['initial_height_cm', '79.99'], ['initial_height_cm', '250.01'], ['initial_height_cm', '167.501'],
            ['initial_height_cm', []], ['initial_height_cm', null], ['email', 'invalid'], ['phone', '+14155550123'],
            ['password', 'weak'], ['password', []], ['password_confirmation', 'different'], ['name', ''], ['consents', []],
        ];
    }

    #[DataProvider('invalidInputs')]
    public function test_invalid_registration_writes_nothing(string $field, mixed $value): void
    {
        $this->start();
        $this->postJson('/api/registration', $this->payload([$field => $value]))->assertUnprocessable();
        $this->assertDatabaseEmpty('program_members');
        $this->assertDatabaseMissing('users', ['email' => 'new.kol@example.test']);
        $this->assertDatabaseEmpty('user_consents');
    }

    public function test_registration_requires_gender_in_request(): void
    {
        $this->start();
        $payload = $this->payload();
        unset($payload['gender']);
        $this->postJson('/api/registration', $payload)->assertUnprocessable()->assertJsonValidationErrors('gender');
        $this->assertDatabaseEmpty('users');
    }

    public function test_technical_measurement_boundaries_and_maximum_two_decimal_places(): void
    {
        foreach ([['20', '80'], ['350.00', '250.00']] as $index => [$weight, $height]) {
            $this->start();
            $this->postJson('/api/registration', $this->payload(['email' => "boundary$index@example.test", 'phone' => '08123456789'.$index,
                'initial_weight_kg' => $weight, 'initial_height_cm' => $height]))->assertCreated();
            $this->deleteJson('/api/session')->assertNoContent();
        }
        $this->assertDatabaseCount('program_members', 2);
    }

    public function test_duplicate_canonical_email_phone_and_legacy_email_cannot_create_another_account(): void
    {
        $this->register();
        $this->deleteJson('/api/session')->assertNoContent();
        $this->start();
        $this->postJson('/api/registration', $this->payload(['email' => 'NEW.KOL@example.test', 'phone' => '+6289999999999']))->assertConflict();
        $this->postJson('/api/registration', $this->payload(['email' => 'second@example.test', 'phone' => '+62 812 3456 7890']))->assertConflict();
        User::factory()->create(['email' => 'Legacy.Case@example.test']);
        $this->postJson('/api/registration', $this->payload(['email' => 'legacy.case@example.test', 'phone' => '+6289999999999']))->assertConflict();
        $this->assertDatabaseCount('program_members', 1);
        $this->assertDatabaseCount('user_consents', 2);
    }

    public function test_payload_cannot_control_role_status_program_dates_identifiers_or_points(): void
    {
        $this->start();
        foreach (['role', 'status', 'program_id', 'start_date', 'end_date', 'user_id', 'public_id', 'points', 'joined_at'] as $field) {
            $this->postJson('/api/registration', $this->payload([$field => 'injected']))->assertUnprocessable();
        }
        $this->assertDatabaseEmpty('program_members');
        $this->assertDatabaseEmpty('point_transactions');
    }

    public function test_consent_versions_password_bytes_and_unavailable_policy_fail_closed(): void
    {
        $this->start();
        $this->getJson('/api/registration/context')->assertOk()->assertJsonPath('data.policies.program_terms.version', 'v1');
        $this->postJson('/api/registration', $this->payload(['consents' => [
            'program_terms' => ['version' => 'v1', 'accepted' => true],
            'progress_data' => ['version' => 'old', 'accepted' => true]]]))->assertConflict();
        $password = str_repeat('é', 31).'Abc12345678';
        $this->postJson('/api/registration', $this->payload(['password' => $password, 'password_confirmation' => $password]))
            ->assertUnprocessable()->assertJsonValidationErrors('password');
        config(['hai.policies.progress_data.version' => null]);
        $this->postJson('/api/registration', $this->payload())->assertServiceUnavailable();
        $this->assertDatabaseEmpty('program_members');
    }

    public function test_no_program_does_not_block_registration_login_or_private_baseline_and_later_enrolls_once(): void
    {
        config(['hai.registration' => []]);
        $this->getJson('/api/registration/context')->assertOk()->assertJsonPath('data.program', null);
        $this->postJson('/api/registration', $this->payload())->assertCreated()->assertJsonPath('data.enrollment_status', 'no_active_program');
        $this->assertDatabaseEmpty('program_members');
        $this->assertDatabaseEmpty('point_transactions');
        $this->getJson('/api/me')->assertOk()->assertJsonPath('data.role', 'member');
        $this->getJson('/api/member/programs')->assertOk()->assertJsonCount(0, 'data');
        $this->getJson('/api/member/profile')->assertOk();
        $this->getJson('/api/member/registration')->assertOk()->assertExactJson(['data' => ['initial_weight_kg' => '63.25', 'initial_height_cm' => '167.50']]);
        $this->travel(2)->days();
        $this->start();
        $this->deleteJson('/api/session')->assertNoContent();
        $this->postJson('/api/login', ['email' => 'new.kol@example.test', 'password' => 'SyntheticPassword123!'])->assertOk();
        $this->getJson('/api/member/programs')->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.status', 'active');
        $this->getJson('/api/member/programs')->assertOk();
        $this->assertDatabaseCount('program_members', 1);
        $this->assertDatabaseCount('point_transactions', 1);
        $this->assertNull(DB::table('kol_registrations')->sole()->initial_weight_kg);
        $this->assertSame('63.25', ProgramMember::query()->sole()->initial_weight_kg);
        $this->assertSame('2026-11-30', ProgramMember::query()->sole()->start_date);
        $this->assertSame('2027-02-27', ProgramMember::query()->sole()->end_date);
    }

    public function test_audit_failure_rolls_back_registration_and_same_context_can_retry(): void
    {
        $this->start();
        $this->rejectDatabaseInsert('fail_registration', 'audit_logs', 'account.self_registered');
        $this->postJson('/api/registration', $this->payload())->assertInternalServerError()->assertExactJson(['message' => 'Internal Server Error.']);
        $this->assertDatabaseEmpty('program_members');
        $this->assertDatabaseEmpty('user_consents');
        $this->assertDatabaseMissing('users', ['email' => 'new.kol@example.test']);
        DB::statement('DROP TRIGGER fail_registration');
        $this->postJson('/api/registration', $this->payload())->assertCreated();
    }

    public function test_registration_login_dashboard_logout_and_repeated_enrollment_credit_once(): void
    {
        $member = $this->register();
        $joined = $member->joined_at;
        $this->getJson('/api/me')->assertOk()->assertJsonPath('data.id', $member->user->public_id);
        $this->getJson('/api/member/programs/'.$member->public_id.'/home')->assertOk();
        $this->postJson('/api/login', ['email' => 'NEW.KOL@example.test', 'password' => 'SyntheticPassword123!'])->assertOk()->assertJsonPath('data.role', 'member');
        $this->getJson('/api/member/programs/'.$member->public_id.'/home')->assertOk()
            ->assertJsonPath('data.wallet_balance', 50)->assertJsonPath('data.day', 1)->assertJsonPath('data.checkin_dates', []);
        $this->getJson('/api/member/programs')->assertOk();
        $this->getJson('/api/member/programs')->assertOk();
        $this->assertSame($joined, $member->fresh()->joined_at);
        $this->assertDatabaseCount('point_transactions', 1);
        $this->postJson('/api/registration', $this->payload())->assertConflict();
        $this->deleteJson('/api/session')->assertNoContent();
        $this->getJson('/api/me')->assertUnauthorized();
    }

    public function test_existing_pending_agreement_completion_is_atomic_and_once(): void
    {
        $member = $this->register();
        $member->forceFill(['status' => 'approved', 'joined_at' => null])->save();
        $member->user->forceFill(['onboarded_at' => null])->save();
        DB::table('point_transactions')->delete();
        $agreement = $this->insert('agreements', ['program_member_id' => $member->id, 'document_version' => 'contract-v1',
            'private_file_key' => 'agreements/synthetic.pdf', 'status' => 'pending']);
        $this->actingAs($member->user->fresh());
        $this->getJson('/api/member/programs/'.$member->public_id.'/home')->assertForbidden();
        $this->getJson('/api/member/programs/'.$member->public_id.'/agreements')->assertOk();
        $url = '/api/member/programs/'.$member->public_id.'/agreements/'.$agreement->public_id.'/acceptance';
        $data = ['accepted' => true, 'document_version' => 'contract-v1'];
        DB::table('point_rules')->where('event_type', 'onboarding')->update(['is_active' => false]);
        $this->postJson($url, $data)->assertServiceUnavailable();
        $this->assertDatabaseHas('agreements', ['id' => $agreement->id, 'status' => 'pending']);
        DB::table('point_rules')->where('event_type', 'onboarding')->update(['is_active' => true]);
        $this->postJson($url, $data)->assertNoContent();
        $this->postJson($url, $data)->assertNoContent();
        $this->assertSame('active', $member->fresh()->status);
        $this->assertDatabaseCount('point_transactions', 1);
    }

    public function test_registration_rolls_back_account_enrollment_measurements_and_consents_if_points_fail(): void
    {
        $this->start();
        DB::table('point_rules')->where('event_type', 'onboarding')->update(['is_active' => false]);
        $this->postJson('/api/registration', $this->payload())->assertServiceUnavailable();
        $this->assertDatabaseMissing('users', ['email' => 'new.kol@example.test']);
        foreach (['program_members', 'kol_registrations', 'user_consents', 'point_transactions'] as $table) {
            $this->assertDatabaseEmpty($table);
        }
    }

    public function test_changed_policy_requires_reacceptance_and_does_not_duplicate_onboarding(): void
    {
        $member = $this->register();
        config(['hai.policies.program_terms.version' => 'v2']);
        $this->actingAs($member->user->fresh())->getJson('/api/member/programs/'.$member->public_id.'/home')->assertForbidden();
        $this->postJson('/api/member/consents/program_terms', ['version' => 'v2', 'accepted' => true])->assertNoContent();
        $this->getJson('/api/member/programs/'.$member->public_id.'/home')->assertOk();
        $this->assertDatabaseCount('point_transactions', 1);
    }

    public function test_server_cohort_must_be_active_current_valid_and_exact_duration(): void
    {
        [, , $program] = $this->start();
        $valid = config('hai.registration');
        foreach ([['start_date' => '2026-02-30'], ['end_date' => '2027-01-28'], ['program_id' => '1'],
            ['start_date' => '2027-01-01', 'end_date' => '2027-03-31'], ['end_date' => '2026-10-01']] as $invalid) {
            config(['hai.registration' => array_replace($valid, $invalid)]);
            $this->getJson('/api/registration/context')->assertOk()->assertJsonPath('data.program', null);
        }
        config(['hai.registration' => $valid]);
        $program->forceFill(['status' => 'archived'])->save();
        $this->postJson('/api/registration', $this->payload())->assertCreated()->assertJsonPath('data.enrollment_status', 'no_active_program');
        $this->assertDatabaseEmpty('program_members');
    }

    public function test_private_measurements_owner_only_export_erasure_retention_and_legacy_null(): void
    {
        Storage::fake('local');
        $member = $this->register();
        $this->actingAs($this->admin())->patchJson('/api/admin/program-members/'.$member->public_id.'/approval', ['reason' => 'Reviewed'])->assertNoContent();
        $base = '/api/member/programs/'.$member->public_id;
        $this->getJson($base.'/initial-measurements')->assertForbidden();
        foreach (['/api/admin/program-members', '/api/admin/programs/'.$member->program->public_id.'/participation'] as $url) {
            $response = $this->getJson($url)->assertOk();
            $this->assertStringNotContainsString('initial_weight', $response->getContent());
            $this->assertStringNotContainsString('63.25', $response->getContent());
        }
        $csv = $this->get('/api/admin/programs/'.$member->program->public_id.'/participation/export')->assertOk()->streamedContent();
        $this->assertStringNotContainsString('63.25', $csv);
        $other = $this->member();
        $this->consent($other, 'program_terms', 'progress_data');
        $this->actingAs($other->user)->getJson($base.'/initial-measurements')->assertNotFound();
        $this->actingAs($member->user->fresh())->getJson($base.'/initial-measurements')->assertOk()
            ->assertExactJson(['data' => ['initial_weight_kg' => '63.25', 'initial_height_cm' => '167.50']]);
        $privacy = $this->postJson($base.'/privacy-requests', ['type' => 'export', 'idempotency_key' => 'export-initial'])->assertCreated()->json('data.id');
        $this->actingAs($other->user)->getJson($base.'/privacy-requests/'.$privacy.'/export')->assertNotFound();
        $this->actingAs($member->user->fresh());
        $this->deleteJson('/api/member/consents/progress_data')->assertNoContent();
        $export = $this->get($base.'/privacy-requests/'.$privacy.'/export')->assertOk()->streamedContent();
        $this->assertStringContainsString('initial_measurements,1,initial_weight_kg,63.25', $export);
        $this->postJson($base.'/privacy-requests', ['type' => 'delete_tracker', 'idempotency_key' => 'delete-initial'])->assertUnprocessable();
        $this->insert('privacy_requests', ['program_member_id' => $member->id, 'type' => 'delete_tracker',
            'idempotency_key' => 'legacy-delete-initial', 'status' => 'pending', 'created_at' => now()]);
        $this->artisan('hai:maintenance')->assertSuccessful();
        $this->assertNull($member->fresh()->initial_weight_kg);
        $this->assertNull($member->fresh()->initial_height_cm);
        $member->forceFill(['initial_weight_kg' => '63.25', 'initial_height_cm' => '167.50',
            'start_date' => now()->subDays(270)->toDateString(), 'end_date' => now()->subDays(181)->toDateString()])->save();
        $this->artisan('hai:maintenance')->assertSuccessful();
        $this->assertNull($member->fresh()->initial_weight_kg);
        $legacy = $this->member();
        $this->assertNull($legacy->fresh()->initial_height_cm);
        $this->assertNull($legacy->fresh()->self_registered_at);
    }

    public function test_admin_lists_accounts_without_health_and_retired_link_endpoints_cannot_write(): void
    {
        config(['hai.registration' => []]);
        $this->postJson('/api/registration', $this->payload())->assertCreated();
        $this->getJson('/api/admin/kol-accounts')->assertForbidden();
        $user = User::query()->where('email', 'new.kol@example.test')->sole();
        $this->actingAs($user)->getJson('/api/admin/kol-accounts')->assertForbidden();
        $this->postJson('/api/admin/member-accounts', $this->payload())->assertNotFound();
        $this->actingAs($this->admin())->getJson('/api/admin/kol-accounts')->assertOk()
            ->assertJsonStructure(['data' => [['id', 'name', 'status']], 'current_page', 'per_page']);
        $this->getJson('/api/member/registration')->assertForbidden();
        $this->deleteJson('/api/member/registration')->assertForbidden();
        $this->postJson('/api/admin/registration-links', [])->assertNotFound();
        $this->postJson('/api/registration/context', [])->assertMethodNotAllowed();
        $this->assertDatabaseEmpty('registration_links');
        $this->assertDatabaseEmpty('outbound_messages');
    }

    public function test_ranking_excludes_private_initial_measurements(): void
    {
        $member = $this->register();
        $this->actingAs($this->admin())->patchJson('/api/admin/program-members/'.$member->public_id.'/approval', ['reason' => 'Reviewed'])->assertNoContent();
        $member->user->forceFill(['display_name' => 'Public display'])->save();
        $this->consent($member, 'leaderboard_display');
        config(['hai.leaderboard' => ['week_start' => 'monday', 'tie_rule' => 'shared_rank', 'limit' => 25]]);
        DB::table('point_transactions')->insert(['program_member_id' => $member->id, 'event_type' => 'daily_checkin', 'points_delta' => 10,
            'ranking_eligible' => true, 'ranking_date' => now('Asia/Jakarta')->toDateString(), 'idempotency_key' => 'test-ranking', 'created_at' => now()]);
        $response = $this->getJson('/api/admin/programs/'.$member->program->public_id.'/leaderboard?period=weekly')->assertOk()
            ->assertJsonPath('data.0.display_name', $member->user->name);
        $this->assertSame(['rank', 'display_name', 'points', 'is_self'], array_keys($response->json('data.0')));
        $this->assertStringNotContainsString('63.25', $response->getContent());
        $this->assertStringNotContainsString('167.50', $response->getContent());
    }

    public function test_registration_csrf_and_rate_limit_are_enforced(): void
    {
        $this->app->bind(PreventRequestForgery::class, fn ($app) => new class($app, $app['encrypter']) extends PreventRequestForgery
        {
            protected function runningUnitTests(): bool
            {
                return false;
            }
        });
        $this->get('/api/csrf-cookie')->assertNoContent();
        $this->postJson('/api/registration', $this->payload())->assertStatus(419);
        $this->postJson('/api/registration', $this->payload())->assertStatus(419);
        $headers = ['X-CSRF-TOKEN' => $this->app['session']->token()];
        $this->travel(1)->minutes();
        for ($i = 0; $i < 10; $i++) {
            $this->postJson('/api/registration', [], $headers)->assertUnprocessable();
        }
        $this->postJson('/api/registration', [], $headers)->assertTooManyRequests()->assertHeader('Retry-After');
    }

    public function test_unenrolled_baseline_owner_erasure_retention_and_suspension_guard(): void
    {
        config(['hai.registration' => []]);
        $this->postJson('/api/registration', $this->payload())->assertCreated();
        $owner = User::query()->where('email', 'new.kol@example.test')->sole();
        $other = $this->member();
        $this->actingAs($other->user)->getJson('/api/member/registration')->assertNotFound();
        $this->actingAs($owner)->deleteJson('/api/member/registration')->assertNoContent();
        $this->getJson('/api/member/registration')->assertOk()->assertJsonPath('data.initial_weight_kg', null);
        DB::table('kol_registrations')->update(['initial_weight_kg' => '63.25', 'created_at' => now()->subDays(181)]);
        $this->artisan('hai:maintenance')->assertSuccessful();
        $this->assertNull(DB::table('kol_registrations')->sole()->initial_weight_kg);
        $owner->forceFill(['status' => 'suspended'])->save();
        Auth::guard('web')->logout();
        $this->postJson('/api/login', ['email' => $owner->email, 'password' => 'SyntheticPassword123!'])->assertUnprocessable();
    }

    public function test_admin_enrollment_of_open_account_needs_no_account_approval_and_cannot_bypass_suspension(): void
    {
        config(['hai.registration' => []]);
        $this->postJson('/api/registration', $this->payload())->assertCreated();
        $user = User::query()->where('email', 'new.kol@example.test')->sole();
        $program = $this->program(['status' => 'active']);
        $this->actingAs($this->admin())->postJson('/api/admin/program-members', ['user_id' => $user->public_id,
            'program_id' => $program->public_id, 'start_date' => '2026-11-01', 'end_date' => '2027-01-29'])
            ->assertCreated()->assertJsonPath('data.status', 'active');
        $member = $user->programMemberships()->sole();
        $this->assertSame('2026-11-28', $member->start_date);
        $this->assertSame('2027-02-25', $member->end_date);
        $this->assertSame('63.25', $member->initial_weight_kg);
        $this->assertDatabaseCount('point_transactions', 1);
        $this->postJson('/api/admin/program-members/'.$member->public_id.'/transitions', ['status' => 'suspended', 'reason' => 'Operational suspension'])->assertNoContent();
        $this->actingAs($user)->getJson('/api/member/programs/'.$member->public_id.'/home')->assertNotFound();
        $this->getJson('/api/member/programs')->assertOk()->assertJsonPath('data.0.status', 'suspended');
        $this->assertDatabaseCount('program_members', 1);
        $this->assertDatabaseCount('point_transactions', 1);
    }
}
