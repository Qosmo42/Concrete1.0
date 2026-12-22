<?php

namespace Tests\Feature\Api;

use App\Models\Program;
use App\Models\ProgramMember;
use Illuminate\Support\Facades\DB;

class HaiPlatformVoucherTest extends HaiPhaseTwoTestCase
{
    private function voucherReward(ProgramMember $member, array $attributes = []): object
    {
        return $this->reward($member, $attributes + [
            'reward_type' => 'platform_voucher', 'point_cost' => 10, 'stock' => 2, 'stock_reserved' => 0,
            'brand' => 'ShopX', 'discount_label' => '20% OFF', 'platform' => 'shopee',
            'voucher_url' => 'https://shopee.co.id/promo', 'voucher_code' => 'HAI20',
        ]);
    }

    private function fundedProgramMember(Program $program, int $points): ProgramMember
    {
        $member = $this->member($program);
        $this->consent($member, 'program_terms');
        DB::table('point_transactions')->insert([
            'program_member_id' => $member->id, 'event_type' => 'fixture_credit', 'points_delta' => $points,
            'ranking_eligible' => false, 'idempotency_key' => 'fixture:'.$member->id, 'created_at' => now(),
        ]);

        return $member;
    }

    public function test_claim_is_instant_debits_points_without_touching_the_leaderboard_and_masks_code_until_claimed(): void
    {
        $member = $this->fundedMember(10);
        $reward = $this->voucherReward($member);
        $url = $this->claimUrl($member);

        $this->actingAs($member->user)->getJson('/api/member/programs/'.$member->public_id.'/rewards/'.$reward->public_id)
            ->assertOk()->assertJsonMissingPath('data.voucher_code')->assertJsonMissingPath('data.voucher_url')
            ->assertJsonPath('data.point_cost', 10)->assertJsonPath('data.claimed', false);

        $claim = $this->postJson($url, ['reward_id' => $reward->public_id, 'idempotency_key' => 'request-one'])
            ->assertCreated()->assertJsonPath('data.status', 'issued')->assertJsonPath('data.points_spent', 10)
            ->assertJsonPath('data.voucher_code', 'HAI20')->assertJsonPath('data.voucher_url', 'https://shopee.co.id/promo')
            ->assertJsonMissingPath('data.policy_json')->json('data.id');

        $this->assertSame(0, (int) DB::table('point_transactions')->where('program_member_id', $member->id)->sum('points_delta'));
        $this->assertDatabaseHas('point_transactions', ['program_member_id' => $member->id, 'event_type' => 'reward_debit',
            'points_delta' => -10, 'ranking_eligible' => false]);
        $this->assertDatabaseHas('rewards', ['id' => $reward->id, 'stock' => 1, 'stock_reserved' => 0]);
        // The member-side notification must say the voucher is already usable, not that admin is still
        // processing it - a platform voucher claim is instant and has no further admin step.
        $this->assertDatabaseHas('notifications', ['program_member_id' => $member->id, 'event_type' => 'reward_claim_status']);
        $payload = json_decode(DB::table('notifications')->where('program_member_id', $member->id)
            ->where('event_type', 'reward_claim_status')->value('payload_json'), true);
        $this->assertSame('issued', $payload['status']);
        $this->assertSame('platform_voucher', $payload['reward_type']);
        // No image was ever uploaded for this reward - the claim must say so plainly, never a stand-in photo.
        $this->getJson($url.'/'.$claim)->assertOk()->assertJsonPath('data.voucher_code', 'HAI20')->assertJsonPath('data.image_url', null);
        $this->getJson('/api/member/programs/'.$member->public_id.'/rewards/'.$reward->public_id)
            ->assertOk()->assertJsonPath('data.claimed', true);
    }

    public function test_a_member_cannot_claim_the_same_voucher_twice(): void
    {
        $member = $this->fundedMember(10);
        $reward = $this->voucherReward($member);
        $url = $this->claimUrl($member);
        $this->actingAs($member->user)->postJson($url, ['reward_id' => $reward->public_id, 'idempotency_key' => 'request-one'])->assertCreated();
        $this->postJson($url, ['reward_id' => $reward->public_id, 'idempotency_key' => 'request-two'])->assertConflict();
        $this->assertDatabaseCount('reward_claims', 1);
    }

