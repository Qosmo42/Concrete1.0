<?php

namespace App\Support;

use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;

final class PointRules
{
    public const EVENTS = ['onboarding', 'daily_checkin', 'weekly_reflection', 'healthy_habit_challenge',
        'instagram_story', 'instagram_reels', 'tiktok', 'instagram_reels_tiktok', 'content_insights', 'referral_bonus'];

    public static function missionEvent(string $type): string
    {
        return match ($type) {
            'story' => 'instagram_story', 'reels' => 'instagram_reels', default => $type,
        };
    }

    public static function dynamicMission(object $mission): bool
    {
        return (json_decode($mission->evidence_requirements_json, true, flags: JSON_THROW_ON_ERROR)['point_policy'] ?? null) === 'current_rule';
    }

    public static function withMissionPoints(Builder $query, string $alias): Builder
    {
        $rules = DB::table('point_rules')->where('is_active', true)->where('effective_from', '<=', now())
            ->where(fn ($q) => $q->whereNull('effective_until')->orWhere('effective_until', '>', now()))
            ->groupBy('event_type')->selectRaw('event_type, MAX(points) as points, COUNT(*) as rule_count');

        return $query->leftJoinSub($rules, 'current_points', 'current_points.event_type', '=', $alias.'.point_event')
            ->addSelect('current_points.points as rule_points', 'current_points.rule_count');
    }

    public static function missionPoints(object $mission): int
    {
        if (! empty($mission->point_snapshot_json)) {
            return (int) json_decode($mission->point_snapshot_json, true, flags: JSON_THROW_ON_ERROR)['points'];
        }
        if (self::dynamicMission($mission)) {
            abort_unless((int) $mission->rule_count === 1, 503, 'Point policy is unavailable.');

            return (int) $mission->rule_points;
        }

        return (int) $mission->point_value;
    }

    public static function snapshot(string $event): array
    {
        $rules = DB::table('point_rules')->where('event_type', $event)->where('is_active', true)
            ->where('effective_from', '<=', now())->where(fn ($q) => $q->whereNull('effective_until')->orWhere('effective_until', '>', now()))
            ->limit(2)->get();
        abort_unless($rules->count() === 1, 503, 'Point policy is unavailable.');
        $rule = $rules->first();

        return ['rule_id' => $rule->id, 'rule_public_id' => $rule->public_id, 'event' => $event,
            'points' => (int) $rule->points,
            'ranking_eligible' => $event !== 'referral_bonus' && (bool) $rule->ranking_eligible];
    }

    public static function credit(int $member, array $snapshot, string $key, ?string $rankingDate, ?int $actor = null): object
    {
        $prior = DB::table('point_transactions')->where('idempotency_key', $key)->first();
        if ($prior) {
            abort_unless((int) $prior->program_member_id === $member && (int) $prior->points_delta === $snapshot['points'], 409);

            return $prior;
        }
        $id = DB::table('point_transactions')->insertGetId([
            'program_member_id' => $member, 'point_rule_id' => $snapshot['rule_id'] ?? null,
            'event_type' => $snapshot['event'], 'points_delta' => $snapshot['points'],
            'ranking_eligible' => $snapshot['ranking_eligible'], 'ranking_date' => $rankingDate,
            'snapshot_json' => json_encode($snapshot, JSON_THROW_ON_ERROR), 'idempotency_key' => $key, 'created_at' => now(),
        ]);
        AuditLog::record($actor, 'point_transaction.credited', 'point_transaction', $id, 'Approved qualifying event.', [],
            ['points_delta' => $snapshot['points'], 'event_type' => $snapshot['event']]);

        return DB::table('point_transactions')->find($id);
    }

    public static function qualifyingParent(?int $mission, int $member): bool
    {
        return DB::table('mission_assignments')->where('mission_id', $mission)->where('program_member_id', $member)->where('status', 'approved')->exists();
    }
}
