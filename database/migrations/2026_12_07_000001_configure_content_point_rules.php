<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        DB::transaction(function (): void {
            $effectiveAt = now();
            foreach (['instagram_story' => 50, 'instagram_reels' => 100, 'tiktok' => 100] as $event => $points) {
                $existing = DB::table('point_rules')->where('event_type', $event)->lockForUpdate()->get();
                if ($existing->isNotEmpty()) {
                    $current = $existing->filter(fn ($rule) => $rule->is_active
                        && $rule->effective_from <= $effectiveAt->toDateTimeString()
                        && ($rule->effective_until === null || $rule->effective_until > $effectiveAt->toDateTimeString()));
                    if ($current->count() !== 1) {
                        throw new RuntimeException("Resolve the current {$event} point policy before applying this backfill.");
                    }
                } else {
                    $source = DB::table('point_rules')->where('event_type', 'instagram_reels_tiktok')
                        ->where('is_active', true)->where('effective_from', '<=', $effectiveAt)
                        ->where(fn ($query) => $query->whereNull('effective_until')->orWhere('effective_until', '>', $effectiveAt))
                        ->lockForUpdate()->sole();
                    DB::table('point_rules')->insert(['event_type' => $event, 'points' => $points,
                        'ranking_eligible' => $source->ranking_eligible, 'is_active' => true, 'effective_from' => $effectiveAt]);
                }
            }
        });
    }

    public function down(): void
    {
        throw new RuntimeException('Point policies and referenced ledger history must be preserved.');
    }
};