    public function test_claim_requires_minimum_points_and_respects_claim_quota(): void
    {
        $program = $this->program();
        $poor = $this->fundedProgramMember($program, 5);
        $reward = $this->voucherReward($poor);
        $this->actingAs($poor->user)->postJson($this->claimUrl($poor), ['reward_id' => $reward->public_id, 'idempotency_key' => 'one'])
            ->assertConflict();

        DB::table('rewards')->where('id', $reward->id)->update(['stock' => 0]);
        $funded = $this->fundedProgramMember($program, 10);
        $this->actingAs($funded->user)->postJson($this->claimUrl($funded), ['reward_id' => $reward->public_id, 'idempotency_key' => 'one'])
            ->assertConflict();
        $this->assertDatabaseCount('reward_claims', 0);
    }

    public function test_sold_out_reward_stays_visible_in_catalog_but_cannot_be_claimed(): void
    {
        $member = $this->fundedMember(100);
        $reward = $this->voucherReward($member, ['stock' => 0]);

        $this->actingAs($member->user)->getJson('/api/member/programs/'.$member->public_id.'/rewards')
            ->assertOk()->assertJsonPath('data.0.id', $reward->public_id)->assertJsonPath('data.0.stock', 0)->assertJsonPath('data.0.claimed', false);
        $this->postJson($this->claimUrl($member), ['reward_id' => $reward->public_id, 'idempotency_key' => 'one'])->assertConflict();
        $this->assertDatabaseCount('reward_claims', 0);
    }

    public function test_expired_reward_is_hidden_from_the_catalog_but_claiming_it_fails_cleanly(): void
    {
        $member = $this->fundedMember(100);
        $reward = $this->voucherReward($member, ['expires_at' => now()->subDay()]);

        $this->actingAs($member->user)->getJson('/api/member/programs/'.$member->public_id.'/rewards')
            ->assertOk()->assertJsonCount(0, 'data');
        $this->getJson('/api/member/programs/'.$member->public_id.'/rewards/'.$reward->public_id)->assertNotFound();
        // Claiming by a known public_id bypasses the catalog filter, so the reward is found but refused, not 404.
        $this->postJson($this->claimUrl($member), ['reward_id' => $reward->public_id, 'idempotency_key' => 'one'])->assertConflict();
        $this->assertDatabaseCount('reward_claims', 0);
    }

    public function test_only_admin_can_manage_platform_vouchers_and_required_fields_are_enforced(): void
    {
        $program = $this->program();
        $member = $this->member($program);
        $payload = ['program_id' => $program->public_id, 'name' => 'Diskon Shopee', 'reward_type' => 'platform_voucher',
            'brand' => 'ShopX', 'discount_label' => '20% OFF', 'point_cost' => 50, 'platform' => 'shopee',
            'voucher_url' => 'https://shopee.co.id/promo', 'voucher_code' => 'HAI20', 'stock' => 10,
            'starts_at' => now()->subDay()->toIso8601String(), 'expires_at' => now()->addDays(30)->toIso8601String(),
            'terms' => 'Berlaku untuk member aktif.', 'is_active' => true, 'reason' => 'Fixture'];

        $this->actingAs($member->user)->postJson('/api/admin/rewards', $payload)->assertForbidden();

        $admin = $this->admin();
        $this->actingAs($admin)->postJson('/api/admin/rewards', collect($payload)->except(['brand', 'platform', 'voucher_url', 'voucher_code'])->all())
            ->assertUnprocessable()->assertJsonValidationErrors(['brand', 'platform', 'voucher_url', 'voucher_code']);

        $created = $this->postJson('/api/admin/rewards', $payload)->assertCreated()
            ->assertJsonPath('data.reward_type', 'platform_voucher')->assertJsonPath('data.voucher_code', 'HAI20')->json('data.id');
        $this->getJson('/api/admin/rewards/'.$created)->assertOk()->assertJsonPath('data.voucher_code', 'HAI20');
    }

