<?php

namespace Tests\MySql;

use App\Models\ProgramMember;
use App\Models\User;
use App\Support\RewardRedemption;
use Illuminate\Support\Facades\DB;

final class VoucherLifecycleConcurrencyTest extends PhaseTwoTestCase
{
    private function issuedVoucher(ProgramMember $member, User $admin): object
    {
        $reward = $this->reward($member);
        $claim = RewardRedemption::claim($member->user_id, $member->public_id, $reward->public_id, 'voucher-fixture')['record'];
        RewardRedemption::transition($admin->id, $claim->public_id, 'approve', 'Issue concurrency fixture');

        return DB::table('issued_vouchers')->where('reward_claim_id', $claim->id)->first();
    }

    public function test_different_use_keys_cannot_consume_a_voucher_twice(): void
    {
        $member = $this->member();
        $admin = User::factory()->create(['role' => User::OPERATIONAL_ADMIN, 'status' => 'active']);
        $voucher = $this->issuedVoucher($member, $admin);
        $results = $this->race([
            ['operation' => 'useVoucher', 'arguments' => [$admin->id, $voucher->public_id, 'use-one', 'First redemption']],
            ['operation' => 'useVoucher', 'arguments' => [$admin->id, $voucher->public_id, 'use-two', 'Second redemption']],
        ], 'program_members', $member->id);

        $this->assertOutcomes($results, [200, 409]);
        $record = DB::table('issued_vouchers')->find($voucher->id);
        $this->assertSame('used', $record->status);
        $this->assertSame($admin->id, $record->used_by);
        $this->assertContains($record->use_key, ['use-one', 'use-two']);
        $this->assertNotNull($record->used_at);
        $this->assertSame('fulfilled', DB::table('reward_claims')->find($voucher->reward_claim_id)->status);
        $this->assertSame(1, DB::table('audit_logs')->where('entity_type', 'issued_voucher')
            ->where('entity_id', $voucher->id)->where('action', 'voucher.used')->count());
        $this->assertSame(1, DB::table('audit_logs')->where('entity_type', 'reward_claim')
            ->where('entity_id', $voucher->reward_claim_id)->where('action', 'reward_claim.fulfilled')->count());
        $this->assertSame(0, $this->balance($member));
        $this->assertSame(1, DB::table('notifications')->where('program_member_id', $member->id)
            ->where('event_key', 'claim:'.DB::table('reward_claims')->find($voucher->reward_claim_id)->public_id.':fulfilled')->count());
    }

    public function test_identical_use_retries_return_the_same_voucher_without_duplicate_audits(): void
    {
        $member = $this->member();
        $admin = User::factory()->create(['role' => User::OPERATIONAL_ADMIN, 'status' => 'active']);
        $voucher = $this->issuedVoucher($member, $admin);
        $job = ['operation' => 'useVoucher', 'arguments' => [$admin->id, $voucher->public_id, 'same-use', 'Same reason']];
        $results = $this->race([$job, $job], 'program_members', $member->id);

        $this->assertOutcomes($results, [200, 200]);
        $this->assertSame($results[0]['id'], $results[1]['id']);
        $this->assertSame(1, DB::table('audit_logs')->where('entity_type', 'issued_voucher')
            ->where('entity_id', $voucher->id)->where('action', 'voucher.used')->count());
        $this->assertSame('same-use', DB::table('issued_vouchers')->find($voucher->id)->use_key);
        $this->assertSame(1, DB::table('notifications')->where('program_member_id', $member->id)
            ->where('event_key', 'claim:'.DB::table('reward_claims')->find($voucher->reward_claim_id)->public_id.':fulfilled')->count());
    }

    public function test_audit_failure_rolls_back_both_concurrent_voucher_uses(): void
    {
        $member = $this->member();
        $admin = User::factory()->create(['role' => User::OPERATIONAL_ADMIN, 'status' => 'active']);
        $voucher = $this->issuedVoucher($member, $admin);
        $auditCount = DB::table('audit_logs')->count();
        $job = ['operation' => 'useVoucher', 'arguments' => [$admin->id, $voucher->public_id, 'rollback-use', 'Rollback reason']];
        DB::unprepared("CREATE TRIGGER phase2_fail_audit BEFORE INSERT ON audit_logs FOR EACH ROW
            SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'phase2 injected failure'");
        try {
            $results = $this->race([$job, $job], 'program_members', $member->id);
        } finally {
            DB::unprepared('DROP TRIGGER phase2_fail_audit');
        }

        $this->assertOutcomes($results, [500, 500]);
        $this->assertSame(['45000', '45000'], array_column($results, 'sqlstate'));
        $record = DB::table('issued_vouchers')->find($voucher->id);
        $this->assertSame('available', $record->status);
        $this->assertNull($record->used_at);
        $this->assertNull($record->used_by);
        $this->assertNull($record->use_key);
        $this->assertSame('issued', DB::table('reward_claims')->find($voucher->reward_claim_id)->status);
        $this->assertSame($auditCount, DB::table('audit_logs')->count());
        $this->assertSame(0, $this->balance($member));
    }

    public function test_fulfilled_notification_failure_rolls_back_both_voucher_use_attempts(): void
    {
        $member = $this->member();
        $admin = User::factory()->create(['role' => User::OPERATIONAL_ADMIN, 'status' => 'active']);
        $voucher = $this->issuedVoucher($member, $admin);
        $auditCount = DB::table('audit_logs')->count();
        $notificationCount = DB::table('notifications')->count();
        $job = ['operation' => 'useVoucher', 'arguments' => [$admin->id, $voucher->public_id, 'failed-notification', 'Notification rollback']];
        DB::unprepared("CREATE TRIGGER phase2_fail_notification BEFORE INSERT ON notifications FOR EACH ROW
            SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'phase2 injected failure'");
        try {
            $results = $this->race([$job, $job], 'program_members', $member->id);
        } finally {
            DB::unprepared('DROP TRIGGER phase2_fail_notification');
        }

        $this->assertOutcomes($results, [500, 500]);
        $this->assertSame(['45000', '45000'], array_column($results, 'sqlstate'));
        $record = DB::table('issued_vouchers')->find($voucher->id);
        $this->assertSame('available', $record->status);
        $this->assertNull($record->used_at);
        $this->assertNull($record->used_by);
        $this->assertNull($record->use_key);
        $this->assertSame('issued', DB::table('reward_claims')->find($voucher->reward_claim_id)->status);
        $this->assertSame($auditCount, DB::table('audit_logs')->count());
        $this->assertSame($notificationCount, DB::table('notifications')->count());
        $this->assertSame(0, $this->balance($member));
    }
}
