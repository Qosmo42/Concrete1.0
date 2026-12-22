<?php

namespace Tests\Feature\Api;

use App\Models\ProgramMember;
use App\Models\User;
use App\Support\PublicId;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\URL;
use Illuminate\Support\Str;
use Mockery;
use Tests\Support\RefreshIsolatedDatabase as RefreshDatabase;
use Tests\TestCase;

class HaiSecurityTest extends TestCase
{
    use RefreshDatabase;

    public function test_security_headers_cover_web_api_errors_and_production_https(): void
    {
        $this->get('/')->assertOk()
            ->assertHeader('Content-Security-Policy', "base-uri 'self'; object-src 'none'; form-action 'self'; frame-ancestors 'none'")
            ->assertHeader('X-Frame-Options', 'DENY')
            ->assertHeader('X-Content-Type-Options', 'nosniff')
            ->assertHeader('Referrer-Policy', 'strict-origin-when-cross-origin')
            ->assertHeader('Permissions-Policy', 'geolocation=(), microphone=(), payment=()')
            ->assertHeaderMissing('Strict-Transport-Security');
        $this->getJson('/api/me')->assertUnauthorized()
            ->assertHeader('Content-Security-Policy')
            ->assertHeader('X-Frame-Options', 'DENY');

        config(['app.env' => 'production']);
        $production = $this->get('https://localhost/')->assertOk();
        $production
            ->assertHeader('Strict-Transport-Security', 'max-age=31536000');
        $this->assertStringContainsString("script-src 'self'", $production->headers->get('Content-Security-Policy'));
        $this->get('http://localhost/')->assertHeaderMissing('Strict-Transport-Security');
    }

    public function test_routes_and_write_payloads_accept_only_public_v4_identifiers(): void
    {
        $admin = $this->operationalAdmin();
        $member = $this->member();
        $good = ['user_id' => $member->user->public_id, 'program_id' => $member->program->public_id,
            'start_date' => '2026-11-01', 'end_date' => '2027-01-29'];

        $this->actingAs($admin);
        foreach ([$member->id, (string) Str::uuid7(), 'bad-id', Str::upper($member->public_id)] as $bad) {
            $this->getJson("/api/admin/program-members/{$bad}/wallet")->assertNotFound()
                ->assertExactJson(['message' => 'Not Found.']);
        }

        $this->getJson('/api/admin/program-members/'.Str::uuid().'/wallet')->assertNotFound()
            ->assertExactJson(['message' => 'Not Found.']);
        $this->getJson("/api/admin/program-members/{$member->public_id}/wallet")->assertOk();
        $this->postJson('/api/admin/program-members', array_replace($good, ['user_id' => $member->user_id]))
            ->assertUnprocessable()->assertJsonValidationErrors('user_id');
        $this->postJson('/api/admin/program-members', array_replace($good, ['program_id' => (string) Str::uuid7()]))
            ->assertUnprocessable()->assertJsonValidationErrors('program_id');
        $this->postJson('/api/admin/program-members', array_replace($good, ['user_id' => [$member->user->public_id]]))
            ->assertUnprocessable()->assertJsonValidationErrors('user_id');
        $this->assertDatabaseCount('program_members', 1);
    }

    public function test_admin_serialization_uses_public_ids_for_relationships_and_csv(): void
    {
        $member = $this->member();
        $this->actingAs($this->operationalAdmin())->getJson('/api/admin/program-members')->assertOk()
            ->assertJsonPath('data.0.id', $member->public_id)
            ->assertJsonPath('data.0.user_id', $member->user->public_id)
            ->assertJsonPath('data.0.user.id', $member->user->public_id)
            ->assertJsonPath('data.0.program_id', $member->program->public_id)
            ->assertJsonPath('data.0.program.id', $member->program->public_id)
            ->assertJsonMissingPath('data.0.referral_code');

        $csv = $this->get("/api/admin/programs/{$member->program->public_id}/participation/export")
            ->assertOk()->streamedContent();
        $rows = explode("\n", trim($csv));
        $row = str_getcsv($rows[1], escape: '');
        $this->assertSame($member->public_id, $row[0]);
        $this->assertCount(17, $row);
    }

    public function test_valid_photos_and_signatures_still_require_role_ownership_and_the_correct_parent(): void
    {
        Storage::fake('local')->put('progress-photos/test.png', 'image fixture');
        $owner = $this->member();
        $other = $this->member($owner->program_id);
        $id = DB::table('progress_photos')->insertGetId([
            'program_member_id' => $owner->id,
            'captured_on' => '2026-11-27',
            'angle' => 'front',
            'uploaded_at' => now(),
            'private_file_key' => 'progress-photos/test.png',
        ]);
        $photo = DB::table('progress_photos')->where('id', $id)->value('public_id');
        $this->assertMatchesRegularExpression('/\A'.PublicId::PATTERN.'\z/', $photo);
        $this->allowTracker($owner, $other);

        $url = URL::temporarySignedRoute('member.progress-photos.download', now()->addMinutes(5),
            ['membership' => $owner->public_id, 'photo' => $photo]);
        $wrongParent = URL::temporarySignedRoute('member.progress-photos.download', now()->addMinutes(5),
            ['membership' => $other->public_id, 'photo' => $photo]);

        $this->getJson($url)->assertUnauthorized();
        $this->assertContains($this->get('/storage/progress-photos/test.png')->getStatusCode(), [403, 404]);
        $this->actingAs($owner->user)->get($url)->assertOk()->assertDownload('test.png')
            ->assertHeader('Cache-Control', 'no-store, private')
            ->assertHeader('X-Content-Type-Options', 'nosniff')
            ->assertStreamedContent('image fixture');
        $this->getJson($url.'&extra=1')->assertForbidden();
        $this->actingAs($other->user)->getJson($url)->assertNotFound();
        $this->getJson($wrongParent)->assertNotFound();
        $this->actingAs($this->operationalAdmin())->getJson($url)->assertForbidden();
        $this->travel(6)->minutes();
        $this->actingAs($owner->user)->getJson($url)->assertForbidden();
    }

