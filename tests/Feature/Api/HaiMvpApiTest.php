<?php

namespace Tests\Feature\Api;

use App\Models\ProgramMember;
use App\Models\User;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Tests\Support\RefreshIsolatedDatabase as RefreshDatabase;
use Tests\TestCase;

class HaiMvpApiTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        $this->travelTo(Carbon::parse('2026-11-27 18:00:00', 'UTC'));
        DB::table('point_rules')->update(['effective_from' => now()->subYear()]);
        DB::table('point_rules')->where('event_type', 'daily_checkin')->update(['is_active' => false]);
        config([
            'hai.policies.program_terms' => ['version' => 'terms-test-1', 'url' => 'https://example.test/terms'],
            'hai.policies.progress_data' => ['version' => 'progress-test-1', 'url' => 'https://example.test/privacy'],
            'hai.uploads.progress' => ['max_kb' => 32, 'mime_types' => 'image/png'],
            'hai.uploads.submission' => ['max_kb' => 32, 'mime_types' => 'image/png'],
        ]);
    }

    public function test_operational_admin_records_enrollment_and_activates_membership_for_an_active_account(): void
    {
        $admin = $this->admin();
        $user = User::factory()->create(['status' => 'active']);
        $program = $this->program();
        $payload = ['program_id' => $this->publicId('programs', $program), 'user_id' => $user->fresh()->public_id, 'start_date' => '2026-11-01', 'end_date' => '2027-01-29'];

        $this->postJson('/api/admin/program-members', $payload)->assertUnauthorized();
        $this->actingAs($user)->postJson('/api/admin/program-members', $payload)->assertForbidden();
        $this->actingAs($admin)->getJson('/api/admin/programs')->assertOk()->assertJsonPath('data.0.id', $payload['program_id']);
        $this->postJson('/api/admin/program-members', array_replace($payload, ['user_id' => $admin->fresh()->public_id]))
            ->assertUnprocessable()->assertJsonValidationErrors('user_id');
        $this->postJson('/api/admin/program-members', array_replace($payload, ['end_date' => '2026-10-31']))
            ->assertUnprocessable()->assertJsonValidationErrors('end_date');
        $this->postJson('/api/admin/program-members', array_replace($payload, ['end_date' => '2026-12-31']))
            ->assertUnprocessable()->assertJsonValidationErrors('end_date');

        $membership = $this->postJson('/api/admin/program-members', $payload + ['status' => 'active'])
            ->assertCreated()->assertJsonPath('data.status', 'invited')->json('data.id');
        $this->postJson('/api/admin/program-members', $payload)->assertConflict();
        $this->patchJson("/api/admin/program-members/{$membership}/activation", ['reason' => 'Enrollment verified'])->assertConflict();
        $this->patchJson("/api/admin/program-members/{$membership}/approval", ['reason' => 'Approved by operations'])->assertNoContent();
        $this->patchJson("/api/admin/program-members/{$membership}/activation", ['reason' => 'Enrollment verified'])->assertNoContent();

        $this->assertDatabaseHas('program_members', ['public_id' => $membership, 'status' => 'active']);
        $this->assertDatabaseCount('audit_logs', 3);
        $this->actingAs($user->fresh())->getJson('/api/member/programs')->assertOk()->assertJsonPath('data.0.id', $membership);
    }

    public function test_operational_intake_is_removed_even_with_privilege_injection(): void
    {
        $endpoint = '/api/admin/member-accounts';
        $payload = ['name' => 'New member', 'email' => 'new-member@example.test', 'phone' => '081234567890', 'role' => User::OPERATIONAL_ADMIN,
            'status' => 'active', 'password' => 'attempted-password', 'public_id' => (string) Str::uuid()];
        $this->actingAs($this->member()->user)->postJson($endpoint, $payload)->assertNotFound();
        $this->actingAs($this->admin())->postJson($endpoint, ['email' => 'bad'])
            ->assertNotFound();
        $this->postJson($endpoint, $payload)->assertNotFound();
        $this->assertDatabaseMissing('users', ['email' => $payload['email']]);
        $this->assertDatabaseMissing('users', ['public_id' => $payload['public_id']]);
        $this->assertDatabaseMissing('audit_logs', ['action' => 'member_account.created']);
    }

    public function test_consent_versions_and_profile_belong_to_the_authenticated_member(): void
    {
        $member = $this->member();
        $another = $this->member();
        $base = "/api/member/programs/{$member->public_id}";
        $this->actingAs($member->user)->getJson('/api/member/profile')->assertOk()
            ->assertJsonPath('data.id', $member->user->public_id)->assertJsonMissingPath('data.password');
        $this->patchJson('/api/member/profile', ['instagram_handle' => 'profile_name', 'role' => 'operational_admin', 'user_id' => $another->user_id])
            ->assertOk()->assertJsonPath('data.instagram_handle', 'profile_name');
        $this->assertDatabaseHas('users', ['id' => $member->user_id, 'role' => User::MEMBER, 'instagram_handle' => 'profile_name']);
        $this->assertDatabaseHas('users', ['id' => $another->user_id, 'instagram_handle' => null]);

        $this->getJson('/api/member/consents')->assertOk()->assertJsonPath('data.0.accepted', false);
        $this->getJson("{$base}/home")->assertForbidden();
        $this->postJson('/api/member/consents/program_terms', ['version' => 'old', 'accepted' => true])->assertConflict();
        $this->postJson('/api/member/consents/program_terms', ['version' => 'terms-test-1', 'accepted' => false])
            ->assertUnprocessable()->assertJsonValidationErrors('accepted');
        $this->accept('program_terms', 'terms-test-1');
        $this->accept('program_terms', 'terms-test-1');
        $this->assertDatabaseCount('user_consents', 1);
        $this->getJson("{$base}/home")->assertOk();
        $this->getJson("{$base}/weights")->assertForbidden();

        config(['hai.policies.program_terms.version' => 'terms-test-2']);
        $this->getJson("{$base}/home")->assertForbidden();
        $this->accept('program_terms', 'terms-test-2');
        $this->assertDatabaseCount('user_consents', 2);
        $this->getJson("/api/member/programs/{$another->public_id}/home")->assertNotFound();

        DB::table('agreements')->insert([
            'program_member_id' => $member->id,
            'private_file_key' => 'agreements/test-only.pdf',
            'document_version' => 'v1',
            'status' => 'recorded',
        ]);
        $this->getJson("{$base}/agreements")->assertOk()->assertJsonPath('data.0.document_version', 'v1')
            ->assertJsonMissingPath('data.0.private_file_key');
        $this->getJson("/api/member/programs/{$another->public_id}/agreements")->assertNotFound();
    }

    public function test_checkin_uses_the_wib_date_and_retry_cannot_credit_twice(): void
    {
        $member = $this->member();
        $base = "/api/member/programs/{$member->public_id}";
        $this->withConsents($member);
        $this->postJson("{$base}/checkins")->assertServiceUnavailable();
        config(['hai.checkins_enabled' => true]);
        DB::table('point_rules')->insert([
            'event_type' => 'daily_checkin', 'points' => 7, 'ranking_eligible' => true,
            'effective_from' => '2026-11-01 00:00:00', 'is_active' => true,
        ]);

        $this->travelTo(Carbon::parse('2026-10-31 17:00:00', 'UTC'));
        $this->getJson("{$base}/home")->assertOk()->assertJsonPath('data.day', 1);
        $this->travelTo(Carbon::parse('2027-01-29 12:00:00', 'UTC'));
        $this->getJson("{$base}/home")->assertOk()->assertJsonPath('data.day', 90);
        $this->travelTo(Carbon::parse('2026-11-27 18:00:00', 'UTC'));

        $this->postJson("{$base}/checkins", ['checkin_date' => '2026-11-01'])
            ->assertUnprocessable()->assertJsonValidationErrors('checkin_date');
        $id = $this->postJson("{$base}/checkins", ['checkin_date' => '2026-11-28'])
            ->assertCreated()->assertJsonPath('data.checkin_date', '2026-11-28')->json('data.id');
        $this->postJson("{$base}/checkins")->assertOk()->assertJsonPath('data.id', $id);
        $this->assertDatabaseCount('daily_checkins', 1);
        $this->assertDatabaseCount('point_transactions', 1);
        $this->getJson("{$base}/home")->assertOk()->assertJsonPath('data.streak', 1)->assertJsonPath('data.wallet_balance', 7);
        $this->travelTo(Carbon::parse('2026-11-28 18:00:00', 'UTC'));
        $this->postJson("{$base}/checkins")->assertCreated();
        $this->getJson("{$base}/home")->assertOk()->assertJsonPath('data.streak', 2);
        $this->travelTo(Carbon::parse('2027-01-30 12:00:00', 'UTC'));
        $this->getJson("{$base}/home")->assertOk()->assertJsonPath('data.day', null);
        $this->postJson("{$base}/checkins")->assertConflict();
        $this->assertDatabaseCount('daily_checkins', 2);
        $this->actingAs($this->admin())->getJson("/api/admin/program-members/{$member->public_id}/checkins")->assertOk()
            ->assertJsonPath('data.0.checkin_date', '2026-11-29')->assertJsonCount(2, 'data');
    }

    public function test_tracker_protects_raw_data_and_downloads_even_when_another_member_has_the_link(): void
    {
        Storage::fake('local');
        $member = $this->member();
        $another = $this->member();
        $base = "/api/member/programs/{$member->public_id}";
        $this->withConsents($member, progress: true);

        $this->postJson("{$base}/weights", ['measured_on' => '2026-11-28', 'weight_kg' => 0])
            ->assertUnprocessable()->assertJsonValidationErrors('weight_kg');
        $this->postJson("{$base}/weights", ['measured_on' => '2026-11-28', 'weight_kg' => 60.25])->assertCreated();
        $this->getJson("{$base}/weights")->assertOk()->assertJsonPath('data.0.measured_on', '2026-11-28');
        $this->postJson("{$base}/activities", ['activity_date' => '2026-11-28', 'activity_type' => 'walking'])->assertCreated();
        $this->getJson("{$base}/activities")->assertOk()->assertJsonPath('data.0.activity_type', 'walking');

        $this->post("{$base}/photos", ['captured_on' => '2026-11-28', 'angle' => 'front', 'photo' => UploadedFile::fake()->create('wrong.pdf', 1)],
            ['Accept' => 'application/json'])->assertUnprocessable()->assertJsonValidationErrors('photo');
        $this->post("{$base}/photos", ['captured_on' => '2026-11-28', 'angle' => 'front', 'photo' => $this->png()->size(33)],
            ['Accept' => 'application/json'])->assertUnprocessable()->assertJsonValidationErrors('photo');
        config(['hai.uploads.progress.max_kb' => null]);
        $this->post("{$base}/photos", ['captured_on' => '2026-11-28', 'angle' => 'front', 'photo' => $this->png()],
            ['Accept' => 'application/json'])->assertServiceUnavailable();
        config(['hai.uploads.progress.max_kb' => 32]);
        $this->post("{$base}/photos", ['captured_on' => '2026-11-28', 'angle' => 'front', 'photo' => $this->png()],
            ['Accept' => 'application/json'])->assertCreated()->assertJsonMissingPath('data.private_file_key');
        Storage::disk('local')->assertExists(DB::table('progress_photos')->value('private_file_key'));
        $url = $this->getJson("{$base}/photos")->assertOk()->assertJsonMissingPath('data.0.private_file_key')->json('data.0.download_url');
        $this->get($url)->assertOk()->assertHeader('X-Content-Type-Options', 'nosniff');
        $this->getJson(strtok($url, '?'))->assertForbidden();

        $this->withConsents($another, progress: true);
        $this->getJson("{$base}/weights")->assertNotFound();
        $this->getJson($url)->assertNotFound();
        $this->actingAs($this->admin())->getJson("{$base}/weights")->assertForbidden();
        $this->getJson($url)->assertForbidden();
        $this->actingAs($member->user);
        $this->travel(6)->minutes();
        $this->getJson($url)->assertForbidden();
        $this->assertDatabaseEmpty('point_transactions');
    }

    public function test_mission_revision_keeps_evidence_and_a_retried_approval_does_not_duplicate_points(): void
    {
        DB::table('point_rules')->where('event_type', 'instagram_story')->update(['points' => 13]);
        Storage::fake('local');
        config(['hai.operational_mission_points_enabled' => true, 'hai.mission_ranking_eligible' => true]);
        $admin = $this->admin();
        $member = $this->member();
        $another = $this->member();
        $member->program->forceFill(['status' => 'active'])->save();
        $adminBase = '/api/admin';
        $missionData = [
            'program_id' => $member->program->public_id,
            'title' => 'Proof of publication', 'type' => 'story', 'brief' => 'Submit the publication link and screenshot.',
            'publish_at' => now()->toIso8601String(), 'assignment_end_at' => now()->addDays(2)->toIso8601String(),
            'mission_duration_days' => 1, 'point_value' => 13, 'status' => 'published',
            'evidence' => ['mode' => 'both', 'late_submission_allowed' => false, 'late_revision_allowed' => false],
        ];
        $mission = $this->actingAs($admin)->postJson("{$adminBase}/missions", $missionData)->assertCreated()->json('data.id');
        $this->putJson("{$adminBase}/missions/{$mission}", array_replace($missionData, ['title' => 'Updated proof']))
            ->assertOk()->assertJsonPath('data.title', 'Updated proof');
        $this->getJson("{$adminBase}/missions?program_id={$member->program->public_id}")->assertOk()
            ->assertJsonPath('data.0.id', $mission);
        $this->assertDatabaseCount('mission_assignments', 1);
        $this->assertDatabaseMissing('mission_assignments', ['program_member_id' => $another->id]);
        $assignment = DB::table('mission_assignments')->value('public_id');
        $assignmentId = DB::table('mission_assignments')->value('id');
        $adminDetail = "{$adminBase}/mission-assignments/{$assignment}";
        $memberDetail = "/api/member/programs/{$member->public_id}/mission-assignments/{$assignment}";

        $this->withConsents($member);
        $this->getJson("/api/member/programs/{$member->public_id}/mission-assignments")->assertOk()->assertJsonPath('data.0.id', $assignment);
        $this->getJson($memberDetail)->assertOk()->assertJsonPath('data.status', 'to_do');
        $this->postJson("{$memberDetail}/submissions")->assertUnprocessable()->assertJsonValidationErrors(['content_url', 'screenshot']);

        $evidence = fn () => ['content_url' => 'https://example.test/story/1', 'screenshot' => $this->png()];
        $first = $this->post("{$memberDetail}/submissions", $evidence(), ['Accept' => 'application/json'])
            ->assertCreated()->assertJsonPath('data.version', 1)->json('data.id');
        $this->assertDatabaseEmpty('point_transactions');
        $this->postJson("{$adminDetail}/submissions/{$first}/review", ['decision' => 'approved', 'comment' => 'No'])
            ->assertForbidden();
        $this->actingAs($admin)->getJson("{$adminBase}/mission-submissions")->assertOk()->assertJsonPath('data.0.id', $assignment);
        $url = $this->getJson($adminDetail)->assertOk()->assertJsonMissingPath('data.submissions.0.assets.0.private_file_key')
            ->assertJsonPath('data.submissions.0.id', $first)
            ->json('data.submissions.0.assets.0.download_url');
        $this->get($url)->assertOk();
        $this->postJson("{$adminDetail}/submissions/{$first}/review", ['decision' => 'revision'])
            ->assertUnprocessable()->assertJsonValidationErrors('comment');
        $this->postJson("{$adminDetail}/submissions/{$first}/review", ['decision' => 'revision', 'comment' => 'Include full evidence.'])
            ->assertNoContent();

        $this->actingAs($member->user)->getJson($url)->assertForbidden();
        $second = $this->post("{$memberDetail}/submissions", $evidence(), ['Accept' => 'application/json'])
            ->assertCreated()->assertJsonPath('data.version', 2)->json('data.id');
        $this->withConsents($another);
        $this->getJson($memberDetail)->assertNotFound();
        $this->actingAs($admin)->postJson("{$adminDetail}/submissions/{$first}/review", ['decision' => 'approved', 'comment' => 'Old version.'])
            ->assertConflict();
        $review = "{$adminDetail}/submissions/{$second}/review";
        $this->postJson($review, ['decision' => 'approved', 'comment' => 'Evidence verified.'])->assertNoContent();
        $this->postJson($review, ['decision' => 'approved', 'comment' => 'Evidence verified.'])->assertConflict();
        $this->actingAs($member->user)->getJson($memberDetail)->assertOk()
            ->assertJsonPath('data.submissions.0.status', 'approved')
            ->assertJsonPath('data.submissions.1.reviews.0.comment', 'Include full evidence.')
            ->assertJsonMissingPath('data.submissions.1.reviews.0.submission_id')
            ->assertJsonMissingPath('data.submissions.1.mission_assignment_id');
        $this->assertDatabaseCount('mission_submissions', 2);
        $this->assertDatabaseCount('submission_reviews', 2);
        $this->assertDatabaseCount('point_transactions', 1);
        $this->assertDatabaseHas('point_transactions', ['idempotency_key' => "mission-approved:{$assignmentId}", 'points_delta' => 13]);
    }

    public function test_operational_reports_exclude_body_data_and_point_adjustments_are_audited_and_idempotent(): void
    {
        config(['hai.point_adjustments_enabled' => false]);
        $member = $this->member();
        $wallet = "/api/admin/program-members/{$member->public_id}/wallet";
        $url = "/api/admin/program-members/{$member->public_id}/point-adjustments";
        $payload = ['points_delta' => 5, 'reason' => 'Audited correction', 'idempotency_key' => 'change-01'];
        $this->actingAs($this->admin())->postJson($url, $payload)->assertServiceUnavailable();
        config(['hai.point_adjustments_enabled' => true]);
        $this->postJson($url, $payload)->assertCreated();
        $this->postJson($url, $payload)->assertOk();
        $this->postJson($url, array_replace($payload, ['points_delta' => 20]))->assertConflict();
        $this->postJson($url, array_replace($payload, ['points_delta' => -6, 'idempotency_key' => 'change-02']))->assertConflict();
        $this->getJson($wallet)->assertOk()->assertJsonPath('balance', 5);
        $this->assertDatabaseCount('point_transactions', 1);
        $this->assertDatabaseHas('audit_logs', ['action' => 'point_transaction.adjusted', 'reason' => 'Audited correction']);

        $participation = "/api/admin/programs/{$member->program->public_id}/participation";
        $this->getJson($participation)->assertOk()->assertJsonPath('data.0.id', $member->public_id)
            ->assertJsonMissingPath('data.0.weight_kg')->assertJsonMissingPath('data.0.private_file_key');
        $export = $this->get($participation.'/export')->assertOk()->assertDownload('participation.csv')->streamedContent();
        $this->assertStringContainsString('nama_kol,hari_program,total_checkin,persentase_checkin,checkin_terakhir,status,status_program', $export);

        $this->withConsents($member);
        $this->getJson("/api/member/programs/{$member->public_id}/wallet")->assertOk()->assertJsonPath('balance', 5);
        $this->getJson($participation)->assertForbidden();
        $this->postJson($url, $payload)->assertForbidden();
    }

    public function test_leaderboard_uses_account_names_without_opt_in_and_excludes_deleted_accounts_and_ineligible_events(): void
    {
        config(['hai.leaderboard' => ['week_start' => null, 'tie_rule' => null, 'limit' => null]]);
        $program = $this->program();
        $first = $this->member($program);
        $second = $this->member($program);
        $hidden = $this->member($program);
        $otherProgram = $this->member();
        $url = "/api/member/programs/{$first->public_id}/leaderboard";
        $this->withConsents($first);
        $this->getJson($url)->assertServiceUnavailable();

        config([
            'hai.policies.leaderboard_display' => ['version' => 'display-test-1', 'url' => 'https://example.test/ranking'],
            'hai.leaderboard' => ['week_start' => 'monday', 'tie_rule' => 'earliest_credit', 'limit' => 25],
        ]);

        $first->user->forceFill(['display_name' => 'Legacy public name'])->save();
        $hidden->user->forceFill(['status' => 'deleted', 'deleted_at' => now()])->save();

        foreach ([
            [$first, 7, 'daily_checkin', '2026-11-25', '2026-11-25 04:00:00', true],
            [$second, 7, 'mission_approved', '2026-11-26', '2026-11-26 04:00:00', true],
            [$first, 100, 'referral_joined', '2026-11-25', '2026-11-25 04:00:00', true],
            [$first, -50, 'reward_redeemed', '2026-11-25', '2026-11-25 04:00:00', true],
            [$first, 100, 'weight_changed', '2026-11-25', '2026-11-25 04:00:00', true],
            [$first, 100, 'daily_checkin', '2026-11-25', '2026-11-25 04:00:00', false],
            [$first, 100, 'mission_approved', '2026-11-15', '2026-11-15 04:00:00', true],
            [$first, 20, 'instagram_reels', '2026-11-16', '2026-11-16 04:00:00', true],
            [$first, 30, 'tiktok', '2026-11-17', '2026-11-17 04:00:00', true],
            [$first, 999, 'daily_checkin', '2026-10-31', '2026-10-31 04:00:00', true],
            [$first, 999, 'daily_checkin', '2027-01-30', '2027-01-30 04:00:00', true],
            [$hidden, 100, 'daily_checkin', '2026-11-25', '2026-11-25 04:00:00', true],
            [$otherProgram, 100, 'daily_checkin', '2026-11-25', '2026-11-25 04:00:00', true],
        ] as $index => [$membership, $points, $event, $date, $created, $eligible]) {
            DB::table('point_transactions')->insert([
                'program_member_id' => $membership->id, 'points_delta' => $points, 'event_type' => $event,
                'ranking_date' => $date, 'created_at' => $created, 'ranking_eligible' => $eligible,
                'idempotency_key' => "leaderboard-fixture-{$index}",
            ]);
        }

        $this->actingAs($first->user)->getJson($url)->assertOk()->assertJsonCount(2, 'data')
            ->assertJsonPath('period', 'lifecycle')->assertJsonPath('starts_on', '2026-11-01')->assertJsonPath('ends_on', '2027-01-29')
            ->assertJsonPath('data.0.display_name', $first->user->name)->assertJsonPath('data.0.points', 157)
            ->assertJsonPath('data.1.rank', 2)->assertJsonMissingPath('data.0.id');
        $this->patchJson('/api/member/profile', ['name' => 'Nama akun terbaru'])->assertOk();
        $this->getJson($url)->assertOk()->assertJsonPath('data.0.display_name', 'Nama akun terbaru')
            ->assertJsonPath('self.display_name', 'Nama akun terbaru')->assertJsonPath('data.0.points', 157);
        $programPublicId = $this->publicId('programs', $program);
        $this->actingAs($this->admin())->getJson("/api/admin/programs/{$programPublicId}/leaderboard?period=monthly")->assertOk()
            ->assertJsonPath('period', 'lifecycle')->assertJsonPath('data.0.points', 157);

        $this->actingAs($second->user)->deleteJson('/api/member/consents/leaderboard_display')->assertNotFound();
        $this->actingAs($first->user)->getJson($url)->assertOk()->assertJsonCount(2, 'data');
    }

    private function accept(string $type, string $version): void
    {
        $this->postJson("/api/member/consents/{$type}", ['version' => $version, 'accepted' => true])->assertNoContent();
    }

    private function withConsents(ProgramMember $member, bool $progress = false): void
    {
        $this->actingAs($member->user);
        $this->accept('program_terms', 'terms-test-1');

        if ($progress) {
            $this->accept('progress_data', 'progress-test-1');
        }
    }

    private function png(): UploadedFile
    {
        return UploadedFile::fake()->image('fixture.png', 1, 1);
    }

    private function admin(): User
    {
        return User::factory()->create(['role' => User::OPERATIONAL_ADMIN, 'status' => 'active']);
    }

    private function member(?int $program = null): ProgramMember
    {
        return User::factory()->create(['status' => 'active'])->programMemberships()->create([
            'program_id' => $program ?? $this->program(),
            'status' => 'active',
            'start_date' => '2026-11-01',
            'end_date' => '2027-01-29',
        ])->refresh();
    }

    private function publicId(string $table, int $id): string
    {
        return DB::table($table)->where('id', $id)->value('public_id');
    }

    private function program(): int
    {
        return DB::table('programs')->insertGetId(['name' => 'Test program', 'timezone' => 'Asia/Jakarta']);
    }
}
