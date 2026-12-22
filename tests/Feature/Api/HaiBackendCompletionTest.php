<?php

namespace Tests\Feature\Api;

use App\Models\User;
use App\Support\IndonesianPhone;
use App\Support\PointRules;
use App\Support\ReferralWorkflow;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\URL;
use PHPUnit\Framework\Attributes\DataProvider;

class HaiBackendCompletionTest extends HaiPhaseTwoTestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        DB::table('point_rules')->where('event_type', 'daily_checkin')->update(['is_active' => true]);
    }

    public static function phoneForms(): array
    {
        return [['081234567890'], ['6281234567890'], ['+6281234567890'], ['+62 812-3456-7890']];
    }

    #[DataProvider('phoneForms')]
    public function test_indonesia_phone_forms_have_one_canonical_identity(string $phone): void
    {
        $this->assertSame('+6281234567890', IndonesianPhone::normalize($phone));
    }

    public function test_retired_intake_rejects_every_payload_without_creating_an_account(): void
    {
        $this->actingAs($this->admin());
        $payload = ['name' => 'Synthetic KOL', 'email' => 'first@example.test', 'phone' => '081234567890',
            'role' => User::OPERATIONAL_ADMIN, 'status' => 'active'];
        $this->postJson('/api/admin/member-accounts', $payload)->assertNotFound();
        $this->postJson('/api/admin/member-accounts', array_replace($payload, ['email' => 'second@example.test', 'phone' => '+6281234567890']))->assertNotFound();
        foreach (['+14155550123', '0212345678', '+62081234567890', 'abc', '006281234567890'] as $phone) {
            $this->postJson('/api/admin/member-accounts', array_replace($payload, ['email' => 'second@example.test', 'phone' => $phone]))->assertNotFound();
        }
        $this->assertDatabaseMissing('users', ['email' => 'first@example.test']);
        $this->assertDatabaseMissing('users', ['email' => 'second@example.test']);
        $this->postJson('/api/register', $payload)->assertNotFound();
        $this->postJson('/register', $payload)->assertMethodNotAllowed();
    }

    public function test_closed_activation_requires_profile_consent_and_credits_onboarding_once(): void
    {
        [$member, $token] = $this->invitation();
        $payload = ['invitation_token' => $token, 'phone' => '081234567890'];
        $this->actingAs($member->user)->getJson('/api/member/profile')->assertForbidden();
        $this->postJson('/api/activation/session', $payload)->assertOk();
        $this->getJson('/api/member/profile')->assertUnauthorized();
        $this->getJson('/api/activation/policies')->assertOk();
        $completion = ['name' => 'Verified KOL', 'password' => 'SyntheticPassword123!', 'password_confirmation' => 'SyntheticPassword123!',
            'consents' => ['program_terms' => 'v1', 'progress_data' => 'v1']];
        $this->postJson('/api/activation/completion', array_replace($completion, ['consents' => ['program_terms' => 'old']]))->assertConflict();
        $this->postJson('/api/activation/completion', $completion)->assertNoContent();
        $this->postJson('/api/activation/completion', $completion)->assertForbidden();
        $this->assertDatabaseHas('users', ['id' => $member->user_id, 'status' => 'active', 'phone_e164' => '+6281234567890']);
        $this->assertDatabaseHas('program_members', ['id' => $member->id, 'status' => 'active']);
        $this->assertDatabaseHas('point_transactions', ['program_member_id' => $member->id, 'event_type' => 'onboarding', 'points_delta' => 50, 'ranking_eligible' => false]);
        $this->assertSame(1, DB::table('point_transactions')->where('event_type', 'onboarding')->count());
        $this->postJson('/api/login', ['email' => $member->user->email, 'password' => 'SyntheticPassword123!'])->assertOk();
    }

    public function test_defaults_and_admin_point_configuration_versioning_preserve_ledger_snapshot(): void
    {
        $expected = ['onboarding' => 50, 'daily_checkin' => 10, 'weekly_reflection' => 30, 'healthy_habit_challenge' => 40,
            'instagram_story' => 50, 'instagram_reels_tiktok' => 100, 'content_insights' => 30, 'referral_bonus' => 100];
        foreach ($expected as $event => $points) {
            $this->assertSame($points, PointRules::snapshot($event)['points']);
        }
        $member = $this->member();
        $this->consent($member, 'program_terms');
        config(['hai.checkins_enabled' => true]);
        $this->actingAs($member->user)->postJson('/api/member/programs/'.$member->public_id.'/checkins')->assertCreated();
        $this->postJson('/api/member/programs/'.$member->public_id.'/checkins')->assertOk();
        $transaction = DB::table('point_transactions')->first();
        $this->getJson('/api/admin/point-rules')->assertForbidden();
        $id = $this->actingAs($this->admin())->getJson('/api/admin/point-rules')->assertOk()->json('data.0.id');
        $rule = DB::table('point_rules')->where('event_type', 'daily_checkin')->first();
        $this->putJson('/api/admin/point-rules/'.$rule->public_id, ['event_type' => 'daily_checkin', 'points' => 15,
            'ranking_eligible' => true, 'reason' => 'Synthetic policy change', 'idempotency_key' => 'daily-change'])->assertCreated();
        $this->putJson('/api/admin/point-rules/'.$rule->public_id, ['event_type' => 'daily_checkin', 'points' => 15,
            'ranking_eligible' => true, 'reason' => 'Synthetic policy change', 'idempotency_key' => 'daily-change'])->assertOk();
        $this->assertSame(10, (int) $transaction->points_delta);
        $this->assertSame(10, json_decode($transaction->snapshot_json, true)['points']);
        $this->assertSame(15, PointRules::snapshot('daily_checkin')['points']);
        $this->postJson('/api/admin/point-rules', ['event_type' => 'referral_bonus', 'points' => 100,
            'ranking_eligible' => true, 'reason' => 'Forbidden ranking', 'idempotency_key' => 'forbidden'])->assertUnprocessable();
        $new = $this->postJson('/api/admin/point-rules', ['event_type' => 'weekly_reflection', 'points' => 30,
            'ranking_eligible' => true, 'reason' => 'Version replacement', 'idempotency_key' => 'reflection-replace'])->assertCreated()->json('data.id');
        $this->deleteJson('/api/admin/point-rules/'.$new, ['reason' => 'Retired'])->assertNoContent();
        $this->assertSame(1, DB::table('point_transactions')->count());
        $this->postJson('/api/admin/point-rules', ['event_type' => 'onboarding', 'points' => 50, 'ranking_eligible' => true,
            'reason' => 'PIC may change eligibility for future events', 'idempotency_key' => 'onboarding-ranking'])->assertCreated();
        $this->assertTrue(PointRules::snapshot('onboarding')['ranking_eligible']);
    }

    public function test_point_rule_actions_preserve_required_policies_fixed_rewards_and_ledger(): void
    {
        $member = $this->member();
        $admin = $this->admin();
        $snapshot = PointRules::snapshot('instagram_story');
        $transaction = PointRules::credit($member->id, $snapshot, 'rule-actions-history', '2026-11-27', $admin->id);
        $mission = $this->insert('missions', ['program_id' => $member->program_id, 'title' => 'Fixed mission',
            'type' => 'story', 'brief' => 'Mission brief', 'point_value' => 100, 'point_event' => 'instagram_story',
            'status' => 'published', 'deadline_at' => '2026-12-03 12:00:00',
            'evidence_requirements_json' => json_encode(['mode' => 'link', 'late_submission_allowed' => false,
                'late_revision_allowed' => false, 'fixed_approved_points' => 100], JSON_THROW_ON_ERROR)]);
        $base = '/api/admin/point-rules';
        $this->actingAs($admin)->getJson($base.'?rule='.$snapshot['rule_public_id'])->assertOk()
            ->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $snapshot['rule_public_id']);
        foreach (['onboarding', 'daily_checkin', 'referral_bonus'] as $event) {
            $required = PointRules::snapshot($event);
            $this->deleteJson($base.'/'.$required['rule_public_id'], ['reason' => 'Must remain available'])->assertConflict();
            $this->assertSame($required['rule_id'], PointRules::snapshot($event)['rule_id']);
        }
        $new = $this->putJson($base.'/'.$snapshot['rule_public_id'], ['event_type' => 'instagram_story',
            'points' => 70, 'ranking_eligible' => true, 'reason' => 'New policy version', 'idempotency_key' => 'rule-actions-update'])
            ->assertCreated()->json('data.id');
        $this->assertDatabaseHas('missions', ['id' => $mission->id, 'point_value' => 100]);
        $this->deleteJson($base.'/'.$new, ['reason' => 'Used by published mission'])->assertConflict();
        DB::table('missions')->where('id', $mission->id)->update(['status' => 'archived']);
        $this->deleteJson($base.'/'.$new, ['reason' => 'Required content policy'])->assertConflict();
        $this->assertDatabaseHas('point_rules', ['public_id' => $new, 'is_active' => true]);
        $this->assertDatabaseHas('point_rules', ['id' => $snapshot['rule_id']]);
        $this->assertDatabaseHas('point_transactions', ['id' => $transaction->id, 'points_delta' => $snapshot['points']]);
        $this->assertEquals(json_decode($transaction->snapshot_json, true),
            json_decode((string) DB::table('point_transactions')->where('id', $transaction->id)->value('snapshot_json'), true));
        $this->assertDatabaseCount('point_transactions', 1);
    }

    public function test_reversal_corrects_wallet_and_historical_ranking_and_retries_once(): void
    {
        $member = $this->member();
        $member->user->forceFill(['display_name' => 'Synthetic KOL'])->save();
        $this->consent($member, 'program_terms', 'leaderboard_display');
        config(['hai.leaderboard' => ['week_start' => 'monday', 'tie_rule' => 'shared_rank', 'limit' => 25]]);
        $credit = PointRules::credit($member->id, PointRules::snapshot('instagram_story'), 'synthetic-approved', '2026-11-28');
        $base = '/api/member/programs/'.$member->public_id;
        $this->actingAs($member->user)->getJson($base.'/leaderboard?period=weekly')->assertOk()->assertJsonPath('data.0.points', 50);
        $url = '/api/admin/program-members/'.$member->public_id.'/point-transactions/'.$credit->public_id.'/reversal';
        $this->postJson($url, ['reason' => 'Invalid content'])->assertForbidden();
        $this->actingAs($this->admin())->postJson($url, ['reason' => 'Invalid content'])->assertOk();
        $this->postJson($url, ['reason' => 'Retry'])->assertOk();
        $this->actingAs($member->user)->getJson($base.'/wallet')->assertOk()->assertJsonPath('balance', 0);
        $this->getJson($base.'/leaderboard?period=weekly')->assertOk()->assertJsonCount(0, 'data');
        $this->assertSame(2, DB::table('point_transactions')->count());
        $this->assertSame(1, DB::table('point_transactions')->where('reversal_of_id', $credit->id)->count());
    }

    public function test_point_config_and_reversal_rollback_when_audit_fails(): void
    {
        $member = $this->member();
        $credit = PointRules::credit($member->id, PointRules::snapshot('instagram_story'), 'rollback-credit', '2026-11-28');
        $this->rejectDatabaseInsert('deny_completion_audit', 'audit_logs');
        $this->actingAs($this->admin())->postJson('/api/admin/point-rules', ['event_type' => 'instagram_story', 'points' => 60,
            'ranking_eligible' => true, 'reason' => 'Rollback', 'idempotency_key' => 'rollback-config'])->assertInternalServerError();
        $this->assertSame(50, PointRules::snapshot('instagram_story')['points']);
        $this->postJson('/api/admin/program-members/'.$member->public_id.'/point-transactions/'.$credit->public_id.'/reversal', ['reason' => 'Rollback'])->assertInternalServerError();
        $this->assertSame(50, (int) DB::table('point_transactions')->sum('points_delta'));
    }

    public function test_tracker_corrections_erasure_export_consent_and_owner_isolation(): void
    {
        Storage::fake('local');
        $member = $this->member();
        $peer = $this->member($member->program);
        $this->consent($member, 'program_terms', 'progress_data');
        $base = '/api/member/programs/'.$member->public_id;
        $weight = $this->actingAs($member->user)->postJson($base.'/weights', ['measured_on' => '2026-11-28', 'weight_kg' => 70])->assertCreated()->json('data.id');
        $this->patchJson($base.'/weights/'.$weight, ['measured_on' => '2026-11-28', 'weight_kg' => 69])->assertNoContent();
        $photo = $this->post($base.'/photos', ['captured_on' => '2026-11-28', 'angle' => 'front', 'photo' => $this->png()], ['Accept' => 'application/json'])->assertCreated()->json('data.id');
        $this->assertDatabaseEmpty('point_transactions');
        $request = $this->postJson($base.'/privacy-requests', ['type' => 'export', 'idempotency_key' => 'export-one'])->assertCreated()->json('data.id');
        $this->getJson($base.'/privacy-requests')->assertOk();
        $export = $this->get($base.'/privacy-requests/'.$request.'/export')->assertOk()->streamedContent();
        $this->assertStringContainsString('weight_kg', $export);
        $this->assertStringNotContainsString('private_file_key', $export);
        $this->get($base.'/privacy-requests/'.$request.'/photos/'.$photo)->assertOk();
        $this->deleteJson('/api/member/consents/progress_data')->assertNoContent();
        $this->getJson($base.'/weights')->assertForbidden();
        $this->patchJson($base.'/weights/'.$weight, ['measured_on' => '2026-11-28', 'weight_kg' => 68])->assertForbidden();
        $this->actingAs($peer->user)->getJson($base.'/privacy-requests/'.$request.'/export')->assertNotFound();
        $this->deleteJson($base.'/photos/'.$photo)->assertNotFound();
        $this->actingAs($this->admin())->getJson($base.'/privacy-requests')->assertForbidden();
        $this->actingAs($member->user)->deleteJson($base.'/weights/'.$weight)->assertNoContent();
        $this->postJson($base.'/privacy-requests', ['type' => 'delete_tracker', 'idempotency_key' => 'delete-one'])->assertUnprocessable();
        $this->insert('privacy_requests', ['program_member_id' => $member->id, 'type' => 'delete_tracker',
            'idempotency_key' => 'legacy-delete-one', 'status' => 'pending', 'created_at' => now()]);
        $this->artisan('hai:maintenance')->assertSuccessful();
        $this->assertDatabaseEmpty('progress_photos');
        $this->assertDatabaseEmpty('private_file_deletions');
        $this->assertDatabaseEmpty('point_transactions');
        $this->assertSame([], Storage::disk('local')->allFiles());
    }

    public function test_private_storage_has_no_generic_serving_route(): void
    {
        Storage::fake('local');
        Storage::disk('local')->put('synthetic-private.txt', 'private-fixture');
        $url = URL::temporarySignedRoute('member.progress-photos.download', now()->addMinutes(5), [
            'membership' => '00000000-0000-4000-8000-000000000001', 'photo' => '00000000-0000-4000-8000-000000000002']);
        $this->get($url)->assertUnauthorized();
        $this->get('/storage/synthetic-private.txt')->assertNotFound();
        $this->assertFalse(config('filesystems.disks.local.serve'));
    }

    public function test_kol_lifecycle_and_edit_do_not_let_admin_bypass_activation(): void
    {
        $member = $this->member(attributes: ['status' => 'invited'], user: User::factory()->create());
        $base = '/api/admin/program-members/'.$member->public_id;
        $this->actingAs($this->admin())->patchJson($base, ['start_date' => '2026-11-02', 'end_date' => '2027-01-30', 'reason' => 'Dates corrected'])->assertOk();
        $this->postJson($base.'/transitions', ['status' => 'active', 'reason' => 'Bypass'])->assertConflict();
        $this->postJson($base.'/transitions', ['status' => 'approved', 'reason' => 'Approved'])->assertNoContent();
        $this->postJson($base.'/transitions', ['status' => 'suspended', 'reason' => 'Suspended'])->assertNoContent();
        $this->postJson($base.'/transitions', ['status' => 'active', 'reason' => 'Still not onboarded'])->assertConflict();
        $this->postJson($base.'/transitions', ['status' => 'rejected', 'reason' => 'Rejected'])->assertNoContent();
        $this->postJson($base.'/transitions', ['status' => 'approved', 'reason' => 'Invalid reopening'])->assertConflict();
    }

    public static function missionEvents(): array
    {
        return [['weekly_reflection', 30], ['healthy_habit_challenge', 40], ['instagram_story', 50],
            ['content_insights', 30]];
    }

    #[DataProvider('missionEvents')]
    public function test_mission_approval_uses_assignment_snapshot_and_cancellation_reverses_once(string $event, int $points): void
    {
        $member = $this->member();
        $this->consent($member, 'program_terms');
        $parent = null;
        if ($event === 'content_insights') {
            [$parent, $assignment] = $this->assignedMission($member, 'instagram_story');
            $this->approveMission($member, $assignment);
        }
        [$mission, $assignment] = $this->assignedMission($member, $event, $parent);
        $this->assertSame($points, json_decode($assignment->point_snapshot_json, true)['points']);
        $balance = (int) DB::table('point_transactions')->where('program_member_id', $member->id)->sum('points_delta');
        $this->actingAs($this->admin())->postJson('/api/admin/point-rules', ['event_type' => $event, 'points' => $points + 1,
            'ranking_eligible' => true, 'reason' => 'Future assignments only', 'idempotency_key' => 'changed'])->assertCreated();
        $this->actingAs($member->user)->getJson('/api/member/programs/'.$member->public_id.'/mission-assignments/'.$assignment->public_id)
            ->assertOk()->assertJsonPath('data.point_value', $points);
        $submission = $this->approveMission($member, $assignment);
        $credit = DB::table('point_transactions')->where('idempotency_key', 'mission-approved:'.$assignment->id)->first();
        $this->assertSame($points, (int) $credit->points_delta);
        $this->assertSame($points, json_decode($credit->snapshot_json, true)['points']);
        $this->postJson('/api/admin/mission-assignments/'.$assignment->public_id.'/submissions/'.$submission.'/review',
            ['decision' => 'approved', 'comment' => 'Retry'])->assertConflict();
        $this->assertSame($balance + $points, (int) DB::table('point_transactions')->sum('points_delta'));
        $this->postJson('/api/admin/mission-assignments/'.$assignment->public_id.'/cancellation', ['reason' => 'Content disqualified'])->assertNoContent();
        $this->postJson('/api/admin/mission-assignments/'.$assignment->public_id.'/cancellation', ['reason' => 'Retry'])->assertNoContent();
        $this->assertSame($balance, (int) DB::table('point_transactions')->sum('points_delta'));
        $this->assertSame(1, DB::table('point_transactions')->where('reversal_of_id', $credit->id)->count());
    }

    public function test_mission_draft_forbidden_types_rejection_and_insights_require_approved_parent(): void
    {
        $member = $this->member();
        DB::table('programs')->where('id', $member->program_id)->update(['status' => 'active']);
        $this->consent($member, 'program_terms');
        $payload = $this->missionPayload($member, 'instagram_story');
        $this->actingAs($this->admin());
        foreach (['weight_loss', 'product_consumption', 'body_photo', 'other'] as $type) {
            $this->postJson('/api/admin/missions', array_replace($payload, ['type' => $type]))->assertUnprocessable();
        }
        $draft = $this->postJson('/api/admin/missions', array_replace($payload, ['status' => 'draft']))->assertCreated()->json('data.id');
        $this->assertSame(0, DB::table('mission_assignments')->where('mission_id', DB::table('missions')->where('public_id', $draft)->value('id'))->count());
        $this->postJson('/api/admin/missions', $this->missionPayload($member, 'content_insights'))->assertUnprocessable();
        [$parent, $assignment] = $this->assignedMission($member, 'instagram_story');
        $insights = $this->legacyMission($member, 'content_insights', $parent, 'published');
        $this->assertSame(0, DB::table('mission_assignments')->where('mission_id', DB::table('missions')->where('public_id', $insights)->value('id'))->count());
        $submission = $this->actingAs($member->user)->postJson('/api/member/programs/'.$member->public_id.'/mission-assignments/'.$assignment->public_id.'/submissions', ['content_url' => 'https://example.com/post'])->assertCreated()->json('data.id');
        $this->actingAs($this->admin())->postJson('/api/admin/mission-assignments/'.$assignment->public_id.'/submissions/'.$submission.'/review',
            ['decision' => 'rejected', 'comment' => 'Does not meet requirements'])->assertNoContent();
        $this->assertDatabaseEmpty('point_transactions');
    }

    public function test_weekly_reflection_cannot_be_rewarded_twice_in_one_local_week(): void
    {
        $member = $this->member();
        $this->consent($member, 'program_terms');
        [, $first] = $this->assignedMission($member, 'weekly_reflection');
        $this->approveMission($member, $first);
        [, $second] = $this->assignedMission($member, 'weekly_reflection');
        $submission = $this->actingAs($member->user)->postJson('/api/member/programs/'.$member->public_id.'/mission-assignments/'.$second->public_id.'/submissions', ['content_url' => 'https://example.com/post'])->assertCreated()->json('data.id');
        $this->actingAs($this->admin())->postJson('/api/admin/mission-assignments/'.$second->public_id.'/submissions/'.$submission.'/review',
            ['decision' => 'approved', 'comment' => 'Duplicate weekly event'])->assertConflict();
        $this->assertSame(30, (int) DB::table('point_transactions')->sum('points_delta'));
    }

    public function test_agreement_documents_are_private_versioned_and_accepted_idempotently(): void
    {
        Storage::fake('local');
        $member = $this->member();
        $peer = $this->member($member->program);
        $this->consent($member, 'program_terms');
        $id = $this->actingAs($this->admin())->post('/api/admin/program-members/'.$member->public_id.'/agreements', [
            'document' => UploadedFile::fake()->createWithContent('agreement.pdf', "%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF"),
            'document_version' => 'agreement-v1', 'reason' => 'Approved legal document',
        ], ['Accept' => 'application/json'])->assertCreated()->json('data.id');
        $base = '/api/member/programs/'.$member->public_id.'/agreements/'.$id;
        $this->actingAs($member->user)->get($base.'/download')->assertOk();
        $this->postJson($base.'/acceptance', ['document_version' => 'old', 'accepted' => true])->assertConflict();
        $this->postJson($base.'/acceptance', ['document_version' => 'agreement-v1', 'accepted' => true])->assertNoContent();
        $this->postJson($base.'/acceptance', ['document_version' => 'agreement-v1', 'accepted' => true])->assertNoContent();
        $this->assertSame(1, DB::table('audit_logs')->where('action', 'agreement.accepted')->count());
        $this->consent($peer, 'program_terms');
        $this->actingAs($peer->user)->get($base.'/download')->assertNotFound();
        $this->actingAs($this->admin())->get($base.'/download')->assertForbidden();
    }

    public function test_retention_erases_old_tracker_without_removing_financial_history(): void
    {
        Storage::fake('local');
        $member = $this->member(attributes: ['start_date' => '2025-01-01', 'end_date' => '2025-03-31', 'status' => 'completed']);
        DB::table('weight_entries')->insert(['program_member_id' => $member->id, 'measured_on' => '2025-01-01', 'weight_kg' => 70, 'created_at' => now()]);
        PointRules::credit($member->id, PointRules::snapshot('onboarding'), 'retention-credit', null);
        $this->artisan('hai:maintenance')->assertSuccessful();
        $this->assertDatabaseEmpty('weight_entries');
        $this->assertSame(1, DB::table('point_transactions')->count());
        $this->assertSame(1, DB::table('audit_logs')->where('action', 'tracker.erased')->count());
    }

    public function test_referral_resubmission_matching_and_default_bonus_are_private_and_nonranking(): void
    {
        $member = $this->fundedMember();
        config(['hai_phase2.referral_bonus_cap' => 1000]);
        $base = '/api/member/programs/'.$member->public_id;
        $code = $this->actingAs($member->user)->postJson($base.'/referral-code')->assertOk()->json('data.code');
        $id = $this->postJson($base.'/referrals', ['candidate_email' => 'join@example.test', 'referral_code' => $code,
            'data_notice_acknowledged' => true, 'idempotency_key' => 'candidate-one'])->assertCreated()->json('data.id');
        $this->actingAs($this->admin())->postJson('/api/admin/referrals/'.$id.'/review', ['decision' => 'rejected', 'reason' => 'Needs re-evaluation'])->assertOk();
        $this->actingAs($member->user)->postJson($base.'/referrals/'.$id.'/resubmission', ['data_notice_acknowledged' => true])->assertOk();
        $this->postJson($base.'/referrals/'.$id.'/resubmission', ['data_notice_acknowledged' => true])->assertConflict();
        $candidate = $this->member($member->program, ['joined_at' => now()], User::factory()->create(['email' => 'join@example.test', 'status' => 'active']));
        $candidate->forceFill(['joined_at' => now()])->save();
        $this->actingAs($this->admin())->getJson('/api/admin/referrals/'.$id.'/candidate')->assertOk()->assertExactJson([
            'data' => ['program_member_id' => $candidate->public_id, 'status' => 'active']]);
        $this->postJson('/api/admin/referrals/'.$id.'/review', ['decision' => 'approved', 'reason' => 'Re-evaluated'])->assertOk();
        $this->postJson('/api/admin/referrals/'.$id.'/review', ['decision' => 'joined', 'reason' => 'Joined', 'candidate_program_member_id' => $candidate->public_id])
            ->assertOk()->assertJsonPath('data.bonus_points', 100);
        $this->assertDatabaseHas('point_transactions', ['event_type' => 'referral_bonus', 'points_delta' => 100, 'ranking_eligible' => false]);
    }

    public function test_activation_requires_pending_agreement_and_audit_failure_rolls_back_activation(): void
    {
        Storage::fake('local');
        [$member, $token] = $this->invitation();
        $document = $this->actingAs($this->admin())->post('/api/admin/program-members/'.$member->public_id.'/agreements', [
            'document' => UploadedFile::fake()->createWithContent('terms.pdf', "%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF"),
            'document_version' => 'signed-v1', 'reason' => 'Legal document',
        ], ['Accept' => 'application/json'])->assertCreated()->json('data.id');
        $payload = ['invitation_token' => $token, 'phone' => '081234567890'];
        $this->postJson('/api/activation/session', $payload)->assertOk();
        $this->getJson('/api/activation/agreements')->assertOk()->assertJsonPath('data.0.id', $document)->assertJsonMissingPath('data.0.private_file_key');
        $this->get('/api/activation/agreements/'.$document.'/download')->assertOk();
        $completion = ['name' => 'Activated KOL', 'password' => 'SyntheticPassword123!', 'password_confirmation' => 'SyntheticPassword123!',
            'consents' => ['program_terms' => 'v1']];
        $this->postJson('/api/activation/completion', $completion)->assertConflict();
        $this->assertDatabaseCount('user_consents', 0);
        $this->rejectDatabaseInsert('deny_activation_audit', 'audit_logs');
        $completion['agreements'] = [$document => 'signed-v1'];
        $this->postJson('/api/activation/completion', $completion)->assertInternalServerError();
        $this->assertSame('inactive', $member->user->fresh()->status);
        $this->assertSame('approved', $member->fresh()->status);
        $this->assertDatabaseEmpty('point_transactions');
        $this->assertDatabaseCount('user_consents', 0);
        $this->assertNull(DB::table('agreements')->where('public_id', $document)->value('accepted_at'));
        DB::unprepared('DROP TRIGGER deny_activation_audit');
        $this->postJson('/api/activation/completion', $completion)->assertNoContent();
    }

    public function test_pending_expiry_refunds_releases_stock_and_restores_quota_under_default_policy(): void
    {
        $member = $this->fundedMember();
        $reward = $this->reward($member);
        $claim = $this->submitClaim($member, $reward);
        $this->travel(25)->hours();
        $this->actingAs($this->admin())->postJson('/api/admin/reward-claims/'.$claim.'/transitions', ['action' => 'expire', 'reason' => 'Review SLA elapsed'])->assertOk();
        $this->assertSame(100, (int) DB::table('point_transactions')->where('program_member_id', $member->id)->sum('points_delta'));
        $this->assertDatabaseHas('rewards', ['id' => $reward->id, 'stock_reserved' => 0, 'stock' => 2]);
        $this->submitClaim($member, $reward, 'after-expiry');
    }

    public function test_admin_cannot_edit_member_identity_and_completion_enforces_program_end(): void
    {
        [$member] = $this->invitation();
        $identity = $member->user->only(['name', 'phone_e164', 'gender', 'auth_version']);
        $this->actingAs($this->admin())->patchJson('/api/admin/member-accounts/'.$member->user->public_id, [
            'name' => 'Corrected name', 'phone' => '081234567891', 'gender' => 'female', 'reason' => 'Intake correction'])->assertForbidden();
        $this->assertSame($identity, $member->user->fresh()->only(array_keys($identity)));
        $this->assertDatabaseMissing('audit_logs', ['action' => 'member_account.updated']);
        $active = $this->member();
        $this->postJson('/api/admin/program-members/'.$active->public_id.'/transitions', ['status' => 'completed', 'reason' => 'Too early'])->assertConflict();
        $this->travelTo(Carbon::parse('2027-01-29 12:00:00', 'UTC'));
        $this->postJson('/api/admin/program-members/'.$active->public_id.'/transitions', ['status' => 'completed', 'reason' => 'Program completed'])->assertNoContent();
        $this->actingAs($active->user)->postJson('/api/member/programs/'.$active->public_id.'/weights', ['measured_on' => '2027-01-29', 'weight_kg' => 70])->assertForbidden();
    }

    public function test_parent_cancellation_reverses_approved_insights_and_rejects_future_qualification(): void
    {
        $member = $this->member();
        $this->consent($member, 'program_terms');
        [$parent, $parentAssignment] = $this->assignedMission($member, 'instagram_story');
        $this->approveMission($member, $parentAssignment);
        [, $insightsAssignment] = $this->assignedMission($member, 'content_insights', $parent);
        $this->approveMission($member, $insightsAssignment);
        $this->assertSame(80, (int) DB::table('point_transactions')->sum('points_delta'));
        $this->postJson('/api/admin/mission-assignments/'.$parentAssignment->public_id.'/cancellation', ['reason' => 'Parent disqualified'])->assertNoContent();
        $this->assertSame(0, (int) DB::table('point_transactions')->sum('points_delta'));
        $this->assertDatabaseHas('mission_assignments', ['id' => $insightsAssignment->id, 'status' => 'cancelled']);
        $this->assertSame(4, DB::table('point_transactions')->count());
        $future = $this->legacyMission($member, 'content_insights', $parent, 'published');
        $this->assertSame(0, DB::table('mission_assignments')->where('mission_id', DB::table('missions')->where('public_id', $future)->value('id'))->count());
    }

    private function missionPayload($member, string $event): array
    {
        return ['program_id' => $member->program->public_id, 'title' => 'Synthetic mission', 'type' => ['instagram_story' => 'story', 'instagram_reels' => 'reels'][$event] ?? $event,
            'brief' => 'Synthetic business test.', 'publish_at' => now()->toIso8601String(),
            'assignment_end_at' => now()->addDays(2)->toIso8601String(), 'mission_duration_days' => 1,
            'status' => 'published',
            'evidence' => ['mode' => 'link', 'late_submission_allowed' => false, 'late_revision_allowed' => false]];
    }

    public function test_expired_activation_contact_is_erased_and_token_cannot_be_replayed(): void
    {
        [, $token] = $this->invitation();
        $this->travel(24)->hours();
        $this->artisan('hai:maintenance')->assertSuccessful();
        $this->assertNull(DB::table('account_invitations')->value('phone_e164'));
        $this->assertDatabaseEmpty('outbound_messages');
        $this->postJson('/api/activation/session', ['invitation_token' => $token])->assertForbidden();
    }

    public function test_referral_contact_retention_erases_hash_and_keeps_operational_history(): void
    {
        $member = $this->member(attributes: ['start_date' => '2025-01-01', 'end_date' => '2025-03-31', 'status' => 'completed']);
        $hash = ReferralWorkflow::contactHash('expired@example.test');
        $id = DB::table('referral_invites')->insertGetId(['referrer_program_member_id' => $member->id, 'candidate_contact_hash' => $hash,
            'status' => 'rejected', 'created_at' => now()->subYear(), 'updated_at' => now()->subYear()]);
        DB::table('referral_candidates')->insert(['program_id' => $member->program_id, 'referral_invite_id' => $id, 'candidate_contact_hash' => $hash]);
        $this->artisan('hai:maintenance')->assertSuccessful();
        $record = DB::table('referral_invites')->find($id);
        $this->assertNotSame($hash, $record->candidate_contact_hash);
        $this->assertNotNull($record->contact_erased_at);
        $this->assertSame('rejected', $record->status);
        $this->assertSame(0, DB::table('referral_candidates')->where('referral_invite_id', $id)->count());
    }

    public function test_zero_point_assignment_can_still_be_cancelled_without_reversing_zero_credit(): void
    {
        DB::table('point_rules')->where('event_type', 'instagram_story')->update(['points' => 0]);
        $member = $this->member();
        $this->consent($member, 'program_terms');
        [, $assignment] = $this->assignedMission($member, 'instagram_story');
        $this->approveMission($member, $assignment);
        $this->postJson('/api/admin/mission-assignments/'.$assignment->public_id.'/cancellation', ['reason' => 'Cancel free mission'])->assertNoContent();
        $this->assertSame(0, (int) DB::table('point_transactions')->sum('points_delta'));
        $this->assertSame(1, DB::table('point_transactions')->count());
    }

    private function assignedMission($member, string $event, ?string $parent = null): array
    {
        DB::table('programs')->where('id', $member->program_id)->update(['status' => 'active']);
        $id = in_array($event, ['instagram_story', 'instagram_reels', 'tiktok'], true)
            ? $this->actingAs($this->admin())->postJson('/api/admin/missions', $this->missionPayload($member, $event) + ['parent_mission_id' => $parent])
                ->assertCreated()->json('data.id')
            : $this->legacyMission($member, $event, $parent, 'published');
        $missionId = DB::table('missions')->where('public_id', $id)->value('id');
        $assignment = DB::table('mission_assignments')->where('mission_id', $missionId)->where('program_member_id', $member->id)->first();
        $this->assertNotNull($assignment);
        if ($assignment->point_snapshot_json === null) {
            // Dynamic-point missions follow the current rule; freeze the snapshot to exercise fixed-snapshot behavior.
            DB::table('mission_assignments')->where('id', $assignment->id)
                ->update(['point_snapshot_json' => json_encode(PointRules::snapshot($event), JSON_THROW_ON_ERROR)]);
            $assignment = DB::table('mission_assignments')->find($assignment->id);
        }

        return [$id, $assignment];
    }

    /** Legacy mission types can no longer be authored through the API; create them directly. */
    private function legacyMission($member, string $event, ?string $parent, string $status): string
    {
        $admin = $this->admin();
        $id = $this->actingAs($admin)->postJson('/api/admin/missions', array_replace($this->missionPayload($member, 'instagram_story'), ['status' => 'draft']))
            ->assertCreated()->json('data.id');
        DB::table('missions')->where('public_id', $id)->update(['type' => $event, 'point_event' => $event,
            'parent_mission_id' => $parent ? DB::table('missions')->where('public_id', $parent)->value('id') : null]);
        if ($status === 'published') {
            DB::table('missions')->where('public_id', $id)->update(['status' => 'published']);
            \App\Support\AutomaticMissionAssignment::forMission(DB::table('missions')->where('public_id', $id)->first(), $admin->id);
        }

        return $id;
    }

    private function approveMission($member, object $assignment): string
    {
        $submission = $this->actingAs($member->user)->postJson('/api/member/programs/'.$member->public_id.'/mission-assignments/'.$assignment->public_id.'/submissions', ['content_url' => 'https://example.com/post'])
            ->assertCreated()->json('data.id');
        $this->actingAs($this->admin())->postJson('/api/admin/mission-assignments/'.$assignment->public_id.'/submissions/'.$submission.'/review',
            ['decision' => 'approved', 'comment' => 'Approved qualifying event'])->assertNoContent();

        return $submission;
    }

    private function invitation(): array
    {
        $user = User::factory()->create(['phone' => '+6281234567890', 'phone_e164' => '+6281234567890']);
        $member = $this->member(attributes: ['status' => 'approved'], user: $user);
        $response = $this->actingAs($this->admin())->postJson('/api/admin/program-members/'.$member->public_id.'/invitations',
            ['reason' => 'Approved intake'])->assertCreated();
        parse_str(parse_url($response->json('data.invitation_url'), PHP_URL_FRAGMENT), $fragment);
        Auth::guard('web')->logout();

        return [$member, $fragment['invitation_token']];
    }
}
