<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        $duplicates = DB::table('weight_entries')->select('program_member_id', 'measured_on')
            ->groupBy('program_member_id', 'measured_on')->havingRaw('COUNT(*) > 1')->exists();
        if ($duplicates) {
            throw new RuntimeException('Duplicate daily weight entries exist. Resolve the conflicting membership/date records explicitly before retrying; no existing data has been changed.');
        }

        Schema::table('weight_entries', function (Blueprint $table): void {
            $table->unique(['program_member_id', 'measured_on']);
        });
    }

    public function down(): void
    {
        Schema::table('weight_entries', function (Blueprint $table): void {
            $table->dropUnique(['program_member_id', 'measured_on']);
        });
    }
};
