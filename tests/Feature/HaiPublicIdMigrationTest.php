<?php

namespace Tests\Feature;

use App\Support\PublicId;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

class HaiPublicIdMigrationTest extends TestCase
{
    public function test_backfill_preserves_foreign_keys_and_generates_unique_v4_ids_for_future_rows(): void
    {
        $migration = 'database/migrations/2026_11_27_000007_add_public_ids_to_api_resources.php';
        $previous = array_values(array_filter(glob('database/migrations/*.php'), fn (string $path) => $path < $migration));
        $this->artisan('migrate', ['--path' => $previous])->assertSuccessful();

        $accountId = DB::table('users')->insertGetId(['name' => 'Existing member', 'email' => 'existing@example.test', 'password' => 'fixture']);
        $programId = DB::table('programs')->insertGetId(['name' => 'Existing program', 'timezone' => 'Asia/Jakarta']);
        $membershipId = DB::table('program_members')->insertGetId([
            'user_id' => $accountId, 'program_id' => $programId, 'start_date' => '2026-11-01', 'end_date' => '2027-01-29',
        ]);

        $this->artisan('migrate', ['--path' => [$migration]])->assertSuccessful();
        $this->assertDatabaseHas('program_members', ['id' => $membershipId, 'user_id' => $accountId, 'program_id' => $programId]);
        $foreignTables = array_column(Schema::getForeignKeys('program_members'), 'foreign_table');
        $this->assertContains('users', $foreignTables);
        $this->assertContains('programs', $foreignTables);
        $this->assertTrue(Schema::hasIndex('program_members', ['user_id', 'program_id'], 'unique'));

        foreach (['users', 'programs', 'program_members', 'agreements', 'daily_checkins', 'weight_entries',
            'activity_logs', 'progress_photos', 'missions', 'mission_assignments', 'mission_submissions',
            'submission_assets', 'point_transactions'] as $table) {
            $this->assertTrue(Schema::hasIndex($table, ['public_id'], 'unique'), $table);
            $column = collect(Schema::getColumns($table))->firstWhere('name', 'public_id');
            $this->assertFalse($column['nullable'], $table);
            $this->assertNotNull($column['default'], $table);
        }

        $legacyId = DB::table('users')->where('id', $accountId)->value('public_id');
        $newId = DB::table('users')->insertGetId(['name' => 'New member', 'email' => 'new@example.test', 'password' => 'fixture']);
        $generated = DB::table('users')->where('id', $newId)->value('public_id');
        $this->assertMatchesRegularExpression('/\A'.PublicId::PATTERN.'\z/', $legacyId);
        $this->assertMatchesRegularExpression('/\A'.PublicId::PATTERN.'\z/', $generated);
        $this->assertNotSame($legacyId, $generated);
        $this->assertThrows(fn () => DB::table('users')->insert([
            'name' => 'Duplicate ID', 'email' => 'duplicate@example.test', 'password' => 'fixture', 'public_id' => $legacyId,
        ]), QueryException::class);
    }
}
