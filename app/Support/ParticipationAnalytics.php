<?php

namespace App\Support;

use App\Models\Program;
use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;

final class ParticipationAnalytics
{
    // Shared with LeaderboardController: the point events that count toward a KOL's ranking score
    // (organic program activity only, never reward_debit/refund, manual_adjustment or referral_bonus).
    public const RANKING_EVENT_TYPES = ['onboarding', 'daily_checkin', 'mission_approved', 'weekly_reflection',
        'healthy_habit_challenge', 'instagram_story', 'instagram_reels', 'tiktok', 'instagram_reels_tiktok',
        'content_insights', 'participation_reversal'];

    // Sum of every KOL's current leaderboard score, for the Dashboard "Total Poin" card: redeeming a
    // reward never moves this number, since reward_debit/refund are excluded (see RANKING_EVENT_TYPES)
    // and are stored with ranking_eligible = false.
    public static function leaderboardPointsTotal(Program $program): int
    {
        $today = CarbonImmutable::today($program->timezone)->toDateString();

        return (int) DB::table('point_transactions as points')
            ->join('program_members as pm', 'pm.id', '=', 'points.program_member_id')
            ->join('users as u', 'u.id', '=', 'pm.user_id')
            ->where('pm.program_id', $program->id)->where('u.role', User::MEMBER)->where('u.status', 'active')
            ->whereIn('pm.status', ['active', 'completed'])
            ->whereIn('points.event_type', self::RANKING_EVENT_TYPES)->where('points.ranking_eligible', true)
            ->where('points.ranking_date', '<=', $today)
            ->whereColumn('points.ranking_date', '>=', 'pm.start_date')->whereColumn('points.ranking_date', '<=', 'pm.end_date')
            ->sum('points.points_delta');
    }

    public static function range(array $filters): array
    {
        $today = CarbonImmutable::today('Asia/Jakarta');
        if (($filters['range'] ?? '7') === 'custom') {
            $start = CarbonImmutable::parse($filters['from'], 'Asia/Jakarta')->startOfDay();
            $end = CarbonImmutable::parse($filters['to'], 'Asia/Jakarta')->startOfDay();
        } else {
            $end = $today;
            $start = $today->subDays(match ($filters['range'] ?? '7') { '30' => 29, '14' => 13, default => 6 });
        }
        return [$start, $end];
    }

