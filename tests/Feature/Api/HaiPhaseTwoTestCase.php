<?php

namespace Tests\Feature\Api;

use App\Models\ProgramMember;
use Illuminate\Support\Facades\DB;

abstract class HaiPhaseTwoTestCase extends HaiApiTestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        config(['hai_phase2.pic_approved' => true]);
        config(['hai_phase2.referral_hash_key' => str_repeat('synthetic-referral-key-', 2)]);
        foreach (['rewards', 'redemptions', 'vouchers', 'referrals', 'notifications'] as $domain) {
            config(["hai_phase2.{$domain}_enabled" => true]);
        }
    }

    protected function fundedMember(int $points = 100): ProgramMember
    {
        $member = $this->member();
        $this->consent($member, 'program_terms');
        DB::table('point_transactions')->insert([
            'program_member_id' => $member->id, 'event_type' => 'fixture_credit', 'points_delta' => $points,
            'ranking_eligible' => false, 'idempotency_key' => 'fixture:'.$member->id, 'created_at' => now(),
        ]);

        return $member;
    }

    protected function reward(ProgramMember $member, array $attributes = []): object
    {
        return $this->insert('rewards', $attributes + ['program_id' => $member->program_id,
            'name' => 'Synthetic reward', 'reward_type' => 'voucher', 'point_cost' => 10,
            'stock' => 2, 'stock_reserved' => 0, 'starts_at' => now()->subDay(),
            'expires_at' => now()->addDays(10), 'is_active' => true, 'terms' => 'Fixture only.']);
    }

    protected function claimUrl(ProgramMember $member): string
    {
        return '/api/member/programs/'.$member->public_id.'/reward-claims';
    }

    protected function submitClaim(ProgramMember $member, object $reward, string $key = 'request-one'): string
    {
        return $this->actingAs($member->user)->postJson($this->claimUrl($member), [
            'reward_id' => $reward->public_id, 'idempotency_key' => $key,
        ])->assertCreated()->json('data.id');
    }
}