    public function test_database_errors_are_generic_even_in_debug_and_validation_stays_structured(): void
    {
        config(['app.debug' => true]);
        Log::spy();
        Route::get('/api/security-test/database-error', fn () => DB::table('private_test_failure_marker')->count());

        $this->get('/api/security-test/database-error')->assertServerError()
            ->assertExactJson(['message' => 'Internal Server Error.'])
            ->assertHeader('Cache-Control', 'no-store, private')->assertHeader('X-Content-Type-Options', 'nosniff');
        Log::shouldHaveReceived('error')->once()->with('API database operation failed.', Mockery::on(
            fn (array $context) => array_keys($context) === ['connection', 'sql_state']
                && ! str_contains(json_encode($context, JSON_THROW_ON_ERROR), 'private_test_failure_marker'),
        ));
        $this->postJson('/api/login', ['email' => ['bad']])
            ->assertUnprocessable()->assertJsonValidationErrors(['email', 'password'])->assertJsonMissingPath('trace');
        $this->postJson('/api/me')->assertStatus(405)->assertHeader('Allow', 'GET, HEAD')
            ->assertJsonMissingPath('trace');
    }

    public function test_authenticated_rate_limit_is_scoped_to_the_account_and_keeps_retry_headers(): void
    {
        $this->actingAs($this->operationalAdmin());

        for ($attempt = 1; $attempt <= 120; $attempt++) {
            $this->getJson('/api/me')->assertOk();
        }

        $this->getJson('/api/me')->assertTooManyRequests()
            ->assertHeader('Retry-After')->assertHeader('X-RateLimit-Limit', '120')
            ->assertJsonMissingPath('exception');
        $this->actingAs($this->operationalAdmin())->getJson('/api/me')->assertOk();
    }

    public function test_upload_and_csrf_rate_limits_apply_before_expensive_work(): void
    {
        for ($attempt = 1; $attempt <= 30; $attempt++) {
            $this->getJson('/api/csrf-cookie')->assertNoContent();
        }

        $this->getJson('/api/csrf-cookie')->assertTooManyRequests()->assertHeader('Retry-After');

        $member = $this->member();
        $this->actingAs($member->user);
        $this->allowTracker($member);
        config(['hai.uploads.progress' => ['max_kb' => 32, 'mime_types' => 'image/png']]);
        $url = "/api/member/programs/{$member->public_id}/photos";

        for ($attempt = 1; $attempt <= 15; $attempt++) {
            $this->postJson($url)->assertUnprocessable();
        }

        $this->postJson($url)->assertTooManyRequests()->assertHeader('Retry-After');
        $this->assertDatabaseEmpty('progress_photos');
    }

    public function test_login_email_limit_spans_ips_and_email_casing(): void
    {
        for ($attempt = 1; $attempt <= 10; $attempt++) {
            $this->withServerVariables(['REMOTE_ADDR' => "198.51.100.{$attempt}"])
                ->postJson('/api/login', [
                    'email' => $attempt % 2 === 0 ? 'LIMIT@example.test' : 'limit@example.test',
                    'password' => 'wrong-password',
                ])->assertUnprocessable();
        }

        $this->withServerVariables(['REMOTE_ADDR' => '198.51.100.50'])
            ->postJson('/api/login', ['email' => 'limit@example.test', 'password' => 'wrong-password'])
            ->assertTooManyRequests()->assertHeader('Retry-After');
    }

    private function allowTracker(ProgramMember ...$members): void
    {
        foreach (['program_terms', 'progress_data'] as $type) {
            config(["hai.policies.{$type}" => ['version' => 'fixture-v1', 'url' => 'https://example.test/policy']]);
            foreach ($members as $member) {
                DB::table('user_consents')->insert([
                    'user_id' => $member->user_id, 'consent_type' => $type, 'policy_version' => 'fixture-v1', 'accepted_at' => now(),
                ]);
            }
        }
    }

    private function operationalAdmin(): User
    {
        return User::factory()->create(['role' => User::OPERATIONAL_ADMIN, 'status' => 'active'])->refresh();
    }

    private function member(?int $program = null): ProgramMember
    {
        $program ??= DB::table('programs')->insertGetId(['name' => 'Program', 'timezone' => 'Asia/Jakarta']);

        return User::factory()->create(['status' => 'active'])->programMemberships()->create([
            'program_id' => $program, 'status' => 'active', 'start_date' => '2026-11-01', 'end_date' => '2027-01-29',
        ])->refresh();
    }
}
