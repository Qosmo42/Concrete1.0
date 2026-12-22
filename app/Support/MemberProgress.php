<?php

namespace App\Support;

use App\Models\ProgramMember;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Support\Facades\DB;

class MemberProgress
{
    public static function forMembers(Collection $members): \Illuminate\Support\Collection
    {
        $ids = $members->modelKeys();
        $missions = DB::table('mission_assignments')->whereIn('program_member_id', $ids)
            ->groupBy('program_member_id')->select('program_member_id')
            ->selectRaw('COUNT(*) as total')
            ->selectRaw("SUM(CASE WHEN status = 'approved' THEN 1 ELSE 0 END) as completed")
            ->get()->keyBy('program_member_id');
        $checkins = DB::table('daily_checkins as c')
            ->join('program_members as pm', 'pm.id', '=', 'c.program_member_id')
            ->whereIn('c.program_member_id', $ids)
            ->whereColumn('c.checkin_date', '>=', 'pm.start_date')->whereColumn('c.checkin_date', '<=', 'pm.end_date')
            ->get(['c.program_member_id', 'c.checkin_date'])->groupBy('program_member_id');
        return $members->mapWithKeys(fn (ProgramMember $member) => [$member->public_id =>
            self::progress($member, $checkins->get($member->id, collect()), $missions->get($member->id))]);
    }

    public static function checkins(\Illuminate\Support\Collection $dates): array
    {
        $completed = $dates->unique()->count();

        return ['completed' => $completed, 'total' => 90, 'percentage' => round($completed / 90 * 100, 1)];
    }

    private static function progress(ProgramMember $member, \Illuminate\Support\Collection $checkins,
        ?object $missions): array
    {
        $timezone = $member->program->timezone;
        $now = CarbonImmutable::now($timezone);
        $start = CarbonImmutable::parse($member->start_date, $timezone)->startOfDay();
        $end = CarbonImmutable::parse($member->end_date, $timezone)->startOfDay();
        $totalDays = (int) $start->diffInDays($end) + 1;
        $joined = $member->joined_at ? CarbonImmutable::parse($member->joined_at, 'UTC')->setTimezone($timezone) : null;
        $state = match (true) {
            $member->status === 'deleted' => 'deleted',
            in_array($member->status, ['invited', 'approved'], true) => 'pending_activation',
            $member->status === 'rejected' => 'rejected',
            $now->lt($start) => 'not_started',
            $member->status === 'completed' || $now->gte($end->addDay()) => 'completed',
            $member->status === 'suspended' => 'suspended',
            default => 'active',
        };
        $day = in_array($state, ['pending_activation', 'not_started'], true) ? 0
            : ($member->status === 'rejected' && $joined === null ? null
                : min($totalDays, max(0, (int) $start->diffInDays($now->startOfDay(), false) + 1)));
        $checkinProgress = self::checkins($checkins->pluck('checkin_date')
            ->filter(fn (string $date) => $date <= $now->toDateString()));

        return [
            'state' => $state, 'program_day' => $day, 'total_days' => $totalDays,
            'checkins' => $checkinProgress,
            'missions' => ['completed' => (int) ($missions->completed ?? 0), 'total' => (int) ($missions->total ?? 0)],
        ];
    }

}
