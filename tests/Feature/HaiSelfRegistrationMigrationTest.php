<?php

namespace Tests\Feature;

use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class HaiSelfRegistrationMigrationTest extends TestCase
{
    public function test_additive_migration_preserves_existing_identifiers_and_ledger_and_leaves_measurements_null(): void
    {
        $migration = 'database/migrations/2026_12_02_000016_add_kol_self_registration.php';
        $previous = array_values(array_filter(glob('database/migrations/*.php'), fn ($path) => $path < $migration));
        $this->artisan('migrate', ['--path' => $previous])->assertSuccessful();
        $user = DB::table('users')->insertGetId(['name' => 'Legacy KOL', 'email' => 'legacy-migration@example.test', 'password' => 'synthetic-hash']);
        $program = DB::table('programs')->insertGetId(['name' => 'Legacy program', 'timezone' => 'UTC']);
        $member = DB::table('program_members')->insertGetId(['user_id' => $user, 'program_id' => $program,
            'status' => 'active', 'start_date' => '2026-11-01', 'end_date' => '2027-01-29', 'joined_at' => now()]);
        $points = DB::table('point_transactions')->insertGetId(['program_member_id' => $member, 'event_type' => 'onboarding',
            'points_delta' => 50, 'ranking_eligible' => false, 'idempotency_key' => 'legacy-preserved', 'created_at' => now()]);
        $beforeUser = DB::table('users')->find($user);
        $beforeMember = (array) DB::table('program_members')->find($member);
        $beforePoints = DB::table('point_transactions')->find($points);
        $this->artisan('migrate', ['--path' => [$migration]])->assertSuccessful();
        $this->assertEquals($beforeUser, DB::table('users')->find($user));
        $this->assertEquals($beforePoints, DB::table('point_transactions')->find($points));
        $afterMember = (array) DB::table('program_members')->find($member);
        foreach (['self_registered_at', 'initial_weight_kg', 'initial_height_cm'] as $field) {
            $this->assertNull($afterMember[$field]);
            unset($afterMember[$field]);
        }
        $this->assertSame($beforeMember, $afterMember);
        $this->assertDatabaseEmpty('registration_links');
        $beforeMember = DB::table('program_members')->find($member);
        $this->artisan('migrate', ['--path' => ['database/migrations/2026_12_03_000017_add_open_kol_registrations.php']])->assertSuccessful();
        $this->assertEquals($beforeUser, DB::table('users')->find($user));
        $this->assertEquals($beforeMember, DB::table('program_members')->find($member));
        $this->assertEquals($beforePoints, DB::table('point_transactions')->find($points));
        $this->assertDatabaseEmpty('kol_registrations');
    }
}
