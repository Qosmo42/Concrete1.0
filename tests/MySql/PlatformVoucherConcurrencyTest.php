<?php

namespace Tests\MySql;

use App\Models\ProgramMember;
use Illuminate\Support\Facades\DB;

final class PlatformVoucherConcurrencyTest extends PhaseTwoTestCase
{
    private function platformVoucherReward(ProgramMember $member, array $attributes = []): object
    {
        return $this->reward($member, $attributes + [
            'reward_type' => 'platform_voucher', 'point_cost' => 0, 'stock' => 1, 'stock_reserved' => 0,
            'per_member_quota' => 1, 'brand' => 'ShopX', 'discount_label' => '20% OFF', 'platform' => 'shopee',
            'voucher_url' => 'https://shopee.co.id/promo', 'voucher_code' => 'HAI20',
        ]);
    }

    public function test_last_quota_slot_goes_to_only_one_concurrent_member(): void
    {
        $first = $this->member();
        $second = $this->member(program: $first->program);
        $reward = $this->platformVoucherReward($first);
        $results = $this->race([$this->claimJob($first, $reward, 'quota-one'),
            $this->claimJob($second, $reward, 'quota-two')], 'rewards', $reward->id);

        $this->assertOutcomes($results, [200, 409]);
        $this->assertSame(1, DB::table('reward_claims')->where('reward_id', $reward->id)->count());
        $this->assertSame(0, DB::table('rewards')->find($reward->id)->stock);
        $this->assertSame(0, DB::table('rewards')->find($reward->id)->stock_reserved);
        // A platform voucher is never debited - both wallets must still hold their full fixture balance.
        $this->assertSame(200, $this->balance($first) + $this->balance($second));
        $this->assertSame(0, DB::table('point_transactions')->whereIn('program_member_id', [$first->id, $second->id])
            ->where('event_type', 'reward_debit')->count());
    }

    public function test_a_member_cannot_win_two_concurrent_claims_on_the_same_voucher(): void
    {
        $member = $this->member();
        $reward = $this->platformVoucherReward($member, ['stock' => 5]);
        $results = $this->race([$this->claimJob($member, $reward, 'self-race-one'),
            $this->claimJob($member, $reward, 'self-race-two')], 'program_members', $member->id);

        $this->assertOutcomes($results, [200, 409]);
        $this->assertSame(1, DB::table('reward_claims')->where('program_member_id', $member->id)->count());
        $this->assertSame(4, DB::table('rewards')->find($reward->id)->stock);
        $this->assertSame(0, DB::table('rewards')->find($reward->id)->stock_reserved);
        $this->assertSame(100, $this->balance($member));
    }

    public function test_duplicate_request_key_for_platform_voucher_replays_one_claim(): void
    {
        $member = $this->member();
        $reward = $this->platformVoucherReward($member, ['stock' => 3]);
        $job = $this->claimJob($member, $reward, 'same-voucher-request');
        $results = $this->race([$job, $job], 'program_members', $member->id);

        $this->assertOutcomes($results, [200, 200]);
        $this->assertSame($results[0]['id'], $results[1]['id']);
        $this->assertEqualsCanonicalizing([true, false], array_column($results, 'created'));
        $this->assertSame(1, DB::table('reward_claims')->where('program_member_id', $member->id)->count());
        $this->assertSame(2, DB::table('rewards')->find($reward->id)->stock);
        $this->assertSame(100, $this->balance($member));
    }
}
