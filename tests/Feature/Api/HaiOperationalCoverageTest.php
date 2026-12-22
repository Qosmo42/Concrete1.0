<?php

namespace Tests\Feature\Api;

use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class HaiOperationalCoverageTest extends HaiApiTestCase
{
    public function test_member_identity_is_read_only_for_admin_including_direct_api_requests(): void
    {
        $member = $this->member();
        $member->user->forceFill(['phone' => '+6281234567890', 'phone_e164' => '+6281234567890', 'gender' => 'female'])->save();
        $identity = $member->user->only(['name', 'phone', 'phone_e164', 'gender', 'auth_version']);
        $route = '/api/admin/member-accounts/'.$member->user->public_id;
        $this->patchJson($route, ['gender' => 'male'])->assertUnauthorized();
        $this->actingAs($this->admin())->getJson('/api/admin/program-members')->assertOk()
            ->assertJsonPath('data.0.user.gender', 'female');
        foreach (['name' => 'Changed', 'phone' => '081234567891', 'gender' => 'male'] as $field => $value) {
            $this->patchJson($route, [$field => $value])->assertForbidden();
        }
        $this->assertSame($identity, $member->user->fresh()->only(array_keys($identity)));
        $this->assertDatabaseMissing('audit_logs', ['action' => 'member_account.updated']);
    }

    public function test_retired_account_intake_cannot_create_accounts_as_guest_member_or_ops(): void
    {
        $route = '/api/admin/member-accounts';
        $data = ['name' => 'New KOL', 'email' => 'Mixed.Case@example.test', 'phone' => '081234567890'];
        $this->postJson($route, $data)->assertNotFound();
        $this->actingAs($this->member()->user)->postJson($route, $data)->assertNotFound();
        $this->actingAs($this->admin())->postJson($route, $data)->assertNotFound();
        $this->assertDatabaseMissing('users', ['email' => 'mixed.case@example.test']);
        $this->assertDatabaseEmpty('audit_logs');
    }

    public function test_admin_programs_and_enrollments_show_empty_and_paginate_in_database_order(): void
    {
        $programs = '/api/admin/programs';
        $enrollments = '/api/admin/program-members';
        $this->getJson($programs)->assertUnauthorized();
        $member = User::factory()->create(['status' => 'active']);
        $this->actingAs($member)->getJson($programs)->assertForbidden();
        $this->actingAs($this->admin());
        $this->getJson($programs)->assertOk()->assertJsonPath('data', []);
        $this->getJson($enrollments)->assertOk()->assertJsonPath('data', []);

        $first = $this->program(['name' => 'First']);
        $firstEnrollment = $this->member($first, user: $member);
        for ($i = 0; $i < 24; $i++) {
            $this->member($this->program(), user: $member);
        }
        $last = $this->program(['name' => 'Last']);
        $lastEnrollment = $this->member($last, user: $member);
        $this->getJson($programs)->assertOk()->assertJsonCount(25, 'data')
            ->assertJsonPath('data.0.id', $first->public_id)->assertJsonPath('data.0.name', 'First');
        $this->getJson("$programs?page=2")->assertOk()->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', $last->public_id)->assertJsonPath('next_page_url', null);
        $this->getJson($enrollments)->assertOk()->assertJsonCount(15, 'data')
            ->assertJsonPath('data.0.id', $firstEnrollment->public_id);
        $this->getJson("$enrollments?page=2")->assertOk()->assertJsonCount(11, 'data')
            ->assertJsonPath('data.10.id', $lastEnrollment->public_id)->assertJsonPath('next_page_url', null);
    }

    public function test_retired_account_intake_preserves_legacy_identity(): void
    {
        $route = '/api/admin/member-accounts';
        $legacy = User::factory()->create(['email' => 'Legacy.Case@example.test']);
        $this->actingAs($this->admin())->postJson($route, ['name' => 'First', 'email' => ' Different.Case@Example.TEST ', 'phone' => '081234567890'])
            ->assertNotFound();
        $this->postJson($route, ['name' => 'Second', 'email' => 'DIFFERENT.case@example.test', 'phone' => '081234567891'])->assertNotFound();
        $this->postJson($route, ['name' => 'Legacy duplicate', 'email' => 'legacy.case@example.test', 'phone' => '081234567891'])->assertNotFound();
        $this->postJson($route, ['name' => 'International address', 'email' => 'josé@example.test'])
            ->assertNotFound();

        $this->assertDatabaseMissing('users', ['name' => 'First']);
        $this->assertSame('Legacy.Case@example.test', $legacy->fresh()->email);
        $this->assertDatabaseCount('users', 2);
        $this->assertDatabaseEmpty('audit_logs');
    }

    public function test_enrollment_creation_is_rolled_back_when_its_audit_fails(): void
    {
        $member = User::factory()->create(['status' => 'active']);
        $program = $this->program();
        $this->denyAudit('program_member.created');
        $this->actingAs($this->admin())->postJson('/api/admin/program-members', [
            'user_id' => $member->fresh()->public_id, 'program_id' => $program->public_id,
            'start_date' => '2026-11-01', 'end_date' => '2027-01-29',
        ])->assertInternalServerError();
        $this->assertDatabaseCount('program_members', 0);
        $this->assertDatabaseCount('audit_logs', 0);
    }

    public function test_enrollment_activation_checks_role_reason_account_status_and_rolls_back_on_audit_failure(): void
    {
        $inactive = $this->member(attributes: ['status' => 'approved'], user: User::factory()->create(['status' => 'inactive']));
        $approved = $this->member(attributes: ['status' => 'approved']);
        $route = "/api/admin/program-members/{$approved->public_id}/activation";
        $reason = ['reason' => 'Ready to participate'];
        $this->patchJson($route, $reason)->assertUnauthorized();
        $this->actingAs($approved->user)->patchJson($route, $reason)->assertForbidden();
        $this->actingAs($this->admin())->patchJson($route, ['reason' => str_repeat('x', 1001)])
            ->assertUnprocessable()->assertJsonValidationErrors('reason');
        $this->patchJson("/api/admin/program-members/{$inactive->public_id}/activation", $reason)->assertConflict();

        $this->denyAudit('program_member.activated');
        $this->patchJson($route, $reason)->assertInternalServerError();
        foreach ([$approved, $inactive] as $member) {
            $this->assertDatabaseHas('program_members', ['id' => $member->id, 'status' => 'approved', 'joined_at' => null]);
        }
        $this->assertDatabaseCount('audit_logs', 0);
    }

    public function test_member_and_admin_wallets_scope_ledgers_and_expose_only_public_fields(): void
    {
        $owner = $this->member();
        $peer = $this->member($owner->program);
        $admin = $this->admin();
        $staff = $this->member($owner->program, user: $admin);
        $this->consent($owner, 'program_terms');
        $adminRoute = "/api/admin/program-members/{$owner->public_id}/wallet";
        $memberRoute = "/api/member/programs/{$owner->public_id}/wallet";
        $this->getJson($adminRoute)->assertUnauthorized();
        $this->actingAs($owner->user)->getJson($adminRoute)->assertForbidden();
        $this->getJson("/api/member/programs/{$peer->public_id}/wallet")->assertNotFound();
        $this->getJson($memberRoute)->assertOk()->assertJsonPath('balance', 0)->assertJsonPath('transactions.data', []);
        $older = $this->credit($owner->id, 4);
        $latest = $this->credit($owner->id, 8);
        $foreign = $this->credit($peer->id, 20);

        $memberWallet = $this->getJson($memberRoute)->assertOk()->assertJsonPath('balance', 12)->assertJsonCount(2, 'transactions.data');
        $adminWallet = $this->actingAs($admin)->getJson($adminRoute)->assertOk()
            ->assertJsonPath('balance', 12)->assertJsonMissing(['id' => $foreign->public_id]);
        $this->assertSame($memberWallet->json('transactions.data'), $adminWallet->json('transactions.data'));
        $adminWallet->assertJsonPath('transactions.data.0.id', $latest->public_id)
            ->assertJsonPath('transactions.data.0.points_delta', 8)->assertJsonPath('transactions.data.1.id', $older->public_id);
        $this->assertEqualsCanonicalizing(['id', 'event_type', 'points_delta', 'ranking_eligible', 'created_at'],
            array_keys($adminWallet->json('transactions.data.0')));
        $this->getJson("/api/admin/program-members/{$staff->public_id}/wallet")->assertNotFound();
    }

    public function test_admin_checkin_history_denies_guests_members_and_staff_targets_and_minimizes_fields(): void
    {
        $member = $this->member();
        $admin = $this->admin();
        $staff = $this->member($member->program, user: $admin);
        $route = "/api/admin/program-members/{$member->public_id}/checkins";
        $row = $this->insert('daily_checkins', ['program_member_id' => $member->id,
            'checkin_date' => '2026-11-28', 'checked_in_at' => now(), 'source' => 'member']);

        $this->getJson($route)->assertUnauthorized();
        $this->actingAs($member->user)->getJson($route)->assertForbidden();
        $this->actingAs($admin)->getJson($route)->assertOk()->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0', ['id' => $row->public_id, 'checkin_date' => $row->checkin_date,
                'checked_in_at' => $row->checked_in_at, 'source' => 'member']);
        $this->getJson("/api/admin/program-members/{$staff->public_id}/checkins")->assertNotFound();
    }

    public function test_adjustment_rejects_invalid_input_accepts_debit_and_rolls_back_on_audit_failure(): void
    {
        config(['hai.point_adjustments_enabled' => true]);
        $member = $this->member();
        $this->credit($member->id, 10);
        $route = "/api/admin/program-members/{$member->public_id}/point-adjustments";
        $valid = ['points_delta' => -4, 'reason' => 'Duplicate credit', 'idempotency_key' => 'debit-test'];

        $this->postJson($route, $valid)->assertUnauthorized();
        $this->actingAs($this->admin())->postJson($route, ['points_delta' => 0, 'reason' => '', 'idempotency_key' => 'bad key'])
            ->assertUnprocessable()->assertJsonValidationErrors(['points_delta', 'reason', 'idempotency_key']);
        $id = $this->postJson($route, $valid)->assertCreated()->assertJsonPath('data.points_delta', -4)->json('data.id');
        $this->assertDatabaseHas('point_transactions', ['public_id' => $id, 'points_delta' => -4,
            'program_member_id' => $member->id, 'ranking_eligible' => false]);
        $this->denyAudit('point_transaction.adjusted');
        $this->postJson($route, array_replace($valid, ['idempotency_key' => 'rollback-test']))->assertInternalServerError();
        $this->assertDatabaseCount('point_transactions', 2);
        $this->assertDatabaseCount('audit_logs', 1);
        $this->getJson("/api/admin/program-members/{$member->public_id}/wallet")->assertOk()->assertJsonPath('balance', 6);
    }

    public function test_participation_json_and_csv_filter_program_paginate_and_export_across_chunks(): void
    {
        $owner = $this->member();
        $foreign = $this->member();
        $program = $owner->program;
        $route = "/api/admin/programs/{$program->public_id}/participation";
        $export = "$route/export";
        $this->getJson($route)->assertUnauthorized();
        $this->getJson($export)->assertUnauthorized();
        $this->actingAs($owner->user)->getJson($export)->assertForbidden();

        $rows = [];
        $users = User::factory()->count(500)->make()->map(fn (User $user) => $user->getAttributes())->all();
        foreach (array_chunk($users, 100) as $batch) {
            DB::table('users')->insert($batch);
        }
        foreach (DB::table('users')->where('id', '>', $foreign->user_id)->orderBy('id')->pluck('id') as $id) {
            $rows[] = ['user_id' => $id, 'program_id' => $program->id, 'status' => 'invited',
                'start_date' => '2026-11-01', 'end_date' => '2027-01-29'];
        }
        foreach (array_chunk($rows, 100) as $batch) {
            DB::table('program_members')->insert($batch);
        }
        $last = DB::table('program_members')->where('program_id', $program->id)->orderByDesc('id')->first();
        $this->credit($owner->id, 19);
        $this->insert('daily_checkins', ['program_member_id' => $owner->id, 'checkin_date' => '2026-11-28',
            'checked_in_at' => now(), 'source' => 'member']);
        foreach (['submitted', 'approved'] as $status) {
            $mission = $this->insert('missions', ['program_id' => $program->id,
                'title' => $status, 'type' => 'story', 'brief' => 'Fixture', 'deadline_at' => now(),
                'point_value' => 0, 'status' => 'published', 'evidence_requirements_json' => '{}']);
            $this->insert('mission_assignments', ['mission_id' => $mission->id, 'program_member_id' => $owner->id,
                'status' => $status, 'assigned_at' => now(), 'due_at' => now()]);
        }

        $this->actingAs($this->admin())->getJson($route)->assertOk()->assertJsonCount(25, 'data')
            ->assertJsonPath('data.0.id', $owner->public_id)->assertJsonPath('data.0.checkins', 1)
            ->assertJsonPath('data.0.submitted_missions', 1)->assertJsonPath('data.0.approved_missions', 1)
            ->assertJsonPath('data.0.point_balance', 19)->assertJsonPath('data.1.point_balance', 0)
            ->assertJsonMissing(['id' => $foreign->public_id]);
        $this->getJson("$route?status=active")->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $owner->public_id);
        $this->getJson("$route?status=inactive")->assertOk()->assertJsonMissing(['id' => $owner->public_id]);
        $this->getJson("$route?page=21")->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $last->public_id);
        $this->getJson('/api/admin/programs/'.Str::uuid().'/participation/export')->assertNotFound();
        $body = $this->getJson($export)->assertOk()->assertDownload('participation.csv')->streamedContent();
        $csv = array_map(static fn ($line) => str_getcsv($line, escape: ''), preg_split('/\r?\n/', trim($body)));
        $this->assertCount(502, $csv);
        $this->assertCount(501, array_unique(array_column(array_slice($csv, 1), 0)));
        $this->assertSame([$owner->public_id, '1', $owner->user->name, '1', 'Active', 'active', '2026-11-01', '2027-01-29', '1', '1', '1', '19'],
            [$csv[1][0], $csv[1][1], $csv[1][2], $csv[1][4], $csv[1][7], $csv[1][8], $csv[1][9], $csv[1][10], $csv[1][11], $csv[1][12], $csv[1][13], $csv[1][15]]);
        $this->assertSame($last->public_id, $csv[501][0]);
        $this->assertNotContains($foreign->public_id, array_column($csv, 0));
    }

    public function test_lifecycle_admin_and_member_ranking_apply_shared_ties_and_scope(): void
    {
        config(['hai.leaderboard' => ['limit' => 10, 'week_start' => 'sunday', 'tie_rule' => 'shared_rank']]);
        $owner = $this->member();
        $peer = $this->member($owner->program);
        $foreign = $this->member();
        $this->consent($owner, 'program_terms', 'leaderboard_display');
        $this->consent($peer, 'leaderboard_display');
        $this->consent($foreign, 'leaderboard_display');
        $owner->user->forceFill(['display_name' => 'One'])->save();
        $peer->user->forceFill(['display_name' => 'Two'])->save();
        $foreign->user->forceFill(['display_name' => 'Outside'])->save();
        $this->credit($owner->id, 10, '2026-11-22');
        $this->credit($owner->id, 5, '2026-11-21');
        $this->credit($peer->id, 10, '2026-11-23');
        $this->credit($foreign->id, 100);
        $member = "/api/member/programs/{$owner->public_id}/leaderboard";
        $admin = "/api/admin/programs/{$owner->program->public_id}/leaderboard";

        $this->getJson("$admin?period=weekly")->assertUnauthorized();
        $this->actingAs($owner->user)->getJson("$admin?period=weekly")->assertForbidden();
        $this->getJson($member)->assertOk()->assertJsonPath('period', 'lifecycle');
        $foreignMember = "/api/member/programs/{$foreign->public_id}/leaderboard";
        $this->getJson("$foreignMember?period=monthly")->assertNotFound();
        $lifecycle = $this->getJson("$member?period=monthly")->assertOk()
            ->assertJsonPath('period', 'lifecycle')->assertJsonPath('starts_on', '2026-11-01')->assertJsonPath('ends_on', '2027-01-29')
            ->assertJsonPath('data.0.display_name', $owner->user->name)->assertJsonPath('data.0.points', 15)
            ->assertJsonPath('data.0.rank', 1)->assertJsonPath('data.1.points', 10)->assertJsonPath('data.1.rank', 2)->json();
        $this->getJson("$member?period=weekly")->assertOk()->assertExactJson($lifecycle);
        $this->actingAs($this->admin())->getJson("$member?period=monthly")->assertForbidden();
        $adminData = $this->getJson($admin)->assertOk()->assertJsonPath('period', 'lifecycle')->json('data');
        $this->assertSame(array_column($lifecycle['data'], 'points'), array_column($adminData, 'points'));
        $this->assertSame(array_column($lifecycle['data'], 'display_name'), array_column($adminData, 'display_name'));
        $this->credit($peer->id, 5, '2026-11-21');
        $this->getJson($admin)->assertOk()->assertJsonPath('data.0.points', 15)->assertJsonPath('data.1.points', 15)
            ->assertJsonPath('data.0.rank', 1)->assertJsonPath('data.1.rank', 1);
    }

    public function test_participation_shows_deactivated_kol_account_as_inactive_even_with_active_membership(): void
    {
        $member = $this->member();
        $member->user->forceFill(['status' => 'inactive', 'deactivated_at' => now()])->save();
        $route = "/api/admin/programs/{$member->program->public_id}/participation";

        $this->actingAs($this->admin())->getJson("$route?status=active")->assertOk()->assertJsonMissing(['id' => $member->public_id]);
        $this->getJson("$route?status=inactive")->assertOk()->assertJsonPath('data.0.id', $member->public_id)
            ->assertJsonPath('data.0.status', 'inactive');
        $this->getJson("$route?member={$member->public_id}")->assertOk()->assertJsonPath('data.0.status', 'inactive');

        $body = $this->getJson("$route/export")->assertOk()->assertDownload('participation.csv')->streamedContent();
        $csv = array_map(static fn ($line) => str_getcsv($line, escape: ''), preg_split('/\r?\n/', trim($body)));
        $this->assertSame('Inactive', $csv[1][7]);
        $this->assertSame('active', $csv[1][8]);
    }

    private function credit(int $membershipId, int $points, string $date = '2026-11-28'): object
    {
        return $this->insert('point_transactions', ['program_member_id' => $membershipId, 'event_type' => 'daily_checkin',
            'points_delta' => $points, 'ranking_eligible' => true, 'ranking_date' => $date,
            'idempotency_key' => (string) Str::uuid(), 'created_at' => now()]);
    }

    private function denyAudit(string $action): void
    {
        $this->rejectDatabaseInsert('fail_operational_audit', 'audit_logs', "{$action}");
    }
}
