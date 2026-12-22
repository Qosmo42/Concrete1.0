<?php

namespace Tests\Feature\Api;

use Illuminate\Support\Facades\DB;

class HaiVoucherTest extends HaiPhaseTwoTestCase
{
    public function test_manual_use_requires_admin_code_and_is_idempotent(): void
    {
        [$member, $claim, $voucher] = $this->issued();
        $url = '/api/admin/vouchers/'.$voucher->public_id.'/verification';
        $payload = ['code' => $voucher->code, 'idempotency_key' => 'verify-one', 'reason' => 'Manual verification'];
        $this->actingAs($member->user)->postJson($url, $payload)->assertForbidden();
        $memberUrl = '/api/member/programs/'.$member->public_id.'/vouchers';
        $this->getJson($memberUrl)->assertOk()->assertJsonPath('data.0.status', 'available');
        $this->getJson($memberUrl.'/'.$voucher->public_id)->assertOk()->assertJsonPath('data.code', $voucher->code)
            ->assertJsonMissingPath('data.used_by')->assertJsonMissingPath('data.use_key');
        $this->actingAs($this->admin())->postJson($url, array_replace($payload, ['code' => str_repeat('A', 32)]))->assertNotFound();
        $this->postJson($url, [])->assertUnprocessable();
        $this->postJson($url, $payload)->assertOk()->assertJsonPath('data.status', 'used');
        $this->postJson($url, $payload)->assertOk();
        $this->postJson($url, array_replace($payload, ['idempotency_key' => 'verify-two']))->assertConflict();
        $this->postJson($url, array_replace($payload, ['reason' => 'Changed']))->assertConflict();
        $this->assertDatabaseHas('reward_claims', ['public_id' => $claim, 'status' => 'fulfilled']);
        $this->assertSame(1, DB::table('audit_logs')->where('action', 'voucher.used')->count());
        $this->getJson('/api/admin/vouchers')->assertOk()->assertJsonCount(1, 'data');
        $this->getJson('/api/admin/vouchers/'.$voucher->public_id)->assertOk()->assertJsonPath('data.status', 'used');
        config(['hai_phase2.allow_issued_reversal' => true]);
        $this->postJson('/api/admin/reward-claims/'.$claim.'/transitions', ['action' => 'reverse', 'reason' => 'Already used'])->assertConflict();
        $this->assertDatabaseMissing('point_transactions', ['event_type' => 'reward_refund']);
    }

    public function test_back_office_lists_show_names_and_filter_by_search_and_status(): void
    {
        [$member, $claim, $voucher] = $this->issued();
        $program = $member->program->public_id;
        $this->actingAs($this->admin());
        $this->getJson('/api/admin/vouchers?program='.$program.'&status=available&q=Synthetic')->assertOk()
            ->assertJsonCount(1, 'data')->assertJsonPath('data.0.reward_name', 'Synthetic reward')
            ->assertJsonPath('data.0.member_name', $member->user->name);
        $this->getJson('/api/admin/vouchers?status=used')->assertOk()->assertJsonCount(0, 'data');
        $this->getJson('/api/admin/vouchers?q=nothing-matches')->assertOk()->assertJsonCount(0, 'data');
        $this->getJson('/api/admin/reward-claims?status=issued&q='.$member->user->name)->assertOk()
            ->assertJsonCount(1, 'data')->assertJsonPath('data.0.reward_name', 'Synthetic reward')
            ->assertJsonPath('data.0.member_name', $member->user->name);
        $this->getJson('/api/admin/reward-claims?status=rejected')->assertOk()->assertJsonCount(0, 'data');
        $this->getJson('/api/admin/rewards?program='.$program.'&status=active&q=synthetic')->assertOk()->assertJsonCount(1, 'data');
        $this->getJson('/api/admin/rewards?status=inactive')->assertOk()->assertJsonCount(0, 'data');
        $this->getJson('/api/admin/vouchers?status=bogus')->assertUnprocessable();
        $this->actingAs($member->user)->getJson('/api/member/programs/'.$member->public_id.'/reward-claims')
            ->assertOk()->assertJsonPath('data.0.reward_name', 'Synthetic reward');
        $this->travel(8)->days();
        $this->actingAs($this->admin())->getJson('/api/admin/vouchers?status=expired')->assertOk()->assertJsonCount(1, 'data');
        $this->getJson('/api/admin/vouchers?status=available')->assertOk()->assertJsonCount(0, 'data');
    }

