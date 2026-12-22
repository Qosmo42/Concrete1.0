<?php

namespace App\Support;

use App\Models\ProgramMember;
use Illuminate\Support\Facades\DB;

final class PointReversal
{
    public static function reverse(ProgramMember $member, string $transaction, string $reason, int $actor): object
    {
        // Caller holds the membership lock used by every wallet writer.
        $source = DB::table('point_transactions')->where('program_member_id', $member->id)->where('public_id', $transaction)->lockForUpdate()->first();
        abort_if(! $source, 404);
        abort_unless(in_array($source->event_type, ['onboarding', 'daily_checkin', 'mission_approved', 'weekly_reflection',
            'healthy_habit_challenge', 'instagram_story', 'instagram_reels', 'tiktok', 'instagram_reels_tiktok', 'content_insights', 'referral_bonus'], true)
            && $source->points_delta > 0 && $source->reversal_of_id === null, 409);
        $prior = DB::table('point_transactions')->where('reversal_of_id', $source->id)->first();
        if ($prior) {
            return $prior;
        }
        $id = DB::table('point_transactions')->insertGetId(['program_member_id' => $member->id,
            'point_rule_id' => $source->point_rule_id, 'event_type' => 'participation_reversal', 'points_delta' => -$source->points_delta,
            'ranking_eligible' => $source->ranking_eligible, 'ranking_date' => $source->ranking_date,
            'reversal_of_id' => $source->id, 'snapshot_json' => $source->snapshot_json,
            'idempotency_key' => 'point-reversal:'.$source->id, 'created_at' => now()]);
        AuditLog::record($actor, 'point_transaction.reversed', 'point_transaction', $id, $reason, [],
            ['source_id' => $source->id, 'points_delta' => -$source->points_delta]);

        return DB::table('point_transactions')->find($id);
    }
}
