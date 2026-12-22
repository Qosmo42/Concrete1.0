<?php

namespace Tests\Feature\Api;

use App\Models\User;
use App\Support\PublicId;
use Illuminate\Support\Facades\DB;

class HaiRewardCatalogTest extends HaiApiTestCase
{
    public function test_flags_default_closed_and_roles_are_enforced(): void
    {
        $this->getJson('/api/admin/rewards')->assertUnauthorized();
        $admin = $this->admin();
        $this->actingAs($admin)->getJson('/api/admin/rewards')->assertServiceUnavailable();
        config(['hai_phase2.rewards_enabled' => true]);
        $this->getJson('/api/admin/rewards')->assertServiceUnavailable();
        config(['hai_phase2.pic_approved' => true]);
        $this->getJson('/api/admin/rewards')->assertOk();
        $member = $this->member();
        $this->actingAs($member->user)->postJson('/api/admin/rewards', [])->assertForbidden();
        $this->actingAs(User::factory()->create(['role' => User::OPERATIONAL_ADMIN, 'status' => 'inactive']))
            ->getJson('/api/admin/rewards')->assertForbidden();
    }

    public function test_catalog_crud_is_audited_scoped_and_ignores_private_fields(): void
    {
        $this->enable();
        $program = $this->program();
        $admin = $this->admin();
        $payload = $this->payload($program->public_id);
        $reward = $this->actingAs($admin)->postJson('/api/admin/rewards', $payload + [
            'stock_reserved' => 99, 'public_id' => 'invalid', 'archived_at' => now(),
        ])->assertCreated()->assertJsonPath('data.stock_reserved', 0)->json('data.id');
        $this->assertMatchesRegularExpression('/\A'.PublicId::PATTERN.'\z/', $reward);
        $this->assertDatabaseCount('audit_logs', 1);
        $this->getJson('/api/admin/rewards/'.$reward)->assertOk()->assertJsonMissingPath('data.public_id');
        $this->getJson('/api/admin/rewards/'.$reward)->assertJsonPath('data.is_active', true)
            ->assertJsonPath('data.starts_at', '2026-11-01T00:00:00+00:00');
        $this->putJson('/api/admin/rewards/'.$reward, array_replace($payload, ['name' => 'Revised']))
            ->assertOk()->assertJsonPath('data.name', 'Revised');
        $before = json_decode(DB::table('audit_logs')->where('action', 'reward.updated')->value('before_json'), true);
        $this->assertSame('Synthetic test reward. Manual verification required.', $before['terms']);
        $this->assertSame(1, $before['per_member_quota']);
        $member = $this->member($program);
        $this->consent($member, 'program_terms');
        $this->actingAs($member->user)->getJson('/api/member/programs/'.$member->public_id.'/rewards')
            ->assertOk()->assertJsonPath('data.0.id', $reward)->assertHeader('Cache-Control', 'no-store, private');
        $other = $this->member();
        $this->consent($other, 'program_terms');
        $this->actingAs($other->user)->getJson('/api/member/programs/'.$other->public_id.'/rewards')
            ->assertOk()->assertJsonCount(0, 'data');
        $this->getJson('/api/member/programs/'.$member->public_id.'/rewards')->assertNotFound();
        $this->actingAs($admin)->deleteJson('/api/admin/rewards/'.$reward, ['reason' => 'Retire fixture'])->assertNoContent();
        $this->getJson('/api/admin/rewards/'.$reward)->assertNotFound();
        $this->assertDatabaseHas('rewards', ['public_id' => $reward, 'is_active' => false]);
        $this->assertDatabaseCount('rewards', 1);
        $this->assertDatabaseCount('audit_logs', 3);
    }

    public function test_validation_public_ids_reservation_and_audit_rollback(): void
    {
        $this->enable();
        $program = $this->program();
        $this->actingAs($this->admin())->postJson('/api/admin/rewards', [])->assertUnprocessable();
        $payload = $this->payload($program->public_id);
        $this->postJson('/api/admin/rewards', array_replace($payload, ['program_id' => $program->id, 'point_cost' => 0]))
            ->assertUnprocessable()->assertJsonValidationErrors(['program_id', 'point_cost']);
        $this->postJson('/api/admin/rewards', array_replace($payload, ['minimum_program_day' => 91, 'expires_at' => '2040-01-01T00:00:00Z']))
            ->assertUnprocessable();
        $id = $this->postJson('/api/admin/rewards', $payload)->assertCreated()->json('data.id');
        DB::table('rewards')->where('public_id', $id)->update(['stock_reserved' => 1]);
        $this->putJson('/api/admin/rewards/'.$id, array_replace($payload, ['stock' => 0]))->assertConflict();
        $this->getJson('/api/admin/rewards/1')->assertNotFound();
        $this->rejectDatabaseInsert('deny_reward_audit', 'audit_logs');
        $this->postJson('/api/admin/rewards', $payload)->assertInternalServerError()->assertExactJson(['message' => 'Internal Server Error.']);
        $this->assertDatabaseCount('rewards', 1);
    }

    private function enable(): void
    {
        config(['hai_phase2.pic_approved' => true, 'hai_phase2.rewards_enabled' => true]);
    }

    private function payload(string $program): array
    {
        return ['program_id' => $program, 'name' => 'Dummy voucher', 'reward_type' => 'voucher',
            'point_cost' => 10, 'stock' => 2, 'starts_at' => '2026-11-01T00:00:00Z',
            'expires_at' => '2027-01-01T00:00:00Z', 'is_active' => true, 'per_member_quota' => 1,
            'minimum_program_day' => 1, 'fulfillment' => 'manual', 'voucher_valid_days' => 7,
            'terms' => 'Synthetic test reward. Manual verification required.', 'reason' => 'Fixture'];
    }
}
