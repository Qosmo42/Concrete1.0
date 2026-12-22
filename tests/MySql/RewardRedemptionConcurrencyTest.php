<?php

namespace Tests\MySql;

use App\Models\User;
use App\Support\RewardRedemption;
use Illuminate\Support\Facades\DB;
use PHPUnit\Framework\Attributes\DataProvider;

final class RewardRedemptionConcurrencyTest extends PhaseTwoTestCase
{
    public function test_last_stock_is_reserved_for_only_one_concurrent_member(): void
    {
        $first = $this->member();
        $second = $this->member(program: $first->program);
        $reward = $this->reward($first);
        $results = $this->race([$this->claimJob($first, $reward, 'last-one'),
            $this->claimJob($second, $reward, 'last-two')], 'rewards', $reward->id);

        $this->assertOutcomes($results, [200, 409]);
        $this->assertSame(1, DB::table('reward_claims')->where('reward_id', $reward->id)->count());
        $this->assertSame(1, DB::table('rewards')->find($reward->id)->stock_reserved);
        $this->assertSame(100, $this->balance($first) + $this->balance($second));
        $this->assertSame(1, DB::table('point_transactions')->whereIn('program_member_id', [$first->id, $second->id])
            ->where('event_type', 'reward_debit')->count());
    }

    public function test_same_wallet_cannot_be_spent_twice_on_different_rewards(): void
    {
        $member = $this->member();
        $first = $this->reward($member);
        $second = $this->reward($member);
        $results = $this->race([$this->claimJob($member, $first, 'spend-one'),
            $this->claimJob($member, $second, 'spend-two')], 'program_members', $member->id);

        $this->assertOutcomes($results, [200, 409]);
        $this->assertSame(0, $this->balance($member));
        $this->assertSame(1, DB::table('reward_claims')->where('program_member_id', $member->id)->count());
        $this->assertSame(1, (int) DB::table('rewards')->whereIn('id', [$first->id, $second->id])->sum('stock_reserved'));
    }

    public function test_duplicate_request_key_returns_one_claim_and_one_debit(): void
    {
        $member = $this->member();
        $reward = $this->reward($member, ['stock' => 2]);
        $job = $this->claimJob($member, $reward, 'same-request');
        $results = $this->race([$job, $job], 'program_members', $member->id);

        $this->assertOutcomes($results, [200, 200]);
        $this->assertSame($results[0]['id'], $results[1]['id']);
        $this->assertEqualsCanonicalizing([true, false], array_column($results, 'created'));
        $this->assertSame(0, $this->balance($member));
        $this->assertSame(1, DB::table('reward_claims')->where('program_member_id', $member->id)->count());
        $this->assertSame(1, DB::table('rewards')->find($reward->id)->stock_reserved);
        $this->assertSame(1, DB::table('point_transactions')->where('program_member_id', $member->id)
            ->where('event_type', 'reward_debit')->count());
    }

    public function test_duplicate_key_for_different_rewards_cannot_create_two_claims(): void
    {
        $member = $this->member(200);
        $first = $this->reward($member);
        $second = $this->reward($member);
        $results = $this->race([$this->claimJob($member, $first, 'same-key'),
            $this->claimJob($member, $second, 'same-key')], 'program_members', $member->id);

        $this->assertOutcomes($results, [200, 409]);
        $this->assertSame(100, $this->balance($member));
        $this->assertSame(1, DB::table('reward_claims')->where('program_member_id', $member->id)->count());
    }

    public function test_approval_and_member_cancellation_have_one_terminal_outcome(): void
    {
        $member = $this->member();
        $reward = $this->reward($member);
        $claim = RewardRedemption::claim($member->user_id, $member->public_id, $reward->public_id, 'transition-race')['record'];
        $admin = User::factory()->create(['role' => User::OPERATIONAL_ADMIN, 'status' => 'active']);
        $results = $this->race([
            ['operation' => 'transition', 'arguments' => [$admin->id, $claim->public_id, 'approve', 'Concurrent approval']],
            ['operation' => 'transition', 'arguments' => [$member->user_id, $claim->public_id, 'cancel', 'Concurrent cancellation', true]],
        ], 'program_members', $member->id);

        $this->assertOutcomes($results, [200, 409]);
        $claim = DB::table('reward_claims')->find($claim->id);
        $this->assertContains($claim->status, ['issued', 'cancelled']);
        $issued = $claim->status === 'issued';
        $this->assertSame($issued ? 0 : 100, $this->balance($member));
        $this->assertSame(0, DB::table('rewards')->find($reward->id)->stock_reserved);
        $this->assertSame($issued ? 0 : 1, DB::table('rewards')->find($reward->id)->stock);
        $this->assertSame($issued ? 1 : 0, DB::table('issued_vouchers')->where('reward_claim_id', $claim->id)->count());
        $this->assertSame($issued ? 0 : 1, DB::table('point_transactions')->where('reward_claim_id', $claim->id)
            ->where('event_type', 'reward_refund')->count());
    }

