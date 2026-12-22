<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

return new class extends Migration
{
    private const TABLES = [
        'users', 'programs', 'program_members', 'agreements', 'daily_checkins', 'weight_entries',
        'activity_logs', 'progress_photos', 'missions', 'mission_assignments', 'mission_submissions',
        'submission_assets', 'point_transactions',
    ];

    public function up(): void
    {
        $generator = match (DB::getDriverName()) {
            'mysql' => "LOWER(CONCAT(HEX(RANDOM_BYTES(4)), '-', HEX(RANDOM_BYTES(2)), '-4',
                SUBSTRING(HEX(RANDOM_BYTES(2)), 2), '-', ELT(1 + (ORD(RANDOM_BYTES(1)) & 3), '8', '9', 'a', 'b'),
                SUBSTRING(HEX(RANDOM_BYTES(2)), 2), '-', HEX(RANDOM_BYTES(6))))",
            'sqlite' => "LOWER(HEX(RANDOMBLOB(4)) || '-' || HEX(RANDOMBLOB(2)) || '-4' ||
                SUBSTR(HEX(RANDOMBLOB(2)), 2) || '-' || SUBSTR('89ab', (RANDOM() & 3) + 1, 1) ||
                SUBSTR(HEX(RANDOMBLOB(2)), 2) || '-' || HEX(RANDOMBLOB(6)))",
            default => throw new RuntimeException('Public identifier defaults are supported on MySQL and SQLite.'),
        };

        foreach (self::TABLES as $table) {
            if (! Schema::hasColumn($table, 'public_id')) {
                Schema::table($table, fn (Blueprint $blueprint) => $blueprint->uuid('public_id')->nullable());
            }

            if (! Schema::hasIndex($table, ['public_id'], 'unique')) {
                Schema::table($table, fn (Blueprint $blueprint) => $blueprint->unique('public_id'));
            }

            DB::table($table)->whereNull('public_id')->select('id')->chunkById(500, function ($rows) use ($table): void {
                foreach ($rows as $row) {
                    DB::table($table)->where('id', $row->id)->whereNull('public_id')->update([
                        'public_id' => (string) Str::uuid(),
                    ]);
                }
            });

            Schema::table($table, fn (Blueprint $blueprint) => $blueprint->uuid('public_id')->default(DB::raw("({$generator})"))->change());
        }
    }

    public function down(): void
    {
        throw new RuntimeException('Public identifiers must be retained when rolling back application code.');
    }
};