    public function test_voucher_url_must_be_http_or_https(): void
    {
        $program = $this->program();
        $payload = ['program_id' => $program->public_id, 'name' => 'Diskon Shopee', 'reward_type' => 'platform_voucher',
            'brand' => 'ShopX', 'discount_label' => '20% OFF', 'point_cost' => 50, 'platform' => 'shopee',
            'voucher_code' => 'HAI20', 'stock' => 10,
            'starts_at' => now()->subDay()->toIso8601String(), 'expires_at' => now()->addDays(30)->toIso8601String(),
            'terms' => 'Berlaku untuk member aktif.', 'is_active' => true, 'reason' => 'Fixture'];

        $this->actingAs($this->admin())->postJson('/api/admin/rewards', $payload + ['voucher_url' => 'javascript:alert(1)'])
            ->assertUnprocessable()->assertJsonValidationErrors(['voucher_url']);
        $this->postJson('/api/admin/rewards', $payload + ['voucher_url' => 'ftp://shopee.co.id/promo'])
            ->assertUnprocessable()->assertJsonValidationErrors(['voucher_url']);
        $this->postJson('/api/admin/rewards', $payload + ['voucher_url' => 'https://shopee.co.id/promo'])->assertCreated();
        $this->postJson('/api/admin/rewards', $payload + ['voucher_url' => 'http://tokopedia.com/toko/promo'])->assertCreated();
    }

    private function uniquePayload($program, string $codes): array
    {
        return ['program_id' => $program->public_id, 'name' => 'Voucher Unik', 'reward_type' => 'platform_voucher',
            'brand' => 'ShopX', 'discount_label' => '20% OFF', 'point_cost' => 0, 'platform' => 'shopee',
            'voucher_url' => 'https://shopee.co.id/produk-1',
            'code_mode' => 'unique', 'voucher_codes' => $codes,
            'starts_at' => now()->subDay()->toIso8601String(), 'expires_at' => now()->addDays(30)->toIso8601String(),
            'terms' => 'Satu kode satu member.', 'is_active' => true, 'reason' => 'Fixture'];
    }

    public function test_unique_codes_are_imported_and_each_member_gets_a_different_one(): void
    {
        $program = $this->program();
        $first = $this->fundedProgramMember($program, 0);
        $second = $this->fundedProgramMember($program, 0);
        $third = $this->fundedProgramMember($program, 0);

        $this->actingAs($this->admin())->postJson('/api/admin/rewards', $this->uniquePayload($program, "AAA111\nBBB222, CCC333\nAAA111"))
            ->assertUnprocessable()->assertJsonValidationErrors(['voucher_codes']);
        $created = $this->postJson('/api/admin/rewards', $this->uniquePayload($program, "AAA111\nBBB222\n\nCCC333  "))
            ->assertCreated()->assertJsonPath('data.stock', 3)->assertJsonPath('data.codes_total', 3)
            ->assertJsonPath('data.codes_available', 3)->json('data.id');

        $taken = [];
        foreach ([$first, $second] as $i => $member) {
            $taken[] = $this->actingAs($member->user)->postJson($this->claimUrl($member), ['reward_id' => $created, 'idempotency_key' => 'k'.$i])
                ->assertCreated()->json('data.voucher_code');
        }
        $this->assertCount(2, array_unique($taken));
        $this->assertDatabaseHas('rewards', ['public_id' => $created, 'stock' => 1]);

        // Adding more codes later tops stock up; a code already on the voucher is refused.
        $this->actingAs($this->admin())->putJson('/api/admin/rewards/'.$created, $this->uniquePayload($program, 'AAA111'))
            ->assertUnprocessable()->assertJsonValidationErrors(['voucher_codes']);
        $this->putJson('/api/admin/rewards/'.$created, $this->uniquePayload($program, 'DDD444 EEE555'))
            ->assertOk()->assertJsonPath('data.codes_available', 3)->assertJsonPath('data.stock', 3);
        // Claimed rewards cannot flip to a shared code.
        $this->putJson('/api/admin/rewards/'.$created, ['code_mode' => 'shared', 'voucher_code' => 'X', 'stock' => 5] + $this->uniquePayload($program, ''))
            ->assertConflict();

        $this->actingAs($third->user)->postJson($this->claimUrl($third), ['reward_id' => $created, 'idempotency_key' => 'k3'])->assertCreated();
        $this->assertSame(3, DB::table('reward_voucher_codes')->whereNotNull('reward_claim_id')->count());
    }

