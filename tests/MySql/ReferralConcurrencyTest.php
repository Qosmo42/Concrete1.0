<?php

namespace Tests\MySql;

use App\Models\ProgramMember;
use App\Models\User;
use App\Support\ReferralWorkflow;
use Illuminate\Support\Facades\DB;

final class ReferralConcurrencyTest extends PhaseTwoTestCase
{
    private function referral(?ProgramMember $referrer = null): array
    {
        $referrer ??= $this->member();
        $candidateUser = User::factory()->create(['status' => 'active'])->refresh();
        $code = ReferralWorkflow::code($referrer->user_id, $referrer->public_id);
        $record = ReferralWorkflow::submit($referrer->user_id, $referrer->public_id,
            $candidateUser->email, $code, 'referral-'.$candidateUser->public_id)['record'];
        $candidate = $candidateUser->programMemberships()->create([
            'program_id' => $referrer->program_id, 'status' => 'active',
            'start_date' => now()->subDays(5)->toDateString(), 'end_date' => now()->addDays(60)->toDateString(),
        ])->refresh();
        DB::table('program_members')->where('id', $candidate->id)->update(['joined_at' => now()]);
        $admin = User::factory()->create(['role' => User::OPERATIONAL_ADMIN, 'status' => 'active']);

        return [$referrer, $candidate, $record, $admin];
    }

    public function test_concurrent_approvals_record_one_event_and_notification_without_bonus(): void
    {
        [$referrer, $candidate, $referral, $admin] = $this->referral();
        $job = ['operation' => 'referralReview', 'arguments' => [$admin->id, $referral->public_id, 'approved', 'Approve fixture']];
        $results = $this->race([$job, $job], 'programs', $referrer->program_id);

        $this->assertOutcomes($results, [200, 200]);
        $this->assertSame($referral->public_id, $results[0]['id']);
        $this->assertSame($results[0]['id'], $results[1]['id']);
        $this->assertSame('approved', DB::table('referral_invites')->find($referral->id)->status);
        $this->assertSame(1, DB::table('referral_events')->where('referral_invite_id', $referral->id)
            ->where('event_type', 'approved')->count());
        $this->assertSame(1, DB::table('audit_logs')->where('entity_type', 'referral_invite')
            ->where('entity_id', $referral->id)->where('action', 'referral.approved')->count());
        $this->assertSame(0, DB::table('point_transactions')->where('program_member_id', $referrer->id)
            ->where('event_type', 'referral_bonus')->count());
        $this->assertSame(100, $this->balance($referrer));
        $this->assertSame(1, DB::table('notifications')->where('program_member_id', $referrer->id)
            ->where('event_key', 'referral:'.$referral->public_id.':approved')->count());
    }

    public function test_concurrent_join_retries_credit_bonus_and_emit_event_and_notification_once(): void
    {
        [$referrer, $candidate, $referral, $admin] = $this->referral();
        ReferralWorkflow::review($admin->id, $referral->public_id, 'approved', 'Approve fixture');
        $job = ['operation' => 'referralReview', 'arguments' => [$admin->id, $referral->public_id,
            'joined', 'Join fixture', $candidate->public_id]];
        $results = $this->race([$job, $job], 'programs', $referrer->program_id);

        $this->assertOutcomes($results, [200, 200]);
        $record = DB::table('referral_invites')->find($referral->id);
        $this->assertSame('joined', $record->status);
        $this->assertSame($candidate->id, $record->candidate_program_member_id);
        $this->assertNotNull($record->candidate_joined_at);
        $this->assertSame(DB::table('program_members')->find($candidate->id)->joined_at, $record->candidate_joined_at);
        $this->assertSame(30, $record->bonus_points);
        $this->assertSame(130, $this->balance($referrer));
        $this->assertSame(1, DB::table('point_transactions')->where('program_member_id', $referrer->id)
            ->where('event_type', 'referral_bonus')->where('points_delta', 30)->where('ranking_eligible', false)->count());
        $this->assertSame(1, DB::table('referral_events')->where('referral_invite_id', $referral->id)
            ->where('event_type', 'joined')->count());
        $this->assertSame(1, DB::table('notifications')->where('program_member_id', $referrer->id)
            ->where('event_key', 'referral:'.$referral->public_id.':joined')->count());
    }