    public function test_concurrent_claim_failures_roll_back_stock_ledger_claim_and_audit(): void
    {
        $first = $this->member();
        $second = $this->member(program: $first->program);
        $reward = $this->reward($first);
        $auditCount = DB::table('audit_logs')->count();
        DB::unprepared("CREATE TRIGGER phase2_fail_audit BEFORE INSERT ON audit_logs FOR EACH ROW
            SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'phase2 injected failure'");
        try {
            $results = $this->race([$this->claimJob($first, $reward, 'rollback-one'),
                $this->claimJob($second, $reward, 'rollback-two')], 'rewards', $reward->id);
        } finally {
            DB::unprepared('DROP TRIGGER phase2_fail_audit');
        }

        $this->assertOutcomes($results, [500, 500]);
        $this->assertSame(['45000', '45000'], array_column($results, 'sqlstate'));
        $this->assertSame(0, DB::table('reward_claims')->where('reward_id', $reward->id)->count());
        $this->assertSame(0, DB::table('rewards')->find($reward->id)->stock_reserved);
        $this->assertSame(200, $this->balance($first) + $this->balance($second));
        $this->assertSame($auditCount, DB::table('audit_logs')->count());
        $this->assertSame(0, DB::table('point_transactions')->whereIn('program_member_id', [$first->id, $second->id])
            ->where('event_type', 'reward_debit')->count());
    }

    public function test_approval_failure_rolls_back_voucher_stock_status_and_audit(): void
    {
        $member = $this->member();
        $reward = $this->reward($member);
        $claim = RewardRedemption::claim($member->user_id, $member->public_id, $reward->public_id, 'approval-rollback')['record'];
        $admin = User::factory()->create(['role' => User::OPERATIONAL_ADMIN, 'status' => 'active']);
        $auditCount = DB::table('audit_logs')->count();
        $job = ['operation' => 'transition', 'arguments' => [$admin->id, $claim->public_id, 'approve', 'Rollback approval']];
        DB::unprepared("CREATE TRIGGER phase2_fail_audit BEFORE INSERT ON audit_logs FOR EACH ROW
            SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'phase2 injected failure'");
        try {
            $results = $this->race([$job, $job], 'program_members', $member->id);
        } finally {
            DB::unprepared('DROP TRIGGER phase2_fail_audit');
        }

        $this->assertOutcomes($results, [500, 500]);
        $this->assertSame(['45000', '45000'], array_column($results, 'sqlstate'));
        $this->assertSame('pending_verification', DB::table('reward_claims')->find($claim->id)->status);
        $this->assertNull(DB::table('reward_claims')->find($claim->id)->verified_at);
        $this->assertSame(1, DB::table('rewards')->find($reward->id)->stock);
        $this->assertSame(1, DB::table('rewards')->find($reward->id)->stock_reserved);
        $this->assertSame(0, DB::table('issued_vouchers')->where('reward_claim_id', $claim->id)->count());
        $this->assertSame(0, $this->balance($member));
        $this->assertSame($auditCount, DB::table('audit_logs')->count());
    }

    public function test_account_deactivation_while_claims_wait_prevents_both_debits(): void
    {
        $member = $this->member();
        $reward = $this->reward($member, ['stock' => 2]);
        $auditCount = DB::table('audit_logs')->count();
        $results = $this->race([$this->claimJob($member, $reward, 'deactivate-one'),
            $this->claimJob($member, $reward, 'deactivate-two')], 'program_members', $member->id, function () use ($member): void {
                DB::table('users')->where('id', $member->user_id)->update(['status' => 'inactive']);
            });

        $this->assertOutcomes($results, [403, 403]);
        $this->assertSame('inactive', DB::table('users')->find($member->user_id)->status);
        $this->assertSame(100, $this->balance($member));
        $this->assertSame(0, DB::table('reward_claims')->where('program_member_id', $member->id)->count());
        $this->assertSame(0, DB::table('point_transactions')->where('program_member_id', $member->id)
            ->where('event_type', 'reward_debit')->count());
        $this->assertSame(0, DB::table('rewards')->find($reward->id)->stock_reserved);
        $this->assertSame(2, DB::table('rewards')->find($reward->id)->stock);
        $this->assertSame($auditCount, DB::table('audit_logs')->count());
        $this->assertSame(0, DB::table('notifications')->where('program_member_id', $member->id)->count());
    }

    #[DataProvider('activationStates')]
    public function test_activation_and_claim_share_a_lock_order_without_server_errors(string $initialStatus): void
    {
        $member = $this->member();
        DB::table('program_members')->where('id', $member->id)->update(['status' => $initialStatus, 'joined_at' => null]);
        $reward = $this->reward($member);
        $admin = User::factory()->create(['role' => User::OPERATIONAL_ADMIN, 'status' => 'active']);
        $results = $this->race([
            ['operation' => 'activate', 'arguments' => [$admin->id, $member->public_id, 'Concurrent activation']],
            $this->claimJob($member, $reward, 'activation-claim'),
        ], 'program_members', $member->id);

        $this->assertSame($initialStatus === 'approved' ? 204 : 409, $results[0]['status']);
        $this->assertContains($results[1]['status'], $initialStatus === 'approved' ? [200, 409] : [200]);
        $claimed = $results[1]['status'] === 200;
        $record = DB::table('program_members')->find($member->id);
        $this->assertSame('active', $record->status);
        if ($initialStatus === 'approved') {
            $this->assertNotNull($record->joined_at);
        }
        $this->assertSame($initialStatus === 'approved' ? 1 : 0, DB::table('audit_logs')
            ->where('entity_type', 'program_member')->where('entity_id', $member->id)
            ->where('action', 'program_member.activated')->count());
        $this->assertSame($claimed ? 1 : 0, DB::table('reward_claims')->where('program_member_id', $member->id)->count());
        $this->assertSame($claimed ? 1 : 0, DB::table('point_transactions')->where('program_member_id', $member->id)
            ->where('event_type', 'reward_debit')->count());
        $this->assertSame($claimed ? 0 : 100, $this->balance($member));
        $this->assertSame($claimed ? 1 : 0, DB::table('rewards')->find($reward->id)->stock_reserved);
    }

    public static function activationStates(): array
    {
        return ['approved membership' => ['approved'], 'active membership retry' => ['active']];
    }
}
