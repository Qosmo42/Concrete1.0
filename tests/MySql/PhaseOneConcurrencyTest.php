<?php

namespace Tests\MySql;

use App\Models\User;
use App\Support\PointRules;
use Illuminate\Support\Facades\DB;

final class PhaseOneConcurrencyTest extends PhaseTwoTestCase
{
    public function test_concurrent_daily_checkins_create_one_credit_and_one_checkin(): void
    {
        $member = $this->member();
        $job = ['operation' => 'checkin', 'arguments' => [$member->user_id, $member->public_id, []]];
        $results = $this->race([$job, $job], 'program_members', $member->id);
        $this->assertOutcomes($results, [200, 201]);
        $this->assertSame(1, DB::table('daily_checkins')->where('program_member_id', $member->id)->count());
        $this->assertSame(1, DB::table('point_transactions')->where('program_member_id', $member->id)->where('event_type', 'daily_checkin')->count());
        $this->assertSame(110, $this->balance($member));
    }

    public function test_concurrent_mission_approval_pays_one_snapshot_and_review(): void
    {
        $member = $this->member();
        $admin = User::factory()->create(['role' => User::OPERATIONAL_ADMIN, 'status' => 'active']);
        $mission = DB::table('missions')->insertGetId(['program_id' => $member->program_id, 'title' => 'Concurrent story',
            'type' => 'instagram_story', 'point_event' => 'instagram_story', 'brief' => 'Synthetic fixture.',
            'deadline_at' => now()->addDay(), 'point_value' => 50, 'status' => 'published', 'evidence_requirements_json' => '{}']);
        $id = DB::table('mission_assignments')->insertGetId(['program_member_id' => $member->id, 'mission_id' => $mission,
            'status' => 'submitted', 'assigned_at' => now(), 'due_at' => now()->addDay(),
            'point_snapshot_json' => json_encode(PointRules::snapshot('instagram_story'), JSON_THROW_ON_ERROR)]);
        $assignment = DB::table('mission_assignments')->find($id);
        $submissionId = DB::table('mission_submissions')->insertGetId(['mission_assignment_id' => $id,
            'version' => 1, 'status' => 'submitted', 'submitted_at' => now()]);
        $submission = DB::table('mission_submissions')->find($submissionId);
        $job = ['operation' => 'missionReview', 'arguments' => [$admin->id, $assignment->public_id,
            ['decision' => 'approved', 'comment' => 'Approved fixture', 'submission' => $submission->public_id]]];
        $results = $this->race([$job, $job], 'program_members', $member->id);
        $this->assertOutcomes($results, [204, 409]);
        $this->assertSame(150, $this->balance($member));
        $this->assertSame(1, DB::table('submission_reviews')->where('submission_id', $submissionId)->count());
        $this->assertSame(1, DB::table('point_transactions')->where('idempotency_key', 'mission-approved:'.$id)->count());
    }

    public function test_concurrent_reversals_restore_wallet_once_and_keep_ledger(): void
    {
        $member = $this->member();
        $credit = PointRules::credit($member->id, PointRules::snapshot('instagram_story'), 'mysql-reversal:'.$member->id, now()->toDateString());
        $admin = User::factory()->create(['role' => User::OPERATIONAL_ADMIN, 'status' => 'active']);
        $job = ['operation' => 'pointReversal', 'arguments' => [$admin->id, $member->public_id,
            ['transaction' => $credit->public_id, 'reason' => 'Concurrent correction']]];
        $results = $this->race([$job, $job], 'program_members', $member->id);
        $this->assertOutcomes($results, [200, 200]);
        $this->assertSame(100, $this->balance($member));
        $this->assertSame(1, DB::table('point_transactions')->where('reversal_of_id', $credit->id)->count());
        $this->assertSame(0, (int) DB::table('point_transactions')->where('program_member_id', $member->id)->where('ranking_eligible', true)->sum('points_delta'));
    }

    public function test_consent_withdrawal_while_tracker_writes_wait_prevents_both_writes(): void
    {
        $member = $this->member();
        foreach (['program_terms', 'progress_data'] as $type) {
            DB::table('user_consents')->insert(['user_id' => $member->user_id, 'consent_type' => $type,
                'policy_version' => 'mysql-v1', 'accepted_at' => now()]);
        }
        $job = ['operation' => 'trackerWeight', 'arguments' => [$member->user_id, $member->public_id,
            ['measured_on' => now()->toDateString(), 'weight_kg' => 70]]];
        $results = $this->race([$job, $job], 'program_members', $member->id, function () use ($member): void {
            DB::table('user_consents')->where('user_id', $member->user_id)->where('consent_type', 'progress_data')->update(['withdrawn_at' => now()]);
        });
        $this->assertOutcomes($results, [403, 403]);
        $this->assertSame(0, DB::table('weight_entries')->where('program_member_id', $member->id)->count());
    }

    public function test_concurrent_configuration_retries_create_one_active_version(): void
    {
        $admin = User::factory()->create(['role' => User::OPERATIONAL_ADMIN, 'status' => 'active']);
        $lockId = User::query()->where('role', User::OPERATIONAL_ADMIN)->orderBy('id')->value('id');
        $payload = ['event_type' => 'healthy_habit_challenge', 'points' => 41, 'ranking_eligible' => true,
            'reason' => 'Concurrent policy request', 'idempotency_key' => 'same-policy-request'];
        $job = ['operation' => 'pointRule', 'arguments' => [$admin->id, '', $payload]];
        $results = $this->race([$job, $job], 'users', $lockId);
        $this->assertOutcomes($results, [200, 201]);
        $this->assertSame(1, DB::table('point_rules')->where('event_type', 'healthy_habit_challenge')->where('is_active', true)->count());
        $this->assertSame(41, PointRules::snapshot('healthy_habit_challenge')['points']);
    }
}
