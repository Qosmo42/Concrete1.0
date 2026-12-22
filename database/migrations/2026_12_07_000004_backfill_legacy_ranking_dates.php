<?php

use Carbon\CarbonImmutable;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        $legacy = DB::table('point_transactions as points')
            ->join('program_members as members', 'members.id', '=', 'points.program_member_id')
            ->join('programs', 'programs.id', '=', 'members.program_id')
            ->where('points.ranking_eligible', true)->whereNull('points.ranking_date');

        foreach ((clone $legacy)->distinct()->pluck('programs.timezone') as $timezone) {
            try {
                new DateTimeZone($timezone);
            } catch (Throwable) {
                throw new RuntimeException('Invalid program timezone prevents ranking date backfill. No rows were changed.');
            }
        }

        $legacy->select('points.id', 'points.created_at', 'programs.timezone')->orderBy('points.id')
            ->chunkById(500, function ($rows): void {
                foreach ($rows as $row) {
                    DB::table('point_transactions')->where('id', $row->id)->whereNull('ranking_date')->update([
                        'ranking_date' => CarbonImmutable::parse($row->created_at, 'UTC')
                            ->setTimezone($row->timezone)->toDateString(),
                    ]);
                }
            }, 'points.id', 'id');

        Schema::table('weight_entries', fn (Blueprint $table) => $table->dropIndex(['program_member_id', 'measured_on']));
    }

    public function down(): void
    {
        throw new RuntimeException('Historical ranking dates must be retained.');
    }
};
