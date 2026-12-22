<?php

namespace Tests\Feature;

use App\Support\PublicId;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

class HaiPhaseTwoMigrationTest extends TestCase
{
    public function test_additive_backfill_keeps_existing_rows_relations_and_balances(): void
    {
        $migrations = glob('database/migrations/*.php');
        $phaseOne = array_values(array_filter($migrations, fn ($path) => str_contains($path, '0001_01_01') || str_contains($path, '2026_11_27')));
        $phaseTwo = array_values(array_diff($migrations, $phaseOne));
        $requiredGender = array_values(array_filter($phaseTwo, fn ($path) => str_contains($path, '000005_require_user_gender')));
        $phaseTwo = array_values(array_diff($phaseTwo, $requiredGender));
        $this->artisan('migrate', ['--path' => $phaseOne])->assertSuccessful();
        $user = DB::table('users')->insertGetId(['name' => 'Legacy', 'email' => 'legacy@example.test', 'password' => 'fixture']);
        $program = DB::table('programs')->insertGetId(['name' => 'Legacy', 'timezone' => 'Asia/Jakarta']);
        $member = DB::table('program_members')->insertGetId(['user_id' => $user, 'program_id' => $program,
            'start_date' => '2026-11-01', 'end_date' => '2027-01-29']);
        $reward = DB::table('rewards')->insertGetId(['name' => 'Legacy', 'reward_type' => 'voucher', 'point_cost' => 10, 'stock' => 1]);
        $claim = DB::table('reward_claims')->insertGetId(['program_member_id' => $member, 'reward_id' => $reward,
            'points_spent' => 10, 'status' => 'issued', 'idempotency_key' => 'legacy', 'claimed_at' => now()]);
        DB::table('point_transactions')->insert(['program_member_id' => $member, 'reward_claim_id' => $claim,
            'points_delta' => -10, 'event_type' => 'reward_debit', 'idempotency_key' => 'legacy-debit', 'created_at' => now()]);
        DB::table('point_transactions')->insert(['program_member_id' => $member, 'points_delta' => 10,
            'event_type' => 'daily_checkin', 'ranking_eligible' => true, 'idempotency_key' => 'legacy-checkin',
            'created_at' => '2026-11-27 18:30:00']);
        DB::table('issued_vouchers')->insert(['reward_claim_id' => $claim, 'code' => 'LEGACY', 'status' => 'available',
            'issued_at' => now(), 'expires_at' => now()->addDay()]);
        DB::table('referral_invites')->insert(['referrer_program_member_id' => $member, 'candidate_contact_hash' => 'legacy-hash',
            'status' => 'submitted', 'created_at' => now(), 'updated_at' => now()]);
        DB::table('notifications')->insert(['program_member_id' => $member, 'event_type' => 'legacy', 'channel' => 'in_app',
            'payload_json' => '{"private_file_key":"legacy"}', 'status' => 'delivered', 'scheduled_at' => now()]);
        $this->artisan('migrate', ['--path' => $phaseTwo])->assertSuccessful();
        DB::table('users')->where('id', $user)->update(['gender' => 'male']);
        $this->artisan('migrate', ['--path' => $requiredGender])->assertSuccessful();
        $this->assertDatabaseHas('reward_claims', ['id' => $claim, 'program_member_id' => $member, 'reward_id' => $reward, 'points_spent' => 10]);
        $this->assertSame(0, (int) DB::table('point_transactions')->sum('points_delta'));
        $this->assertSame('2026-11-28', DB::table('point_transactions')->where('idempotency_key', 'legacy-checkin')->value('ranking_date'));
        $this->assertNull(DB::table('point_transactions')->where('idempotency_key', 'legacy-debit')->value('ranking_date'));
        $this->assertTrue(Schema::hasColumn('users', 'gender'));
        $this->assertFalse(collect(Schema::getColumns('users'))->firstWhere('name', 'gender')['nullable']);
        $this->assertSame('male', DB::table('users')->where('id', $user)->value('gender'));
        $this->assertTrue(Schema::hasIndex('weight_entries', ['program_member_id', 'measured_on'], 'unique'));
        $this->assertFalse(Schema::hasIndex('weight_entries', 'weight_entries_program_member_id_measured_on_index'));
        $this->assertDatabaseCount('referral_candidates', 1);
        foreach (['rewards', 'reward_claims', 'issued_vouchers', 'referral_invites', 'notifications'] as $table) {
            $this->assertDatabaseCount($table, 1);
            $publicId = DB::table($table)->value('public_id');
            $this->assertMatchesRegularExpression('/\A'.PublicId::PATTERN.'\z/', $publicId);
            $column = collect(Schema::getColumns($table))->firstWhere('name', 'public_id');
            $this->assertFalse($column['nullable']);
            $this->assertNotNull($column['default']);
            $this->assertTrue(Schema::hasIndex($table, ['public_id'], 'unique'));
            $this->assertThrows(fn () => DB::table($table)->where('public_id', $publicId)->update(['public_id' => null]), QueryException::class);
            $copy = (array) DB::table($table)->first();
            unset($copy['id'], $copy['public_id']);
            if (array_key_exists('idempotency_key', $copy)) {
                $copy['idempotency_key'] = 'new-'.$table;
            }
            if ($table === 'issued_vouchers') {
                $copy['code'] = 'NEW-LEGACY';
            }
            if ($table === 'referral_invites') {
                $copy['candidate_contact_hash'] = 'new-legacy-hash';
            }
            $newId = DB::table($table)->insertGetId($copy);
            $generated = DB::table($table)->where('id', $newId)->value('public_id');
            $this->assertMatchesRegularExpression('/\A'.PublicId::PATTERN.'\z/', $generated);
            $this->assertNotSame($publicId, $generated);
            $this->assertThrows(fn () => DB::table($table)->where('id', $newId)->update(['public_id' => $publicId]), QueryException::class);
        }
        $this->assertDatabaseHas('rewards', ['id' => $reward, 'is_active' => false, 'program_id' => null]);
        $this->assertDatabaseHas('reward_claims', ['id' => $claim, 'policy_json' => null]);
    }
}
