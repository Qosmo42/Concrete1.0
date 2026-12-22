<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\ProgramMember;
use App\Support\AuditLog;
use App\Support\MemberProgress;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class MemberProgramController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $memberships = $request->user()->programMemberships()
            ->select(['public_id', 'program_id', 'status', 'start_date', 'end_date', 'joined_at', 'self_registered_at'])
            ->with('program:id,public_id,name,duration_days,timezone')
            ->orderByDesc('id')->simplePaginate(25)
            ->through(fn (ProgramMember $member) => [
                'id' => $member->public_id,
                'program_id' => $member->program->public_id,
                'onboarding_pending' => $member->self_registered_at !== null && $member->joined_at === null,
                'self_registered' => $member->self_registered_at !== null,
                'program' => ['id' => $member->program->public_id] + $member->program->only(['name', 'duration_days', 'timezone']),
            ] + $member->only(['status', 'start_date', 'end_date', 'joined_at']));

        return response()->json($memberships, 200, ['Cache-Control' => 'no-store']);
    }

    public function home(Request $request, string $membership): JsonResponse
    {
        $member = $request->user()->accessibleMembership($membership);
        $timezone = 'Asia/Jakarta';
        $today = CarbonImmutable::today($timezone);
        $date = $today->toDateString();
        $inPeriod = $date >= $member->start_date && $date <= $member->end_date;
        $checkins = DB::table('daily_checkins')->where('program_member_id', $member->id)
            ->whereBetween('checkin_date', [$member->start_date, min($date, $member->end_date)])
            ->orderByDesc('checkin_date')->pluck('checkin_date');
        $streak = 0;
        $expected = $checkins->first() === $date ? $today : $today->subDay();

        foreach ($checkins as $checkin) {
            if ($checkin !== $expected->toDateString()) {
                break;
            }

            $streak++;
            $expected = $expected->subDay();
        }

        $reminders = DB::table('mission_assignments as a')
            ->join('missions as m', 'm.id', '=', 'a.mission_id')
            ->where('a.program_member_id', $member->id)->whereIn('a.status', ['to_do', 'revision'])
            ->where('a.due_at', '>=', now())
            ->where('m.program_id', $member->program_id)
            ->orderBy('a.due_at')->orderBy('a.id')
            ->limit(25)->get(['a.public_id as id', 'm.title', 'a.status', 'a.due_at']);

        return response()->json(['data' => [
            'id' => $member->public_id,
            'status' => $member->status,
            'timezone' => $timezone,
            'today' => $date,
            'start_date' => $member->start_date,
            'end_date' => $member->end_date,
            'day' => $inPeriod ? (int) CarbonImmutable::parse($member->start_date, $timezone)->diffInDays($today) + 1 : null,
            'streak' => $streak,
            'checkin_dates' => $checkins,
            'checkin_progress' => MemberProgress::checkins($checkins),
            'mission_reminders' => $reminders,
            'wallet_balance' => (int) DB::table('point_transactions')->where('program_member_id', $member->id)->sum('points_delta'),
        ]], 200, ['Cache-Control' => 'no-store']);
    }

    public function agreements(Request $request, string $membership): JsonResponse
    {
        $member = $request->user()->accessibleMembership($membership);
        $agreements = DB::table('agreements')->where('program_member_id', $member->id)->orderByDesc('agreements.id')
            ->simplePaginate(25, ['public_id as id', 'document_version', 'status', 'created_at']);

        return response()->json($agreements, 200, ['Cache-Control' => 'no-store']);
    }

    public function checkin(Request $request, string $membership): JsonResponse
    {
        $member = $request->user()->accessibleMembership($membership);
        abort_unless(config('hai.checkins_enabled') === true, 503, 'The check-in policy is unavailable.');

        return DB::transaction(function () use ($request, $member): JsonResponse {
            $member = $member->newQuery()->accessible()->lockForUpdate()->findOrFail($member->id);
            $checkedAt = now();
            $date = CarbonImmutable::instance($checkedAt)->setTimezone('Asia/Jakarta')->toDateString();
            $request->validate(['checkin_date' => ['sometimes', 'required', 'date_format:Y-m-d', 'in:'.$date]]);
            abort_unless($member->status === 'active' && $date >= $member->start_date && $date <= $member->end_date,
                409, 'There is no active program day for check-in.');

            $checkins = DB::table('daily_checkins')->where('program_member_id', $member->id);
            $existing = (clone $checkins)->where('checkin_date', $date)->first(['public_id as id', 'checkin_date']);

            if ($existing) {
                return response()->json(['data' => $existing]);
            }

            $publicId = (string) Str::uuid();
            $id = $checkins->insertGetId([
                'public_id' => $publicId,
                'program_member_id' => $member->id,
                'checkin_date' => $date,
                'checked_in_at' => $checkedAt,
                'source' => 'member',
            ]);

            $rules = DB::table('point_rules')->where('event_type', 'daily_checkin')->where('is_active', true)
                ->where('effective_from', '<=', $checkedAt)
                ->where(fn ($query) => $query->whereNull('effective_until')->orWhere('effective_until', '>', $checkedAt))
                ->limit(2)->get();
            abort_unless($rules->count() === 1, 503, 'The check-in point policy is unavailable.');

            if ($rule = $rules->first()) {
                $transaction = DB::table('point_transactions')->insertGetId([
                    'program_member_id' => $member->id,
                    'point_rule_id' => $rule->id,
                    'event_type' => 'daily_checkin',
                    'points_delta' => $rule->points,
                    'ranking_eligible' => $rule->ranking_eligible,
                    'ranking_date' => $date,
                    'idempotency_key' => "daily-checkin:{$id}",
                    'created_at' => $checkedAt,
                    'snapshot_json' => json_encode(['rule_public_id' => $rule->public_id, 'event' => 'daily_checkin',
                        'points' => (int) $rule->points, 'ranking_eligible' => (bool) $rule->ranking_eligible], JSON_THROW_ON_ERROR),
                ]);
                AuditLog::record(null, 'point_transaction.credited', 'point_transaction', $transaction,
                    'Daily check-in point rule.', [], ['checkin_id' => $id, 'points_delta' => $rule->points]);
            }

            return response()->json(['data' => ['id' => $publicId, 'checkin_date' => $date]], 201);
        }, 3);
    }
}
