<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Program;
use App\Models\ProgramMember;
use App\Models\User;
use App\Support\ParticipationAnalytics;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class LeaderboardController extends Controller
{
    public function memberShow(Request $request, string $membership): JsonResponse
    {
        $member = $request->user()->accessibleMembership($membership);

        return $this->show($request, $member->program, $member);
    }

    public function adminShow(Request $request, string $program): JsonResponse
    {
        return $this->show($request, Program::query()->where('public_id', $program)->firstOrFail());
    }

    private function show(Request $request, Program $program, ?ProgramMember $member = null): JsonResponse
    {
        $settings = config('hai.leaderboard');
        $configuredLimit = filter_var($settings['limit'], FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
        abort_unless($configuredLimit && in_array($settings['tie_rule'], ['shared_rank', 'earliest_credit'], true), 503,
            'The leaderboard policy is unavailable.');
        $limit = $member === null ? min($configuredLimit, 50) : 50;
        $page = $member === null ? 1 : (int) ($request->validate([
            'page' => ['sometimes', 'integer', 'between:1,5'],
        ])['page'] ?? 1);

        $today = CarbonImmutable::today($program->timezone);

        $scores = DB::table('point_transactions as points')
            ->join('program_members as pm', 'pm.id', '=', 'points.program_member_id')
            ->join('users as u', 'u.id', '=', 'pm.user_id')
            ->where('pm.program_id', $program->id)->where('u.role', User::MEMBER)->where('u.status', 'active')
            ->whereIn('pm.status', ['active', 'completed'])
            ->whereIn('points.event_type', ParticipationAnalytics::RANKING_EVENT_TYPES)
            ->where('points.ranking_eligible', true)
            ->where('points.ranking_date', '<=', $today->toDateString())
            ->whereColumn('points.ranking_date', '>=', 'pm.start_date')
            ->whereColumn('points.ranking_date', '<=', 'pm.end_date')
            ->select(['pm.id', 'u.name as display_name'])->selectRaw('SUM(points.points_delta) as score, MAX(CASE WHEN points.points_delta > 0 THEN points.created_at END) as reached_at, MIN(pm.start_date) as starts_on, MAX(pm.end_date) as ends_on')
            ->groupBy('pm.id', 'u.name')->havingRaw('SUM(points.points_delta) > 0');
        $ranking = clone $scores;
        $summary = DB::query()->fromSub(clone $ranking, 'ranking')
            ->selectRaw('COUNT(*) as total, MIN(starts_on) as starts_on, MAX(ends_on) as ends_on')->first();
        $leaders = (clone $ranking)->orderByDesc('score')
            ->when($settings['tie_rule'] === 'earliest_credit', fn ($query) => $query->orderBy('reached_at'))
            ->orderBy('pm.id')->limit($limit)->get();
        $lastRank = 0;
        $lastScore = null;
        $lastReachedAt = null;
        $results = [];

        foreach ($leaders as $index => $result) {
            if ($result->score !== $lastScore || ($settings['tie_rule'] === 'earliest_credit' && $result->reached_at !== $lastReachedAt)) {
                $lastRank = $index + 1;
            }

            $results[] = ['rank' => $lastRank, 'display_name' => $result->display_name, 'points' => (int) $result->score,
                'is_self' => $member !== null && (int) $result->id === $member->id];
            $lastScore = $result->score;
            $lastReachedAt = $result->reached_at;
        }

        if ($member !== null) {
            $results = array_slice($results, ($page - 1) * 10, 10);
        }

        $self = null;
        if ($member !== null) {
            $own = (clone $scores)->where('pm.id', $member->id)->first();
            $listed = (clone $ranking)->where('pm.id', $member->id)->first();
            $rank = null;
            if ($listed !== null) {
                $ahead = DB::query()->fromSub(clone $ranking, 'ranking')->where(function ($query) use ($listed, $settings): void {
                    $query->where('score', '>', $listed->score);
                    if ($settings['tie_rule'] === 'earliest_credit') {
                        $query->orWhere(fn ($tie) => $tie->where('score', $listed->score)->where('reached_at', '<', $listed->reached_at));
                    }
                })->count();
                $rank = $ahead + 1;
            }
            $self = ['rank' => $rank, 'points' => (int) ($own->score ?? 0),
                'display_name' => $request->user()->name,
                'display_enabled' => $request->user()->status === 'active'];
        }

        return response()->json([
            'data' => $results,
            'period' => 'lifecycle',
            'starts_on' => $member?->start_date ?? $summary->starts_on,
            'ends_on' => $member?->end_date ?? $summary->ends_on,
            'timezone' => $program->timezone,
            'total' => (int) $summary->total,
            'limit' => $limit,
            ...($member !== null ? [
                'current_page' => $page,
                'per_page' => 10,
                'last_page' => max(1, (int) ceil(min((int) $summary->total, $limit) / 10)),
            ] : []),
            'self' => $self,
        ], 200, ['Cache-Control' => 'no-store']);
    }
}