    public function test_unique_mode_runs_out_when_codes_run_out(): void
    {
        $program = $this->program();
        $first = $this->fundedProgramMember($program, 0);
        $second = $this->fundedProgramMember($program, 0);
        $created = $this->actingAs($this->admin())->postJson('/api/admin/rewards', $this->uniquePayload($program, 'ONLY1'))
            ->assertCreated()->json('data.id');

        $this->actingAs($first->user)->postJson($this->claimUrl($first), ['reward_id' => $created, 'idempotency_key' => 'a'])
            ->assertCreated()->assertJsonPath('data.voucher_code', 'ONLY1');
        $this->actingAs($second->user)->postJson($this->claimUrl($second), ['reward_id' => $created, 'idempotency_key' => 'b'])->assertConflict();
    }

    public function test_archived_filter_lists_only_archived_rewards_and_allows_restore_and_delete(): void
    {
        $program = $this->program();
        $member = $this->fundedProgramMember($program, 0);
        $live = $this->voucherReward($member, ['name' => 'Still live']);
        $toArchive = $this->voucherReward($member, ['name' => 'To archive']);
        $admin = $this->actingAs($this->admin());

        $admin->deleteJson('/api/admin/rewards/'.$toArchive->public_id, ['reason' => 'Out of stock.'])->assertNoContent();

        $archivedList = $admin->getJson('/api/admin/rewards?program='.$program->public_id.'&status=archived')->assertOk();
        $ids = collect($archivedList->json('data'))->pluck('id');
        $this->assertTrue($ids->contains($toArchive->public_id));
        $this->assertFalse($ids->contains($live->public_id));

        $admin->postJson('/api/admin/rewards/'.$toArchive->public_id.'/restoration', ['reason' => 'Back in stock.'])->assertNoContent();
        $admin->deleteJson('/api/admin/rewards/'.$toArchive->public_id, ['reason' => 'Archive again.'])->assertNoContent();
        $admin->deleteJson('/api/admin/rewards/'.$toArchive->public_id.'/permanent', ['reason' => 'Never claimed.'])->assertNoContent();
        $this->assertNull(DB::table('rewards')->where('public_id', $toArchive->public_id)->first());
    }

    public function test_expired_reward_is_flagged_and_filterable_without_being_archived(): void
    {
        $program = $this->program();
        $member = $this->fundedProgramMember($program, 0);
        $live = $this->voucherReward($member, ['name' => 'Still live']);
        $expired = $this->voucherReward($member, ['name' => 'Past due', 'expires_at' => now()->subMinute()]);
        $admin = $this->actingAs($this->admin());

        // Expired is computed live from now(), not a stored flag: it shows up the instant
        // expires_at passes, with no archiving and no scheduled job required.
        $admin->getJson('/api/admin/rewards/'.$expired->public_id)->assertOk()->assertJsonPath('data.is_expired', true);
        $admin->getJson('/api/admin/rewards/'.$live->public_id)->assertOk()->assertJsonPath('data.is_expired', false);

        $expiredList = $admin->getJson('/api/admin/rewards?program='.$program->public_id.'&status=expired')->assertOk();
        $ids = collect($expiredList->json('data'))->pluck('id');
        $this->assertTrue($ids->contains($expired->public_id));
        $this->assertFalse($ids->contains($live->public_id));

        // An expired-but-still-"active" reward must not count as active anymore.
        $activeList = $admin->getJson('/api/admin/rewards?program='.$program->public_id.'&status=active')->assertOk();
        $activeIds = collect($activeList->json('data'))->pluck('id');
        $this->assertTrue($activeIds->contains($live->public_id));
        $this->assertFalse($activeIds->contains($expired->public_id));

        // It is also immediately unclaimable by a member, not just mislabeled in the admin table.
        $this->actingAs($member->user)->postJson($this->claimUrl($member),
            ['reward_id' => $expired->public_id, 'idempotency_key' => 'expired-claim'])->assertConflict();
    }

