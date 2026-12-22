<?php

namespace Database\Seeders;

use App\Models\User;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use RuntimeException;

class PhaseTwoDemoSeeder extends Seeder
{
    public function run(): void
    {
        if (! app()->environment('testing') || app()->configurationIsCached()) {
            throw new RuntimeException('Phase 2 demo data requires isolated in-memory testing.');
        }
        foreach (config('database.connections') as $name => $connection) {
            if ($connection['driver'] !== 'sqlite' || $connection['database'] !== ':memory:' || ! empty($connection['url'])) {
                throw new RuntimeException('Phase 2 demo data requires every SQL connection to use SQLite memory.');
            }
            foreach (DB::connection($name)->select('PRAGMA database_list') as $database) {
                if ($database->file !== '') {
                    throw new RuntimeException('Phase 2 demo data cannot use a persisted database.');
                }
            }
        }
        DB::transaction(function (): void {
            $program = DB::table('programs')->insertGetId(['name' => 'DUMMY Phase 2 review', 'timezone' => 'Asia/Jakarta']);
            $user = User::factory()->create(['name' => 'DUMMY KOL', 'email' => Str::uuid().'@example.test', 'status' => 'active']);
            $member = DB::table('program_members')->insertGetId(['program_id' => $program, 'user_id' => $user->id,
                'status' => 'active', 'start_date' => today()->toDateString(), 'end_date' => today()->addDays(89)->toDateString(),
                'joined_at' => now()]);
            DB::table('point_transactions')->insert(['program_member_id' => $member, 'event_type' => 'dummy_credit',
                'points_delta' => 100, 'ranking_eligible' => false, 'idempotency_key' => 'dummy-credit:'.$member, 'created_at' => now()]);
            foreach (['voucher', 'discount', 'gift'] as $type) {
                DB::table('rewards')->insert(['program_id' => $program, 'name' => 'DUMMY '.$type, 'reward_type' => $type,
                    'point_cost' => 10, 'stock' => 2, 'is_active' => false, 'starts_at' => now(), 'expires_at' => now()->addDays(7),
                    'terms' => 'Synthetic fixture for PIC review. No real value.']);
            }
        });
    }
}
