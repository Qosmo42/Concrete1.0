<?php

namespace App\Support;

use App\Models\ProgramMember;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;

final class AutomaticMissionAssignment
{
    public static function forMission(object $mission, ?int $actor = null): void
    {
        ProgramMember::query()->forKol()->where('program_id', $mission->program_id)
            ->where('status', 'active')->whereRelation('user', 'status', 'active')
            ->with(['user', 'program'])->orderBy('id')->chunkById(100, function ($members) use ($mission, $actor): void {
                foreach ($members as $member) {
                    self::assign($mission, $member, $actor);
                }
            });
    }

    public static function forMember(ProgramMember $member, ?int $actor = null, ?int $parentMissionId = null): void
    {
        DB::table('missions')->where('program_id', $member->program_id)->where('status', 'published')
            ->whereNotNull('mission_duration_days')
            ->where(fn ($window) => $window->whereNull('assignment_end_at')->orWhere('assignment_end_at', '>=', now()))
            ->when($parentMissionId !== null, fn ($query) => $query->where('parent_mission_id', $parentMissionId))
            ->orderBy('id')->chunkById(100, function ($missions) use ($member, $actor): void {
                foreach ($missions as $mission) {
                    self::assign($mission, $member, $actor);
                }
            });
    }

    private static function assign(object $mission, ProgramMember $member, ?int $actor): void
    {
        if ($mission->status !== 'published' || $mission->mission_duration_days === null || $member->status !== 'active'
            || $member->user->status !== 'active' || $member->program->status !== 'active') {
            return;
        }
        $assignedAt = CarbonImmutable::now('UTC');
        $dueAt = $assignedAt->addDays((int) $mission->mission_duration_days);
        if ($assignedAt->lt(CarbonImmutable::parse($mission->publish_at, 'UTC'))
            || ($mission->assignment_end_at !== null && $assignedAt->gt(CarbonImmutable::parse($mission->assignment_end_at, 'UTC')))
            || $assignedAt->setTimezone($member->program->timezone)->toDateString() < $member->start_date
            || $dueAt->gt(CarbonImmutable::parse($member->end_date, $member->program->timezone)->endOfDay()->utc())
            || ($mission->deadline_at !== null && $dueAt->gt(CarbonImmutable::parse($mission->deadline_at, 'UTC')))
            || ($mission->point_event === 'content_insights'
                && ! PointRules::qualifyingParent($mission->parent_mission_id, $member->id))) {
            return;
        }
        $snapshot = $mission->point_event ? PointRules::snapshot($mission->point_event) : [
            'event' => 'mission_approved', 'points' => (int) $mission->point_value,
            'ranking_eligible' => config('hai.mission_ranking_eligible') === true];
        $evidence = json_decode($mission->evidence_requirements_json, true, flags: JSON_THROW_ON_ERROR);
        if (isset($evidence['fixed_approved_points'])) {
            $snapshot['points'] = (int) $evidence['fixed_approved_points'];
        }
        $inserted = DB::table('mission_assignments')->insertOrIgnore([
            'mission_id' => $mission->id, 'program_member_id' => $member->id,
            'assigned_at' => $assignedAt, 'due_at' => $dueAt,
            'point_snapshot_json' => PointRules::dynamicMission($mission) ? null : json_encode($snapshot, JSON_THROW_ON_ERROR),
        ]);
        if ($inserted === 0) {
            return;
        }
        $assignment = DB::table('mission_assignments')->where('mission_id', $mission->id)
            ->where('program_member_id', $member->id)->first(['id', 'public_id']);
        InAppNotification::send($member->id, 'mission_status', 'mission-published:'.$assignment->public_id,
            ['resource_id' => $assignment->public_id, 'status' => 'published', 'due_at' => $dueAt->toDateTimeString()]);
        AuditLog::record($actor, 'mission_assignment.created', 'mission_assignment', $assignment->id,
            'Automatic mission assignment.', [], ['mission_id' => $mission->id, 'program_member_id' => $member->id,
                'due_at' => $dueAt->toDateTimeString(), 'status' => 'to_do']);
    }
}
