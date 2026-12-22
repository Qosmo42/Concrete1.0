<?php

namespace Tests\Feature\Api;

use App\Models\User;
use Illuminate\Support\Facades\DB;

class HaiReferralTest extends HaiPhaseTwoTestCase
{
    public function test_bonus_requires_approved_and_real_joined_member_and_is_credited_once(): void
    {
        DB::table('point_rules')->where('event_type', 'referral_bonus')->update(['points' => 30]);
        config(['hai_phase2.referral_bonus_cap' => 30]);
        $referrer = $this->fundedMember();
        $url = '/api/member/programs/'.$referrer->public_id;
        $code = $this->actingAs($referrer->user)->postJson($url.'/referral-code')->assertOk()->json('data.code');
        $this->postJson($url.'/referral-code')->assertOk()->assertJsonPath('data.code', $code);
        $payload = ['candidate_email' => 'candidate@example.test', 'referral_code' => $code,
            'data_notice_acknowledged' => true, 'idempotency_key' => 'one'];
        $referral = $this->postJson($url.'/referrals', $payload)->assertCreated()->json('data.id');
        $this->postJson($url.'/referrals', $payload)->assertOk()->assertJsonPath('data.id', $referral);
        $this->assertDatabaseMissing('point_transactions', ['event_type' => 'referral_bonus']);
        $candidate = $this->member($referrer->program, [],
            User::factory()->create(['email' => 'candidate@example.test', 'status' => 'active']));
        DB::table('program_members')->where('id', $candidate->id)->update(['joined_at' => now()]);
        $review = '/api/admin/referrals/'.$referral.'/review';
        $this->actingAs($this->admin())->postJson($review, ['decision' => 'joined', 'reason' => 'Premature',
            'candidate_program_member_id' => $candidate->public_id])->assertConflict();
        $this->postJson($review, ['decision' => 'under_review', 'reason' => 'Checking'])->assertOk();
        $this->postJson($review, ['decision' => 'approved', 'reason' => 'Validated'])->assertOk();
        $this->assertDatabaseMissing('point_transactions', ['event_type' => 'referral_bonus']);
        $this->postJson($review, ['decision' => 'joined', 'reason' => 'Joined', 'candidate_program_member_id' => $candidate->public_id])
            ->assertOk()->assertJsonPath('data.bonus_points', 30);
        $this->postJson($review, ['decision' => 'joined', 'reason' => 'Retry', 'candidate_program_member_id' => $candidate->public_id])->assertOk();
        $this->assertSame(1, DB::table('point_transactions')->where('event_type', 'referral_bonus')->count());
        $this->assertDatabaseHas('point_transactions', ['event_type' => 'referral_bonus', 'ranking_eligible' => false, 'points_delta' => 30]);
        $this->getJson('/api/admin/referrals')->assertOk()->assertJsonMissingPath('data.0.candidate_contact_hash');
        $this->getJson('/api/admin/referrals/'.$referral)->assertOk()->assertJsonPath('data.id', $referral);
        $this->actingAs($referrer->user)->getJson($url.'/referrals/'.$referral)->assertOk()->assertJsonPath('data.status', 'joined');
        $this->getJson($url.'/referrals')->assertOk()->assertJsonPath('data.0.id', $referral);
        config(['hai.leaderboard' => ['week_start' => 'monday', 'tie_rule' => 'shared_rank', 'limit' => 10]]);
        $this->consent($referrer, 'leaderboard_display');
        DB::table('users')->where('id', $referrer->user_id)->update(['display_name' => 'Fixture KOL']);
        DB::table('point_transactions')->insert(['program_member_id' => $referrer->id, 'event_type' => 'daily_checkin',
            'points_delta' => 7, 'ranking_eligible' => true, 'ranking_date' => '2026-11-28', 'idempotency_key' => 'ranking-fixture', 'created_at' => now()]);
        $this->getJson($url.'/leaderboard?period=weekly')->assertOk()->assertJsonPath('data.0.points', 7);
    }

    public function test_candidate_notice_self_referral_deduplication_validation_and_ownership(): void
    {
        $member = $this->fundedMember();
        $url = '/api/member/programs/'.$member->public_id;
        $code = $this->actingAs($member->user)->postJson($url.'/referral-code')->json('data.code');
        $payload = ['candidate_email' => strtoupper($member->user->email), 'referral_code' => $code,
            'data_notice_acknowledged' => true, 'idempotency_key' => 'one'];
        $this->postJson($url.'/referrals', $payload)->assertConflict();
        $this->postJson($url.'/referrals', array_replace($payload, ['candidate_email' => 'new@example.test', 'data_notice_acknowledged' => false]))
            ->assertUnprocessable();
        $payload['candidate_email'] = 'new@example.test';
        $referral = $this->postJson($url.'/referrals', $payload)->assertCreated()->json('data.id');
        $this->postJson($url.'/referrals', array_replace($payload, ['candidate_email' => 'different@example.test']))->assertConflict();
        $this->postJson($url.'/referrals', array_replace($payload, ['idempotency_key' => 'two']))->assertConflict();
        $other = $this->member($member->program);
        $this->consent($other, 'program_terms');
        $otherUrl = '/api/member/programs/'.$other->public_id;
        $otherCode = $this->actingAs($other->user)->postJson($otherUrl.'/referral-code')->json('data.code');
        $this->postJson($otherUrl.'/referrals', array_replace($payload, ['referral_code' => $otherCode]))->assertConflict();
        $this->getJson($otherUrl.'/referrals/'.$referral)->assertNotFound();
        $this->postJson('/api/admin/referrals/'.$referral.'/review', ['decision' => 'approved', 'reason' => 'No'])->assertForbidden();
        $this->assertDatabaseCount('referral_candidates', 1);
    }

