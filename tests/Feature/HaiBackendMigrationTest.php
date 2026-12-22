<?php

namespace Tests\Feature;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

class HaiBackendMigrationTest extends TestCase
{
    private function legacySchema(): void
    {
        foreach (glob(database_path('migrations/*.php')) as $file) {
            if (basename($file) < '2026_12_01_000013_complete_hai_backend.php') {
                (require $file)->up();
            }
        }
        Schema::table('users', fn ($table) => $table->string('role')->default('member')->change());
    }

    public function test_upgrade_revokes_unsupported_privileges_preserves_points_and_backfills_phone_without_verifying(): void
    {
        $this->legacySchema();
        $legacy = DB::table('users')->insertGetId(['name' => 'Legacy staff', 'email' => 'legacy@example.test', 'password' => 'synthetic',
            'role' => 'legacy_staff', 'status' => 'active', 'phone' => '081234567890']);
        $admin = DB::table('users')->insertGetId(['name' => 'Authorized Ops', 'email' => 'ops@example.test', 'password' => 'synthetic',
            'role' => 'operational_admin', 'status' => 'active']);
        $program = DB::table('programs')->insertGetId(['name' => 'Legacy program', 'timezone' => 'Asia/Jakarta']);
        $member = DB::table('program_members')->insertGetId(['program_id' => $program, 'user_id' => $legacy,
            'start_date' => '2026-11-01', 'end_date' => '2027-01-29', 'status' => 'active']);
        $rule = DB::table('point_rules')->insertGetId(['event_type' => 'daily_checkin', 'points' => 7,
            'ranking_eligible' => true, 'effective_from' => now()->subDay(), 'is_active' => true]);
        $credit = DB::table('point_transactions')->insertGetId(['program_member_id' => $member, 'point_rule_id' => $rule,
            'event_type' => 'daily_checkin', 'points_delta' => 7, 'ranking_eligible' => true,
            'idempotency_key' => 'legacy-preserved', 'created_at' => now()->subHour()]);
        (require database_path('migrations/2026_12_01_000013_complete_hai_backend.php'))->up();
        $this->assertSame('member', DB::table('users')->where('id', $legacy)->value('role'));
        $this->assertSame('inactive', DB::table('users')->where('id', $legacy)->value('status'));
        $this->assertSame('operational_admin', DB::table('users')->where('id', $admin)->value('role'));
        $this->assertSame('active', DB::table('users')->where('id', $admin)->value('status'));
        $this->assertSame('+6281234567890', DB::table('users')->where('id', $legacy)->value('phone_e164'));
        $this->assertNull(DB::table('users')->where('id', $legacy)->value('phone_verified_at'));
        $this->assertSame(7, DB::table('point_transactions')->where('id', $credit)->value('points_delta'));
        $snapshot = json_decode(DB::table('point_transactions')->where('id', $credit)->value('snapshot_json'), true);
        $this->assertSame(7, $snapshot['points']);
        $this->assertSame(10, DB::table('point_rules')->where('event_type', 'daily_checkin')->where('is_active', true)->value('points'));
        $this->assertSame(1, DB::table('audit_logs')->where('action', 'account.legacy_role_revoked')->count());
    }

    public function test_phone_collision_stops_before_schema_or_account_mutation(): void
    {
        $this->legacySchema();
        foreach (['081234567890', '+6281234567890'] as $index => $phone) {
            DB::table('users')->insert(['name' => 'Duplicate legacy', 'email' => 'duplicate'.$index.'@example.test',
                'password' => 'synthetic', 'role' => 'legacy_staff', 'status' => 'active', 'phone' => $phone]);
        }
        try {
            (require database_path('migrations/2026_12_01_000013_complete_hai_backend.php'))->up();
            $this->fail('Ambiguous phone identities must stop migration.');
        } catch (\RuntimeException $exception) {
            $this->assertStringContainsString('Canonical phone collision', $exception->getMessage());
        }
        $this->assertFalse(Schema::hasColumn('users', 'phone_e164'));
        $this->assertSame(2, DB::table('users')->where('role', 'legacy_staff')->where('status', 'active')->count());
        $this->assertSame(0, DB::table('audit_logs')->count());
    }
}
