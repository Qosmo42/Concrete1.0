<?php

namespace Tests\Feature\Api;

use Illuminate\Support\Facades\DB;

class HaiRewardRedemptionTest extends HaiPhaseTwoTestCase
{
    public function test_claim_debits_reserves_snapshots_and_replays_without_duplicate_effects(): void
    {
        $member = $this->fundedMember();
        $reward = $this->reward($member);
        $url = $this->claimUrl($member);
        $claim = $this->submitClaim($member, $reward);
        $this->postJson($url, ['reward_id' => $reward->public_id, 'idempotency_key' => 'request-one', 'points_spent' => 1])
            ->assertOk()->assertJsonPath('data.id', $claim)->assertJsonPath('data.points_spent', 10);
        $this->assertSame(90, (int) DB::table('point_transactions')->sum('points_delta'));
        $this->assertDatabaseHas('rewards', ['id' => $reward->id, 'stock' => 2, 'stock_reserved' => 1]);
        $this->assertDatabaseCount('reward_claims', 1);
        $this->assertDatabaseCount('audit_logs', 1);
        $this->getJson($url)->assertOk()->assertJsonPath('data.0.id', $claim)->assertJsonMissingPath('data.0.policy_json');
        $this->getJson($url.'/'.$claim)->assertOk()->assertJsonMissingPath('data.idempotency_key');
        $otherReward = $this->reward($member);
        $this->postJson($url, ['reward_id' => $otherReward->public_id, 'idempotency_key' => 'request-one'])->assertConflict();
        $this->postJson($url, ['reward_id' => $reward->public_id, 'idempotency_key' => 'request-two'])->assertConflict();
    }

    public function test_cancellation_and_rejection_refund_once_and_keep_ledger_history(): void
    {
        $member = $this->fundedMember();
        $reward = $this->reward($member);
        $claim = $this->submitClaim($member, $reward);
        $url = $this->claimUrl($member).'/'.$claim.'/cancellation';
        $this->postJson($url, ['reason' => 'Cancel fixture'])->assertOk()->assertJsonPath('data.status', 'cancelled');
        $this->postJson($url, ['reason' => 'Retry'])->assertOk();
        $this->assertSame(100, (int) DB::table('point_transactions')->sum('points_delta'));
        $this->assertDatabaseCount('point_transactions', 3);
        $debit = DB::table('point_transactions')->where('event_type', 'reward_debit')->first();
        $this->assertDatabaseHas('point_transactions', ['event_type' => 'reward_refund', 'reversal_of_id' => $debit->id, 'ranking_eligible' => false]);
        $this->assertDatabaseHas('rewards', ['id' => $reward->id, 'stock_reserved' => 0, 'stock' => 2]);
        $claim = $this->submitClaim($member, $reward, 'request-two');
        $admin = $this->admin();
        $this->actingAs($admin)->postJson('/api/admin/reward-claims/'.$claim.'/transitions', ['action' => 'reject', 'reason' => 'Rejected'])
            ->assertOk()->assertJsonPath('data.status', 'rejected');
        $this->postJson('/api/admin/reward-claims/'.$claim.'/transitions', ['action' => 'approve', 'reason' => 'Invalid'])->assertConflict();
        $this->assertSame(100, (int) DB::table('point_transactions')->sum('points_delta'));
    }

    public function test_approval_issues_once_and_manual_gift_fulfillment_has_terminal_state(): void
    {
        $member = $this->fundedMember();
        $reward = $this->reward($member, ['reward_type' => 'gift']);
        $claim = $this->submitClaim($member, $reward);
        DB::table('rewards')->where('id', $reward->id)->update(['point_cost' => 90]);
        $this->actingAs($this->admin());
        $url = '/api/admin/reward-claims/'.$claim.'/transitions';
        $this->postJson($url, ['action' => 'approve', 'reason' => 'Accepted'])->assertOk()->assertJsonPath('data.points_spent', 10);
        $this->postJson($url, ['action' => 'approve', 'reason' => 'Retry'])->assertOk();
        $this->assertDatabaseHas('rewards', ['id' => $reward->id, 'stock' => 1, 'stock_reserved' => 0]);
        $this->postJson($url, ['action' => 'reverse', 'reason' => 'Disabled'])->assertConflict();
        $this->postJson($url, ['action' => 'fulfill', 'reason' => 'Handed over', 'fulfillment_reference' => 'synthetic-receipt-1'])->assertOk()->assertJsonPath('data.status', 'fulfilled');
        config(['hai_phase2.allow_issued_reversal' => true]);
        $this->postJson($url, ['action' => 'reverse', 'reason' => 'Too late'])->assertConflict();
        $this->assertDatabaseCount('issued_vouchers', 0);
        $this->getJson('/api/admin/reward-claims')->assertOk()->assertJsonPath('data.0.id', $claim);
        $this->getJson('/api/admin/reward-claims/'.$claim)->assertOk()->assertJsonPath('data.program_member_id', $member->public_id);
    }