    public function test_approval_racing_join_never_credits_before_approval(): void
    {
        [$referrer, $candidate, $referral, $admin] = $this->referral();
        $results = $this->race([
            ['operation' => 'referralReview', 'arguments' => [$admin->id, $referral->public_id, 'approved', 'Approve fixture']],
            ['operation' => 'referralReview', 'arguments' => [$admin->id, $referral->public_id,
                'joined', 'Join fixture', $candidate->public_id]],
        ], 'programs', $referrer->program_id);

        $this->assertSame(200, $results[0]['status']);
        $this->assertContains($results[1]['status'], [200, 409]);
        $joined = $results[1]['status'] === 200;
        $record = DB::table('referral_invites')->find($referral->id);
        $this->assertSame($joined ? 'joined' : 'approved', $record->status);
        $this->assertSame($joined ? $candidate->id : null, $record->candidate_program_member_id);
        $this->assertSame($joined ? 30 : 0, $record->bonus_points);
        $this->assertSame($joined ? 130 : 100, $this->balance($referrer));
        $events = DB::table('referral_events')->where('referral_invite_id', $referral->id)->orderBy('id')->pluck('event_type')->all();
        $this->assertSame($joined ? ['submitted', 'approved', 'joined'] : ['submitted', 'approved'], $events);
        $this->assertSame($joined ? 1 : 0, DB::table('point_transactions')->where('program_member_id', $referrer->id)
            ->where('event_type', 'referral_bonus')->count());
        $this->assertSame(1, DB::table('notifications')->where('program_member_id', $referrer->id)
            ->where('event_key', 'referral:'.$referral->public_id.':approved')->count());
        $this->assertSame($joined ? 1 : 0, DB::table('notifications')->where('program_member_id', $referrer->id)
            ->where('event_key', 'referral:'.$referral->public_id.':joined')->count());
    }