    public static function forProgram(Program $program, array $filters): array
    {
        [$start, $end] = self::range($filters);
        $from = $start->utc();
        $until = $end->addDay()->utc();
        $members = DB::table('program_members as pm')->join('users as u', 'u.id', '=', 'pm.user_id')
            ->where('pm.program_id', $program->id)->where('u.role', User::MEMBER);
        $total = (clone $members)->count();
        $eligibleDays = 0;
        // Program days continue during suspension; no pause/restart policy is introduced here.
        foreach ((clone $members)->select(['pm.id', 'pm.status', 'pm.start_date', 'pm.end_date', 'pm.joined_at', 'u.deleted_at'])
            ->lazyById(500, 'pm.id', 'id') as $member) {
            if ($member->joined_at === null && ! in_array($member->status, ['active', 'completed', 'suspended', 'deleted'], true)) continue;
            $first = max($start->toDateString(), $member->start_date,
                $member->joined_at ? CarbonImmutable::parse($member->joined_at, 'UTC')->setTimezone('Asia/Jakarta')->toDateString() : $member->start_date);
            $last = min($end->toDateString(), $member->end_date,
                $member->deleted_at ? CarbonImmutable::parse($member->deleted_at, 'UTC')->setTimezone('Asia/Jakarta')->toDateString() : $end->toDateString());
            if ($first <= $last) $eligibleDays += (int) CarbonImmutable::parse($first, 'UTC')->diffInDays(CarbonImmutable::parse($last, 'UTC')) + 1;
        }
        // Valid check-ins per day inside [from, to]; reused for the previous period of equal length.
        $checkinsPerDay = fn (CarbonImmutable $from, CarbonImmutable $to) => (clone $members)->join('daily_checkins as c', 'c.program_member_id', '=', 'pm.id')
            ->whereBetween('c.checkin_date', [$from->toDateString(), $to->toDateString()])
            ->whereColumn('c.checkin_date', '>=', 'pm.start_date')->whereColumn('c.checkin_date', '<=', 'pm.end_date')
            ->where(fn ($q) => $q->whereNotNull('pm.joined_at')->orWhereIn('pm.status', ['active', 'completed', 'suspended', 'deleted']))
            ->where(fn ($q) => $q->whereNull('pm.joined_at')->orWhereColumn('c.checked_in_at', '>=', 'pm.joined_at'))
            ->where(fn ($q) => $q->whereNull('u.deleted_at')->orWhereColumn('c.checked_in_at', '<=', 'u.deleted_at'))
            ->groupBy('c.checkin_date')->select('c.checkin_date')->selectRaw('COUNT(DISTINCT pm.id) as total')->pluck('total', 'checkin_date');
        $counts = $checkinsPerDay($start, $end);
        $length = (int) $start->diffInDays($end) + 1;
        $previousCheckins = (int) $checkinsPerDay($start->subDays($length), $start->subDay())->sum();
        $trend = [];
        for ($day = $start; $day->lte($end); $day = $day->addDay()) {
            $trend[] = ['date' => $day->toDateString(), 'checkins' => (int) ($counts[$day->toDateString()] ?? 0)];
        }
        $assignments = (clone $members)->join('mission_assignments as a', 'a.program_member_id', '=', 'pm.id')
            ->join('missions as m', 'm.id', '=', 'a.mission_id')->whereColumn('m.program_id', 'pm.program_id')
            ->where('a.assigned_at', '>=', $from)->where('a.assigned_at', '<', $until);
        $missionTotals = (clone $assignments)->selectRaw("COUNT(*) as assigned, COALESCE(SUM(CASE WHEN a.status = 'approved' THEN 1 ELSE 0 END), 0) as approved")->first();
        // Rejected and overdue (still open past due_at) are reported separately; grey (pending) is the remainder. overdue_rejected stays as their sum for older clients.
        $missionQuery = (clone $assignments)->groupBy('m.id', 'm.public_id', 'm.title', 'm.type')
            ->select(['m.public_id as id', 'm.title', 'm.type'])
            ->selectRaw("COUNT(*) as assigned, SUM(CASE WHEN a.status = 'approved' THEN 1 ELSE 0 END) as approved,
                SUM(CASE WHEN a.status = 'submitted' THEN 1 ELSE 0 END) as submitted,
                SUM(CASE WHEN a.status = 'rejected' THEN 1 ELSE 0 END) as rejected,
                SUM(CASE WHEN a.status = 'to_do' THEN 1 ELSE 0 END) as to_do,
                SUM(CASE WHEN a.status = 'revision' THEN 1 ELSE 0 END) as revision,
                SUM(CASE WHEN a.status IN ('to_do', 'revision') AND a.due_at < ? THEN 1 ELSE 0 END) as overdue", [now()])
            ->when(($filters['mission_status'] ?? null) === 'not_started', fn ($q) => $q->havingRaw("SUM(CASE WHEN a.status = 'to_do' THEN 1 ELSE 0 END) > 0"))
            ->when(($filters['mission_status'] ?? null) === 'in_progress', fn ($q) => $q->havingRaw("SUM(CASE WHEN a.status IN ('submitted', 'revision') THEN 1 ELSE 0 END) > 0"))
            ->when(($filters['mission_status'] ?? null) === 'completed', fn ($q) => $q->havingRaw("SUM(CASE WHEN a.status = 'approved' THEN 1 ELSE 0 END) > 0"))
            ->when(($filters['mission_status'] ?? null) === 'overdue', fn ($q) => $q->havingRaw("SUM(CASE WHEN a.status IN ('to_do', 'revision') AND a.due_at < ? THEN 1 ELSE 0 END) > 0", [now()]))
            ->when(($filters['mission_status'] ?? null) === 'rejected', fn ($q) => $q->havingRaw("SUM(CASE WHEN a.status = 'rejected' THEN 1 ELSE 0 END) > 0"));
        $missionTotal = (clone $missionQuery)->getCountForPagination();
        $missionPage = max(1, (int) ($filters['mission_page'] ?? 1));
        $performance = $missionQuery
            ->when(($filters['mission_sort'] ?? null) === 'lowest_completion', fn ($q) => $q->orderByRaw("SUM(CASE WHEN a.status = 'approved' THEN 1 ELSE 0 END) * 1.0 / COUNT(*) asc"))
            ->when(($filters['mission_sort'] ?? null) === 'highest_completion', fn ($q) => $q->orderByRaw("SUM(CASE WHEN a.status = 'approved' THEN 1 ELSE 0 END) * 1.0 / COUNT(*) desc"))
            ->when(($filters['mission_sort'] ?? null) === 'fewest_assigned', fn ($q) => $q->orderBy('assigned'))
            ->when(($filters['mission_sort'] ?? null) === 'most_overdue', fn ($q) => $q->orderByDesc('overdue'))
            ->when(($filters['mission_sort'] ?? null) === 'needs_review', fn ($q) => $q->orderByDesc('submitted'))
            ->orderByDesc('assigned')->orderBy('m.id')->offset(($missionPage - 1) * 5)->limit(5)->get()->map(fn ($row) => [
                'id' => $row->id, 'title' => $row->title, 'type' => $row->type,
                'assigned' => (int) $row->assigned, 'approved' => (int) $row->approved, 'submitted' => (int) $row->submitted,
                'rejected' => (int) $row->rejected, 'overdue' => (int) $row->overdue, 'overdue_rejected' => (int) $row->rejected + (int) $row->overdue,
                // The residual, not to_do + revision - overdue: a handful of assignments carry historical
                // statuses outside this set (e.g. a legacy "cancelled"), and the residual still accounts
                // for them as pending instead of silently dropping them from the assigned total.
                'pending' => (int) $row->assigned - (int) $row->approved - (int) $row->submitted - (int) $row->rejected - (int) $row->overdue,
            ])->all();
        $types = (clone $assignments)->groupBy('m.type')->select('m.type')
            ->selectRaw("COUNT(DISTINCT m.id) as missions, COUNT(*) as assignments, SUM(CASE WHEN a.status = 'approved' THEN 1 ELSE 0 END) as approved")
            ->orderBy('m.type')->get()
            ->map(fn ($row) => ['type' => $row->type, 'missions' => (int) $row->missions, 'assignments' => (int) $row->assignments, 'approved' => (int) $row->approved])->all();
        $latest = DB::table('mission_submissions as s')->join('mission_assignments as a', 'a.id', '=', 's.mission_assignment_id')
            ->join('program_members as pm', 'pm.id', '=', 'a.program_member_id')->join('users as u', 'u.id', '=', 'pm.user_id')
            ->where('pm.program_id', $program->id)->where('u.role', User::MEMBER)
            ->where('s.submitted_at', '>=', $from)->where('s.submitted_at', '<', $until)
            ->groupBy('s.mission_assignment_id')->select('s.mission_assignment_id')->selectRaw('MAX(s.version) as version');
        $submissionStatuses = DB::table('mission_submissions as s')->joinSub($latest, 'latest', fn ($join) =>
            $join->on('s.mission_assignment_id', '=', 'latest.mission_assignment_id')->on('s.version', '=', 'latest.version'))
            ->groupBy('s.status')->select('s.status')->selectRaw('COUNT(*) as total')->orderBy('s.status')->get()
            ->map(fn ($row) => ['status' => $row->status, 'total' => (int) $row->total])->all();
        $seconds = DB::getDriverName() === 'sqlite' ? '(julianday(r.reviewed_at) - julianday(s.submitted_at)) * 86400' : 'TIMESTAMPDIFF(SECOND, s.submitted_at, r.reviewed_at)';
        $sla = DB::table('submission_reviews as r')->join('mission_submissions as s', 's.id', '=', 'r.submission_id')
            ->join('mission_assignments as a', 'a.id', '=', 's.mission_assignment_id')
            ->join('program_members as pm', 'pm.id', '=', 'a.program_member_id')->join('users as u', 'u.id', '=', 'pm.user_id')
            ->where('pm.program_id', $program->id)->where('u.role', User::MEMBER)
            ->where('r.reviewed_at', '>=', $from)->where('r.reviewed_at', '<', $until)
            ->selectRaw("COUNT(*) as reviews, AVG($seconds) as average_seconds")->first();
        $points = (clone $members)->join('point_transactions as p', 'p.program_member_id', '=', 'pm.id')
            ->where('p.created_at', '>=', $from)->where('p.created_at', '<', $until)->where('p.points_delta', '>', 0)
            ->whereNull('p.reversal_of_id')->whereNotIn('p.event_type', ['reward_refund', 'manual_adjustment', 'referral_bonus'])
            ->whereNotExists(fn ($q) => $q->selectRaw('1')->from('point_transactions as reversal')->whereColumn('reversal.reversal_of_id', 'p.id'))
            ->sum('p.points_delta');

        return ['range' => $filters['range'] ?? '7', 'from' => $start->toDateString(), 'to' => $end->toDateString(), 'timezone' => 'Asia/Jakarta',
            'summary' => ['total_members' => $total, 'valid_checkins' => (int) $counts->sum(), 'previous_valid_checkins' => $previousCheckins, 'eligible_days' => $eligibleDays,
                'checkin_compliance' => $eligibleDays ? round($counts->sum() / $eligibleDays * 100, 1) : null,
                'approved_assignments' => (int) $missionTotals->approved, 'total_assignments' => (int) $missionTotals->assigned,
                'mission_completion_rate' => $missionTotals->assigned ? round($missionTotals->approved / $missionTotals->assigned * 100, 1) : null,
                'total_points_issued' => (int) $points],
            'checkin_trend' => $trend,
            'mission_performance' => ['data' => $performance, 'total' => $missionTotal, 'page' => $missionPage, 'per_page' => 5],
            'content_types' => $types, 'submission_statuses' => $submissionStatuses,
            'review_sla' => ['reviews' => (int) $sla->reviews, 'average_seconds' => $sla->reviews ? (int) round((float) $sla->average_seconds) : null]];
    }
}