    public function test_platform_catalog_is_not_limited_to_shopee_and_tiktok_shop(): void
    {
        $admin = $this->admin();
        $program = $this->program();

        $this->actingAs($admin)->getJson('/api/admin/reward-platforms')->assertOk()
            ->assertJsonFragment(['name' => 'Shopee', 'slug' => 'shopee'])
            ->assertJsonFragment(['name' => 'TikTok Shop', 'slug' => 'tiktok_shop']);

        $slug = $this->postJson('/api/admin/reward-platforms', ['name' => 'Kimaya'])
            ->assertCreated()->assertJsonPath('data.name', 'Kimaya')->assertJsonPath('data.slug', 'kimaya')->json('data.slug');

        // Same name again (any casing) is rejected, never silently deduplicated into a second row.
        $this->postJson('/api/admin/reward-platforms', ['name' => 'kimaya'])
            ->assertUnprocessable()->assertJsonValidationErrors(['name']);
        // A name longer than the derived slug column (rewards.platform is varchar(32)) is rejected
        // up front, rather than risking a truncated/mismatched slug landing in the database.
        $this->postJson('/api/admin/reward-platforms', ['name' => str_repeat('a', 33)])
            ->assertUnprocessable()->assertJsonValidationErrors(['name']);
        $this->assertDatabaseCount('reward_platforms', 3);

        $payload = ['program_id' => $program->public_id, 'name' => 'Diskon Kimaya', 'reward_type' => 'platform_voucher',
            'brand' => 'Kimaya', 'discount_label' => '15% OFF', 'point_cost' => 50, 'platform' => $slug,
            'voucher_url' => 'https://kimayareserve.com/promo', 'voucher_code' => 'KIMAYA15', 'stock' => 10,
            'starts_at' => now()->subDay()->toIso8601String(), 'expires_at' => now()->addDays(30)->toIso8601String(),
            'terms' => 'Berlaku untuk member aktif.', 'is_active' => true, 'reason' => 'Fixture'];

        $this->postJson('/api/admin/rewards', $payload)->assertCreated()->assertJsonPath('data.platform', 'kimaya');

        // A platform slug that was never saved to the catalog (typo, or simply made up) is rejected.
        $this->postJson('/api/admin/rewards', array_replace($payload, ['platform' => 'does_not_exist']))
            ->assertUnprocessable()->assertJsonValidationErrors(['platform']);
    }

    public function test_image_upload_is_optional_on_a_platform_voucher(): void
    {
        $program = $this->program();
        $admin = $this->admin();
        $payload = ['program_id' => $program->public_id, 'name' => 'Diskon Shopee', 'reward_type' => 'platform_voucher',
            'brand' => 'ShopX', 'discount_label' => '20% OFF', 'point_cost' => 50, 'platform' => 'shopee',
            'voucher_url' => 'https://shopee.co.id/promo', 'voucher_code' => 'HAI20', 'stock' => 10,
            'starts_at' => now()->subDay()->toIso8601String(), 'expires_at' => now()->addDays(30)->toIso8601String(),
            'terms' => 'Berlaku untuk member aktif.', 'is_active' => true, 'reason' => 'Fixture'];

        $withoutImage = $this->actingAs($admin)->postJson('/api/admin/rewards', $payload)
            ->assertCreated()->assertJsonPath('data.image_url', null)->json('data.id');

        $created = $this->postJson('/api/admin/rewards', $payload + ['image' => $this->png()])
            ->assertCreated()->json('data');
        $this->assertNotNull($created['image_url']);

        $this->putJson('/api/admin/rewards/'.$withoutImage, $payload + ['image' => $this->png()])
            ->assertOk()->assertJsonPath('data.image_url', fn ($url) => $url !== null);
        $this->putJson('/api/admin/rewards/'.$created['id'], $payload + ['remove_image' => true])
            ->assertOk()->assertJsonPath('data.image_url', null);
    }