    public function test_notification_failure_rolls_back_both_join_attempts_and_bonus_events(): void
    {
        [$referrer, $candidate, $referral, $admin] = $this->referral();
        ReferralWorkflow::review($admin->id, $referral->public_id, 'approved', 'Approve fixture');
        $auditCount = DB::table('audit_logs')->count();
        $notificationCount = DB::table('notifications')->count();
        $job = ['operation' => 'referralReview', 'arguments' => [$admin->id, $referral->public_id,
            'joined', 'Join fixture', $candidate->public_id]];
        DB::unprepared("CREATE TRIGGER phase2_fail_notification BEFORE INSERT ON notifications FOR EACH ROW
            SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'phase2 injected failure'");
        try {
            $results = $this->race([$job, $job], 'programs', $referrer->program_id);
        } finally {
            DB::unprepared('DROP TRIGGER phase2_fail_notification');
        }

        $this->assertOutcomes($results, [500, 500]);
        $this->assertSame(['45000', '45000'], array_column($results, 'sqlstate'));
        $record = DB::table('referral_invites')->find($referral->id);
        $this->assertSame('approved', $record->status);
        $this->assertNull($record->candidate_program_member_id);
        $this->assertNull($record->candidate_joined_at);
        $this->assertSame(0, $record->bonus_points);
        $this->assertSame(100, $this->balance($referrer));
        $this->assertSame(0, DB::table('point_transactions')->where('program_member_id', $referrer->id)
            ->where('event_type', 'referral_bonus')->count());
        $this->assertSame(['submitted', 'approved'], DB::table('referral_events')->where('referral_invite_id', $referral->id)
            ->orderBy('id')->pluck('event_type')->all());
        $this->assertSame($auditCount, DB::table('audit_logs')->count());
        $this->assertSame($notificationCount, DB::table('notifications')->count());
    }

    public function test_same_candidate_cannot_be_submitted_by_two_referrers_in_one_program(): void
    {
        $first = $this->member();
        $second = $this->member(program: $first->program);
        $firstCode = ReferralWorkflow::code($first->user_id, $first->public_id);
        $secondCode = ReferralWorkflow::code($second->user_id, $second->public_id);
        $email = 'candidate-'.$first->public_id.'@example.test';
        $hash = ReferralWorkflow::contactHash($email);
        $results = $this->race([
            ['operation' => 'referralSubmit', 'arguments' => [$first->user_id, $first->public_id, $email, $firstCode, 'global-one']],
            ['operation' => 'referralSubmit', 'arguments' => [$second->user_id, $second->public_id,
                ' '.strtoupper($email).' ', $secondCode, 'global-two']],
        ], 'programs', $first->program_id);

        $this->assertOutcomes($results, [200, 409]);
        $this->assertSame(1, DB::table('referral_candidates')->where('program_id', $first->program_id)
            ->where('candidate_contact_hash', $hash)->count());
        $referrals = DB::table('referral_invites')->whereIn('referrer_program_member_id', [$first->id, $second->id])->get();
        $this->assertCount(1, $referrals);
        $this->assertSame($hash, $referrals->first()->candidate_contact_hash);
        $this->assertSame('submitted', $referrals->first()->status);
        $this->assertSame(1, DB::table('referral_events')->where('referral_invite_id', $referrals->first()->id)
            ->where('event_type', 'submitted')->count());
        $this->assertSame(200, $this->balance($first) + $this->balance($second));
    }

    public function test_concurrent_distinct_joins_cannot_exceed_the_referrer_bonus_cap(): void
    {
        [$referrer, $firstCandidate, $firstReferral, $admin] = $this->referral();
        [, $secondCandidate, $secondReferral] = $this->referral($referrer);
        ReferralWorkflow::review($admin->id, $firstReferral->public_id, 'approved', 'Approve first');
        ReferralWorkflow::review($admin->id, $secondReferral->public_id, 'approved', 'Approve second');
        $results = $this->race([
            ['operation' => 'referralReview', 'arguments' => [$admin->id, $firstReferral->public_id,
                'joined', 'First joined', $firstCandidate->public_id]],
            ['operation' => 'referralReview', 'arguments' => [$admin->id, $secondReferral->public_id,
                'joined', 'Second joined', $secondCandidate->public_id]],
        ], 'programs', $referrer->program_id);

        $this->assertOutcomes($results, [200, 200]);
        $records = DB::table('referral_invites')->whereIn('id', [$firstReferral->id, $secondReferral->id])->get();
        $this->assertSame(['joined', 'joined'], $records->pluck('status')->all());
        $this->assertEqualsCanonicalizing([0, 30], $records->pluck('bonus_points')->all());
        $this->assertSame(130, $this->balance($referrer));
        $this->assertSame(1, DB::table('point_transactions')->where('program_member_id', $referrer->id)
            ->where('event_type', 'referral_bonus')->count());
        $this->assertSame(30, (int) DB::table('point_transactions')->where('program_member_id', $referrer->id)
            ->where('event_type', 'referral_bonus')->sum('points_delta'));
        $this->assertSame(2, DB::table('referral_events')->whereIn('referral_invite_id', [$firstReferral->id, $secondReferral->id])
            ->where('event_type', 'joined')->count());
        $this->assertSame(2, DB::table('notifications')->where('program_member_id', $referrer->id)
            ->whereIn('event_key', ['referral:'.$firstReferral->public_id.':joined', 'referral:'.$secondReferral->public_id.':joined'])->count());
    }
}