    public function test_validation_balance_stock_dates_and_ownership(): void
    {
        $member = $this->fundedMember(5);
        $reward = $this->reward($member);
        $this->actingAs($member->user)->postJson($this->claimUrl($member), [])->assertUnprocessable();
        $this->postJson($this->claimUrl($member), ['reward_id' => $reward->id, 'idempotency_key' => 'one'])->assertUnprocessable();
        $payload = ['reward_id' => $reward->public_id, 'idempotency_key' => 'one'];
        $this->postJson($this->claimUrl($member), $payload)->assertConflict();
        DB::table('rewards')->where('id', $reward->id)->update(['point_cost' => 1, 'stock' => 0]);
        $this->postJson($this->claimUrl($member), $payload)->assertConflict();
        DB::table('rewards')->where('id', $reward->id)->update(['stock' => 1, 'expires_at' => now()]);
        $this->postJson($this->claimUrl($member), $payload)->assertConflict();
        DB::table('rewards')->where('id', $reward->id)->update(['expires_at' => now()->addDay()]);
        $claim = $this->submitClaim($member, $reward);
        $other = $this->fundedMember();
        $this->actingAs($other->user)->getJson($this->claimUrl($other).'/'.$claim)->assertNotFound();
        $this->postJson($this->claimUrl($other).'/'.$claim.'/cancellation', ['reason' => 'Steal'])->assertNotFound();
        $this->postJson($this->claimUrl($member), $payload)->assertNotFound();
        $this->postJson('/api/admin/reward-claims/'.$claim.'/transitions', ['action' => 'approve', 'reason' => 'No'])->assertForbidden();
        $this->assertDatabaseCount('reward_claims', 1);
    }

    public function test_claim_and_refund_roll_back_on_audit_failure(): void
    {
        $member = $this->fundedMember();
        $reward = $this->reward($member);
        $this->rejectDatabaseInsert('deny_claim_audit', 'audit_logs');
        $this->actingAs($member->user)->postJson($this->claimUrl($member), ['reward_id' => $reward->public_id, 'idempotency_key' => 'one'])
            ->assertInternalServerError()->assertExactJson(['message' => 'Internal Server Error.']);
        $this->assertDatabaseCount('reward_claims', 0);
        $this->assertDatabaseCount('point_transactions', 1);
        $this->assertDatabaseHas('rewards', ['id' => $reward->id, 'stock_reserved' => 0]);
        DB::unprepared('DROP TRIGGER deny_claim_audit');
        $claim = $this->submitClaim($member, $reward);
        $this->rejectDatabaseInsert('deny_refund_audit', 'audit_logs');
        $this->postJson($this->claimUrl($member).'/'.$claim.'/cancellation', ['reason' => 'Cancel'])->assertInternalServerError();
        $this->assertDatabaseCount('point_transactions', 2);
        $this->assertDatabaseHas('reward_claims', ['public_id' => $claim, 'status' => 'pending_verification']);
        $this->assertDatabaseHas('rewards', ['id' => $reward->id, 'stock_reserved' => 1]);
    }

    public function test_expiry_uses_snapshotted_refund_policy(): void
    {
        config(['hai_phase2.refund_expired' => true]);
        $member = $this->fundedMember();
        $claim = $this->submitClaim($member, $this->reward($member));
        config(['hai_phase2.refund_expired' => false]);
        $this->travel(25)->hours();
        $this->actingAs($this->admin())->postJson('/api/admin/reward-claims/'.$claim.'/transitions', ['action' => 'expire', 'reason' => 'Timed out'])
            ->assertOk()->assertJsonPath('data.status', 'expired');
        $this->assertSame(100, (int) DB::table('point_transactions')->sum('points_delta'));
    }

    public function test_late_cancellation_cannot_bypass_expiry_policy_and_suspended_claim_cannot_issue(): void
    {
        config(['hai_phase2.refund_pending_expired' => false]);
        $member = $this->fundedMember();
        $claim = $this->submitClaim($member, $this->reward($member));
        $member->update(['status' => 'suspended']);
        $admin = $this->admin();
        $url = '/api/admin/reward-claims/'.$claim.'/transitions';
        $this->actingAs($admin)->postJson($url, ['action' => 'approve', 'reason' => 'Suspended'])->assertConflict();
        $member->update(['status' => 'active']);
        $this->travel(25)->hours();
        $this->actingAs($member->user)->postJson($this->claimUrl($member).'/'.$claim.'/cancellation', ['reason' => 'Late'])->assertConflict();
        $this->actingAs($admin)->postJson($url, ['action' => 'expire', 'reason' => 'Expired'])->assertOk();
        $this->assertDatabaseMissing('point_transactions', ['event_type' => 'reward_refund']);
        $this->assertSame(90, (int) DB::table('point_transactions')->sum('points_delta'));
    }

    public function test_automatic_approval_uses_one_atomic_claim_and_uppercase_keys_are_rejected(): void
    {
        config(['hai_phase2.approval_required' => false]);
        $member = $this->fundedMember();
        $reward = $this->reward($member);
        $this->actingAs($member->user)->postJson($this->claimUrl($member), ['reward_id' => $reward->public_id, 'idempotency_key' => 'UPPER'])
            ->assertUnprocessable();
        $claim = $this->submitClaim($member, $reward);
        $this->assertDatabaseHas('reward_claims', ['public_id' => $claim, 'status' => 'issued']);
        $this->assertDatabaseCount('issued_vouchers', 1);
        $this->assertDatabaseHas('rewards', ['id' => $reward->id, 'stock' => 1, 'stock_reserved' => 0]);
        $this->assertSame(90, (int) DB::table('point_transactions')->sum('points_delta'));
    }
}