    public function test_expiry_ownership_and_reversal_prevent_use(): void
    {
        [$member, $claim, $voucher] = $this->issued();
        $other = $this->fundedMember();
        $this->actingAs($other->user)->getJson('/api/member/programs/'.$other->public_id.'/vouchers/'.$voucher->public_id)->assertNotFound();
        $admin = $this->admin();
        $this->actingAs($admin)->postJson('/api/admin/reward-claims/'.$claim.'/transitions', ['action' => 'reverse', 'reason' => 'Disabled'])->assertConflict();
        config(['hai_phase2.allow_issued_reversal' => true]);
        $this->postJson('/api/admin/reward-claims/'.$claim.'/transitions', ['action' => 'reverse', 'reason' => 'Return'])
            ->assertOk()->assertJsonPath('data.status', 'reversed');
        $this->postJson('/api/admin/vouchers/'.$voucher->public_id.'/verification', [
            'code' => $voucher->code, 'idempotency_key' => 'one', 'reason' => 'No',
        ])->assertConflict();
        $this->assertDatabaseHas('issued_vouchers', ['id' => $voucher->id, 'status' => 'expired']);
        $this->assertSame(200, (int) DB::table('point_transactions')->sum('points_delta'));
        [$member, $claim, $voucher] = $this->issued();
        $this->travel(8)->days();
        $this->actingAs($member->user)->getJson('/api/member/programs/'.$member->public_id.'/vouchers/'.$voucher->public_id)
            ->assertOk()->assertJsonPath('data.status', 'expired');
        $this->actingAs($admin)->postJson('/api/admin/vouchers/'.$voucher->public_id.'/verification', [
            'code' => $voucher->code, 'idempotency_key' => 'two', 'reason' => 'Expired',
        ])->assertConflict();
    }

    public function test_issue_and_use_roll_back_on_audit_failure_and_retry_issue_is_single(): void
    {
        [$member, $claim, $voucher] = $this->issued();
        $admin = $this->admin();
        $this->actingAs($admin)->postJson('/api/admin/reward-claims/'.$claim.'/transitions', ['action' => 'approve', 'reason' => 'Retry'])->assertOk();
        $this->assertDatabaseCount('issued_vouchers', 1);
        $this->rejectDatabaseInsert('deny_voucher_audit', 'audit_logs');
        $this->postJson('/api/admin/vouchers/'.$voucher->public_id.'/verification', [
            'code' => $voucher->code, 'idempotency_key' => 'one', 'reason' => 'Verify',
        ])->assertInternalServerError();
        $this->assertDatabaseHas('issued_vouchers', ['id' => $voucher->id, 'status' => 'available', 'used_at' => null]);
        $this->assertDatabaseHas('reward_claims', ['public_id' => $claim, 'status' => 'issued']);
    }

    private function issued(): array
    {
        $member = $this->fundedMember();
        $claim = $this->submitClaim($member, $this->reward($member));
        $this->actingAs($this->admin())->postJson('/api/admin/reward-claims/'.$claim.'/transitions', ['action' => 'approve', 'reason' => 'Issue'])
            ->assertOk()->assertJsonPath('data.status', 'issued');

        return [$member, $claim, DB::table('issued_vouchers')->orderByDesc('id')->first()];
    }

    public function test_claim_with_multiple_vouchers_can_use_each_voucher_before_fulfillment(): void
    {
        [$member, $claim, $first] = $this->issued();
        $second = $this->insert('issued_vouchers', ['reward_claim_id' => $first->reward_claim_id,
            'code' => strtoupper(bin2hex(random_bytes(16))), 'status' => 'available', 'issued_at' => now(), 'expires_at' => now()->addDay()]);
        $this->actingAs($this->admin());
        foreach ([$first, $second] as $index => $voucher) {
            $this->postJson('/api/admin/vouchers/'.$voucher->public_id.'/verification', [
                'code' => $voucher->code, 'idempotency_key' => 'verify-'.$index, 'reason' => 'Manual use',
            ])->assertOk();
            $this->assertDatabaseHas('reward_claims', ['public_id' => $claim, 'status' => $index === 0 ? 'issued' : 'fulfilled']);
        }
    }
}