    public function test_join_checks_contact_account_enrollment_and_cap_without_reactivating_candidate(): void
    {
        DB::table('point_rules')->where('event_type', 'referral_bonus')->update(['points' => 30]);
        config(['hai_phase2.referral_bonus_cap' => 0]);
        $member = $this->fundedMember();
        $base = '/api/member/programs/'.$member->public_id;
        $code = $this->actingAs($member->user)->postJson($base.'/referral-code')->json('data.code');
        $referral = $this->postJson($base.'/referrals', ['candidate_email' => 'joined@example.test', 'referral_code' => $code,
            'data_notice_acknowledged' => true, 'idempotency_key' => 'one'])->assertCreated()->json('data.id');
        $candidate = $this->member($member->program, ['status' => 'approved'],
            User::factory()->create(['email' => 'joined@example.test', 'status' => 'active']));
        $review = '/api/admin/referrals/'.$referral.'/review';
        $this->actingAs($this->admin())->postJson($review, ['decision' => 'approved', 'reason' => 'Accepted'])->assertOk();
        $payload = ['decision' => 'joined', 'reason' => 'Joined', 'candidate_program_member_id' => $candidate->public_id];
        $this->postJson($review, array_replace($payload, ['candidate_program_member_id' => $candidate->id]))->assertUnprocessable();
        $this->postJson($review, $payload)->assertConflict();
        DB::table('program_members')->where('id', $candidate->id)->update(['status' => 'active', 'joined_at' => now()]);
        $this->postJson($review, $payload)->assertOk()->assertJsonPath('data.bonus_points', 0);
        $this->assertDatabaseMissing('point_transactions', ['event_type' => 'referral_bonus']);
        $this->assertDatabaseHas('referral_invites', ['public_id' => $referral, 'status' => 'joined']);
    }

    public function test_bonus_event_and_join_roll_back_if_audit_fails(): void
    {
        DB::table('point_rules')->where('event_type', 'referral_bonus')->update(['points' => 10]);
        config(['hai_phase2.referral_bonus_cap' => 20]);
        $member = $this->fundedMember();
        $base = '/api/member/programs/'.$member->public_id;
        $code = $this->actingAs($member->user)->postJson($base.'/referral-code')->json('data.code');
        $referral = $this->postJson($base.'/referrals', ['candidate_email' => 'rollback@example.test', 'referral_code' => $code,
            'data_notice_acknowledged' => true, 'idempotency_key' => 'one'])->assertCreated()->json('data.id');
        $candidate = $this->member($member->program, [],
            User::factory()->create(['email' => 'rollback@example.test', 'status' => 'active']));
        DB::table('program_members')->where('id', $candidate->id)->update(['joined_at' => now()]);
        $review = '/api/admin/referrals/'.$referral.'/review';
        $this->actingAs($this->admin())->postJson($review, ['decision' => 'approved', 'reason' => 'Accepted'])->assertOk();
        $this->rejectDatabaseInsert('deny_referral_audit', 'audit_logs');
        $this->postJson($review, ['decision' => 'joined', 'reason' => 'Joined', 'candidate_program_member_id' => $candidate->public_id])->assertInternalServerError();
        $this->assertDatabaseHas('referral_invites', ['public_id' => $referral, 'status' => 'approved', 'candidate_joined_at' => null]);
        $this->assertDatabaseMissing('point_transactions', ['event_type' => 'referral_bonus']);
        $this->assertSame(2, DB::table('referral_events')->count());
    }

    public function test_app_key_rotation_preserves_candidate_hash_deduplication_and_actual_join_time(): void
    {
        $member = $this->fundedMember();
        $base = '/api/member/programs/'.$member->public_id;
        $code = $this->actingAs($member->user)->postJson($base.'/referral-code')->json('data.code');
        $payload = ['candidate_email' => 'rotation@example.test', 'referral_code' => $code,
            'data_notice_acknowledged' => true, 'idempotency_key' => 'one'];
        $referral = $this->postJson($base.'/referrals', $payload)->assertCreated()->json('data.id');
        $this->postJson($base.'/referrals', array_replace($payload, ['idempotency_key' => 'UPPER']))->assertUnprocessable();
        config(['app.key' => 'base64:'.base64_encode(str_repeat('different-test-key', 2))]);
        $this->postJson($base.'/referrals', array_replace($payload, ['idempotency_key' => 'two']))->assertConflict();
        $this->travel(1)->minutes();
        $candidate = $this->member($member->program, [], User::factory()->create(['email' => 'rotation@example.test', 'status' => 'active']));
        $joinedAt = now()->toDateTimeString();
        DB::table('program_members')->where('id', $candidate->id)->update(['joined_at' => $joinedAt]);
        $this->travel(1)->minutes();
        $this->actingAs($this->admin());
        $review = '/api/admin/referrals/'.$referral.'/review';
        $this->postJson($review, ['decision' => 'approved', 'reason' => 'Validated'])->assertOk();
        $this->postJson($review, ['decision' => 'joined', 'reason' => 'Joined', 'candidate_program_member_id' => $candidate->public_id])
            ->assertOk()->assertJsonPath('data.candidate_joined_at', $joinedAt);
    }
}