    public function test_publishing_an_active_reward_notifies_eligible_members_only(): void
    {
        $program = $this->program();
        $member = $this->member($program);
        $otherProgramMember = $this->member();
        $payload = ['program_id' => $program->public_id, 'name' => 'Diskon Shopee', 'reward_type' => 'platform_voucher',
            'brand' => 'ShopX', 'discount_label' => '20% OFF', 'point_cost' => 50, 'platform' => 'shopee',
            'voucher_url' => 'https://shopee.co.id/promo', 'voucher_code' => 'HAI20', 'stock' => 10,
            'starts_at' => now()->subDay()->toIso8601String(), 'expires_at' => now()->addDays(30)->toIso8601String(),
            'terms' => 'Berlaku untuk member aktif.', 'is_active' => true, 'reason' => 'Fixture'];

        $this->actingAs($this->admin())->postJson('/api/admin/rewards', $payload)->assertCreated();

        $this->assertDatabaseHas('notifications', ['program_member_id' => $member->id, 'event_type' => 'new_reward']);
        $this->assertDatabaseMissing('notifications', ['program_member_id' => $otherProgramMember->id, 'event_type' => 'new_reward']);

        // A draft (inactive) reward isn't visible to anyone yet, so it must not notify either.
        $this->postJson('/api/admin/rewards', array_replace($payload, ['is_active' => false]))->assertCreated();
        $this->assertDatabaseCount('notifications', 1);
    }

    public function test_manual_transitions_are_rejected_for_an_issued_platform_voucher_claim(): void
    {
        $member = $this->fundedMember(10);
        $reward = $this->voucherReward($member);
        $claim = $this->actingAs($member->user)->postJson($this->claimUrl($member),
            ['reward_id' => $reward->public_id, 'idempotency_key' => 'one'])->assertCreated()->json('data.id');

        $admin = $this->admin();
        foreach (['approve', 'reject', 'cancel', 'reverse', 'fulfill', 'expire'] as $action) {
            $this->actingAs($admin)->postJson('/api/admin/reward-claims/'.$claim.'/transitions',
                ['action' => $action, 'reason' => 'Attempted manual review', 'fulfillment_reference' => 'ref'])->assertConflict();
        }
        $this->actingAs($member->user)->postJson($this->claimUrl($member).'/'.$claim.'/cancellation', ['reason' => 'Member attempt'])->assertConflict();

        $this->assertDatabaseHas('reward_claims', ['public_id' => $claim, 'status' => 'issued']);
        $this->assertDatabaseHas('rewards', ['id' => $reward->id, 'stock' => 1, 'stock_reserved' => 0]);
        $this->assertSame(0, (int) DB::table('point_transactions')->where('program_member_id', $member->id)->sum('points_delta'));
        $this->assertDatabaseHas('point_transactions', ['program_member_id' => $member->id, 'event_type' => 'reward_debit',
            'points_delta' => -10, 'ranking_eligible' => false]);
    }

    public function test_a_member_cannot_view_another_members_claimed_voucher(): void
    {
        $program = $this->program();
        $owner = $this->fundedProgramMember($program, 10);
        $reward = $this->voucherReward($owner);
        $claim = $this->actingAs($owner->user)->postJson($this->claimUrl($owner),
            ['reward_id' => $reward->public_id, 'idempotency_key' => 'owner-claim'])->assertCreated()->json('data.id');

        $intruder = $this->fundedProgramMember($program, 10);
        $this->actingAs($intruder->user)->getJson($this->claimUrl($intruder).'/'.$claim)->assertNotFound();
        $this->getJson($this->claimUrl($intruder))->assertOk()->assertJsonCount(0, 'data');
    }
}
