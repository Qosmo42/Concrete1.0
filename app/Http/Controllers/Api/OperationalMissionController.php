<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Program;
use App\Models\ProgramMember;
use App\Support\AuditLog;
use App\Support\AutomaticMissionAssignment;
use App\Support\PointReversal;
use App\Support\PointRules;
use App\Support\PublicId;
use Carbon\CarbonImmutable;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

class OperationalMissionController extends Controller
{
    /**
     * A published mission is overdue once its assignment window has closed and no assignee can
     * still submit (every open assignment is past its personal due date = assigned_at + duration).
     */
    private const OVERDUE_SQL = "(missions.status = 'published' AND COALESCE(COALESCE(missions.assignment_end_at, missions.deadline_at) < ?, 0)
        AND NOT EXISTS (SELECT 1 FROM mission_assignments oa WHERE oa.mission_id = missions.id
            AND oa.status IN ('to_do', 'revision') AND oa.due_at >= ?))";

    public function index(Request $request): JsonResponse
    {
        $filters = $request->validate([
            'program_id' => ['bail', 'sometimes', 'string', PublicId::RULE, 'exists:programs,public_id'],
            'status' => ['sometimes', 'in:draft,published,paused,overdue'],
            'mission' => ['sometimes', 'uuid'],
            'q' => ['sometimes', 'nullable', 'string', 'max:255'],
            'sort' => ['sometimes', 'in:title,deadline_at,publish_at'],
            'direction' => ['sometimes', 'in:asc,desc'],
        ]);
        $now = now();
        $query = $this->missions()->where('missions.status', '<>', 'archived')
            ->when(isset($filters['program_id']), fn (Builder $query) => $query->where('programs.public_id', $filters['program_id']))
            ->when(trim((string) ($filters['q'] ?? '')) !== '', fn (Builder $query) => $query->where('missions.title', 'like',
                '%'.addcslashes(trim($filters['q']), '%_\\').'%'));
        $overdue = self::OVERDUE_SQL;
        $summary = $this->missionBase($filters)->selectRaw("COALESCE(SUM(CASE WHEN missions.status = 'draft' THEN 1 ELSE 0 END), 0) as draft,
            COALESCE(SUM(CASE WHEN missions.status = 'published' AND NOT ($overdue) THEN 1 ELSE 0 END), 0) as published,
            COALESCE(SUM(CASE WHEN missions.status = 'paused' THEN 1 ELSE 0 END), 0) as paused,
            COALESCE(SUM(CASE WHEN $overdue THEN 1 ELSE 0 END), 0) as overdue", [$now, $now, $now, $now])->first();
        $status = $filters['status'] ?? null;
        $query->when($filters['mission'] ?? null, fn (Builder $q, $id) => $q->where('missions.public_id', $id))
            ->when($status === 'draft', fn (Builder $q) => $q->where('missions.status', 'draft'))
            ->when($status === 'published', fn (Builder $q) => $q->where('missions.status', 'published')->whereRaw("NOT ($overdue)", [$now, $now]))
            ->when($status === 'paused', fn (Builder $q) => $q->where('missions.status', 'paused'))
            ->when($status === 'overdue', fn (Builder $q) => $q->whereRaw($overdue, [$now, $now]))
            ->when($status === null && ! isset($filters['mission']), fn (Builder $q) => $q->where(fn (Builder $inner) => $inner->where('missions.status', 'draft')
                ->orWhere('missions.status', 'paused')
                ->orWhere(fn (Builder $live) => $live->where('missions.status', 'published')->whereRaw("NOT ($overdue)", [$now, $now]))));
        $direction = $filters['direction'] ?? 'desc';
        if (isset($filters['sort'])) {
            $query->orderBy('missions.'.$filters['sort'], $direction);
        }
        $missions = $query->orderByDesc('missions.id')->simplePaginate(15)->withQueryString()
            ->through(fn (object $mission) => $this->missionData($mission));

        return response()->json($missions->toArray() + ['counts' => [
            'draft' => (int) $summary->draft, 'published' => (int) $summary->published,
            'paused' => (int) $summary->paused, 'overdue' => (int) $summary->overdue]],
            200, ['Cache-Control' => 'no-store']);
    }

    private function missionBase(array $filters): Builder
    {
        return DB::table('missions')->join('programs', 'programs.id', '=', 'missions.program_id')
            ->when(isset($filters['program_id']), fn (Builder $query) => $query->where('programs.public_id', $filters['program_id']))
            ->where('missions.status', '<>', 'archived');
    }

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate(['program_id' => ['bail', 'required', 'string', PublicId::RULE, 'exists:programs,public_id']]);
        $program = Program::query()->where('public_id', $data['program_id'])->firstOrFail();
        $values = $this->values($request);
        abort_if($values['status'] === 'published' && $program->status !== 'active', 409);
        abort_if($values['status'] === 'published' && $values['assignment_end_at']?->isPast(), 422,
            'Assignment End Date has passed.');
        if ($values['parent_mission_id'] !== null) {
            abort_unless(DB::table('missions')->where('id', $values['parent_mission_id'])->where('program_id', $program->id)->exists(), 422);
        }
        $id = DB::transaction(function () use ($request, $program, $values): int {
            $id = DB::table('missions')->insertGetId(['program_id' => $program->id, 'created_at' => now()] + $values);
            if ($values['status'] === 'published') {
                AutomaticMissionAssignment::forMission(DB::table('missions')->where('id', $id)->first(), $request->user()->id);
            }
            AuditLog::record($request->user()->id, 'mission.created', 'mission', $id, 'Operational mission creation.', [],
                ['status' => $values['status'], 'point_event' => $values['point_event'], 'point_value' => $values['point_value']]);

            return $id;
        }, 3);

        return response()->json(['data' => $this->missionData($this->missions()->where('missions.id', $id)->first())], 201);
    }

    public function update(Request $request, string $mission): JsonResponse
    {
        $record = DB::transaction(function () use ($request, $mission) {
            $record = DB::table('missions')->where('public_id', $mission)->lockForUpdate()->first();
            abort_if($record === null, 404);
            $values = $this->values($request, $record);
            if ($values['parent_mission_id'] !== null) {
                abort_unless(DB::table('missions')->where('id', $values['parent_mission_id'])->where('program_id', $record->program_id)->exists(), 422);
            }
            abort_unless(in_array($values['status'], ['draft', 'published', 'archived'], true), 422);
            abort_if($record->status === 'archived' && $values['status'] !== 'archived', 409);
            abort_if($record->status === 'published' && $values['status'] === 'draft', 409);
            abort_if($record->status !== 'published' && $values['status'] === 'published'
                && $values['assignment_end_at']?->isPast(), 422, 'Assignment End Date has passed.');
            abort_if($record->status !== 'published' && $values['status'] === 'published'
                && DB::table('programs')->where('id', $record->program_id)->where('status', 'active')->doesntExist(), 409);
            abort_if($record->status === 'published' && $record->mission_duration_days !== null
                && ((int) $values['mission_duration_days'] !== (int) $record->mission_duration_days
                    || $values['publish_at']->toDateTimeString() !== $record->publish_at), 409);
            abort_if(DB::table('mission_assignments')->where('mission_id', $record->id)->exists()
                && ($values['type'] !== $record->type || $values['point_event'] !== $record->point_event
                    || $values['parent_mission_id'] !== $record->parent_mission_id), 409);
            DB::table('missions')->where('id', $record->id)->update($values);
            if ($record->status !== 'published' && $values['status'] === 'published') {
                AutomaticMissionAssignment::forMission(DB::table('missions')->where('id', $record->id)->first(), $request->user()->id);
            }
            AuditLog::record($request->user()->id, 'mission.updated', 'mission', $record->id,
                'Operational mission update.', ['status' => $record->status, 'point_value' => $record->point_value],
                ['status' => $values['status'], 'point_value' => $values['point_value']]);

            return $record;
        }, 3);

        return response()->json(['data' => $this->missionData($this->missions()->where('missions.id', $record->id)->first())]);
    }

    public function destroy(Request $request, string $mission): Response
    {
        DB::transaction(function () use ($request, $mission): void {
            $record = DB::table('missions')->where('public_id', $mission)->lockForUpdate()->first();
            abort_if($record === null, 404);
            if ($record->status === 'archived') {
                return;
            }
            // Soft delete: assignments, submissions, and point credits stay intact for history.
            DB::table('missions')->where('id', $record->id)->update(['status' => 'archived', 'updated_at' => now()]);
            AuditLog::record($request->user()->id, 'mission.archived', 'mission', $record->id,
                'Operational mission deletion (archived).', ['status' => $record->status, 'title' => $record->title], ['status' => 'archived']);
        }, 3);

        return response()->noContent();
    }

    /**
     * A reversible pause: unlike destroy(), this keeps the mission published-equivalent so it can
     * resume later. Pausing blocks new submissions (MissionSubmissionController) without touching
     * existing assignments, submissions, or point credits.
     */
    public function activation(Request $request, string $mission): Response
    {
        $data = $request->validate(['action' => ['required', 'in:pause,resume']]);
        DB::transaction(function () use ($request, $mission, $data): void {
            $record = DB::table('missions')->where('public_id', $mission)->lockForUpdate()->first();
            abort_if($record === null, 404);
            abort_if($data['action'] === 'pause' && $record->status !== 'published', 409, 'Only a published mission can be deactivated.');
            abort_if($data['action'] === 'resume' && $record->status !== 'paused', 409, 'This mission is not deactivated.');
            $target = $data['action'] === 'pause' ? 'paused' : 'published';
            if ($data['action'] === 'resume') {
                abort_if(DB::table('programs')->where('id', $record->program_id)->where('status', 'active')->doesntExist(), 409);
            }
            DB::table('missions')->where('id', $record->id)->update(['status' => $target, 'updated_at' => now()]);
            if ($target === 'published') {
                AutomaticMissionAssignment::forMission(DB::table('missions')->where('id', $record->id)->first(), $request->user()->id);
            }
            AuditLog::record($request->user()->id, 'mission.'.$data['action'].'d', 'mission', $record->id,
                $data['action'] === 'pause' ? 'Mission deactivated by admin.' : 'Mission reactivated by admin.',
                ['status' => $record->status], ['status' => $target]);
        }, 3);

        return response()->noContent();
    }

    public function assignments(string $mission): JsonResponse
    {
        $record = DB::table('missions')->where('public_id', $mission)->first();
        abort_if($record === null, 404);
        return response()->json(DB::table('mission_assignments as a')
            ->join('program_members as pm', 'pm.id', '=', 'a.program_member_id')
            ->join('users as u', 'u.id', '=', 'pm.user_id')
            ->where('a.mission_id', $record->id)->where('u.role', 'member')
            ->orderBy('a.id')->simplePaginate(25, ['a.public_id as id', 'pm.public_id as program_member_id',
                'u.name', 'a.status', 'a.assigned_at', 'a.due_at']), 200, ['Cache-Control' => 'no-store']);
    }

    private function values(Request $request, ?object $existingMission = null): array
    {
        $existingEvidence = $existingMission ? json_decode($existingMission->evidence_requirements_json, true, flags: JSON_THROW_ON_ERROR) : [];
        $data = $request->validate([
            'title' => ['required', 'string', 'max:255'],
            'type' => ['required', Rule::in(array_unique(['story', 'reels', 'tiktok', ...($existingMission ? [$existingMission->type] : [])]))],
            'brief' => ['required', 'string', 'max:65535'],
            'publish_at' => ['required', 'date_format:Y-m-d\TH:i:sP', 'after_or_equal:1970-01-01T00:00:01Z', 'before_or_equal:2038-01-19T03:14:07Z'],
            'assignment_end_at' => ['nullable', 'date_format:Y-m-d\TH:i:sP', 'after:publish_at', 'before_or_equal:2038-01-19T03:14:07Z'],
            'mission_duration_days' => ['required', 'integer', 'between:1,365'],
            'point_value' => ['sometimes', 'integer', 'between:0,1000000'],
            'status' => ['required', Rule::in($existingMission ? ['draft', 'published', 'archived'] : ['draft', 'published'])],
            'parent_mission_id' => ['nullable', 'string', PublicId::RULE],
            'evidence.mode' => ['required', Rule::in(['link', 'screenshot', 'both', 'either', 'none'])],
            'evidence.deliverables' => ['sometimes', 'array', 'max:50'],
            'evidence.deliverables.*' => ['required', 'string', 'max:1000'],
            'evidence.late_submission_allowed' => ['required', 'boolean'],
            'evidence.late_revision_allowed' => ['required', 'boolean'],
        ]);

        $dynamicPoints = $existingMission === null || $existingMission->status === 'draft' || PointRules::dynamicMission($existingMission);
        $event = $dynamicPoints ? PointRules::missionEvent($data['type']) : $existingMission->point_event;
        $points = $dynamicPoints ? PointRules::snapshot($event)['points'] : (int) $existingMission->point_value;
        abort_if(isset($data['point_value']) && (int) $data['point_value'] !== $points, 422);
        $data['point_value'] = $points;
        abort_if($data['status'] === 'published' && $data['evidence']['mode'] === 'none', 422,
            'Published missions require at least one evidence type.');
        $data['point_event'] = $event;
        $data['parent_mission_id'] = isset($data['parent_mission_id'])
            ? DB::table('missions')->where('public_id', $data['parent_mission_id'])->value('id') : null;
        if ($event === 'content_insights') {
            $parent = DB::table('missions')->where('id', $data['parent_mission_id'])->first();
            abort_unless($parent && in_array($parent->point_event, ['instagram_story', 'instagram_reels', 'tiktok', 'instagram_reels_tiktok'], true), 422);
        }

        $data['publish_at'] = CarbonImmutable::parse($data['publish_at'])->utc();
        $data['assignment_end_at'] = isset($data['assignment_end_at']) ? CarbonImmutable::parse($data['assignment_end_at'])->utc() : null;
        abort_if($data['status'] === 'published' && $data['publish_at']->isFuture(), 422,
            'Publish Date must be reached before publishing.');
        $data['deadline_at'] = $data['assignment_end_at']?->addDays((int) $data['mission_duration_days']);
        abort_if($data['deadline_at']?->gt(CarbonImmutable::parse('2038-01-19T03:14:07Z')), 422);
        $data['evidence_requirements_json'] = json_encode([
            ...($dynamicPoints ? ['point_policy' => 'current_rule']
                : array_intersect_key($existingEvidence, ['fixed_approved_points' => true])),
            'deliverables' => $data['evidence']['deliverables'] ?? $existingEvidence['deliverables'] ?? [],
            'mode' => $data['evidence']['mode'],
            'late_submission_allowed' => (bool) $data['evidence']['late_submission_allowed'],
            'late_revision_allowed' => (bool) $data['evidence']['late_revision_allowed'],
        ], JSON_THROW_ON_ERROR);
        $data['updated_at'] = now();
        unset($data['evidence']);

        return $data;
    }

    public function cancel(Request $request, string $assignment): Response
    {
        $data = $request->validate(['reason' => ['required', 'string', 'max:1000']]);
        DB::transaction(function () use ($request, $assignment, $data): void {
            $lookup = DB::table('mission_assignments')->where('public_id', $assignment)->first();
            abort_unless($lookup, 404);
            $member = ProgramMember::query()->forKol()->whereKey($lookup->program_member_id)->lockForUpdate()->firstOrFail();
            $record = DB::table('mission_assignments')->where('id', $lookup->id)->lockForUpdate()->first();
            if ($record->status === 'cancelled') {
                return;
            }
            $credit = DB::table('point_transactions')->where('idempotency_key', 'mission-approved:'.$record->id)->first();
            if ($credit && $credit->points_delta > 0) {
                PointReversal::reverse($member, $credit->public_id, $data['reason'], $request->user()->id);
            }
            DB::table('mission_assignments')->where('id', $record->id)->update(['status' => 'cancelled']);
            DB::table('mission_submissions')->where('mission_assignment_id', $record->id)->where('status', 'submitted')->update(['status' => 'cancelled']);
            AuditLog::record($request->user()->id, 'mission_assignment.cancelled', 'mission_assignment', $record->id,
                $data['reason'], ['status' => $record->status], ['status' => 'cancelled']);
            foreach (DB::table('mission_assignments as a')->join('missions as m', 'm.id', '=', 'a.mission_id')
                ->where('a.program_member_id', $member->id)->where('m.parent_mission_id', $record->mission_id)
                ->where('a.status', '<>', 'cancelled')->select('a.id', 'a.status')->orderBy('a.id')->lockForUpdate()->get() as $child) {
                $credit = DB::table('point_transactions')->where('idempotency_key', 'mission-approved:'.$child->id)->first();
                if ($credit && $credit->points_delta > 0) {
                    PointReversal::reverse($member, $credit->public_id, $data['reason'], $request->user()->id);
                }
                DB::table('mission_assignments')->where('id', $child->id)->update(['status' => 'cancelled']);
                DB::table('mission_submissions')->where('mission_assignment_id', $child->id)->where('status', 'submitted')->update(['status' => 'cancelled']);
                AuditLog::record($request->user()->id, 'mission_assignment.cancelled', 'mission_assignment', $child->id,
                    'Parent content was cancelled: '.$data['reason'], ['status' => $child->status], ['status' => 'cancelled']);
            }
        }, 3);

        return response()->noContent();
    }

    private function missionData(object $mission): array
    {
        $mission->point_value = PointRules::missionPoints($mission);
        return [
            'id' => $mission->public_id,
            'program_id' => $mission->program_public_id,
            'parent_mission_id' => $mission->parent_public_id,
            'recipient_count' => (int) $mission->recipient_count,
            'submitted_count' => (int) $mission->submitted_count,
            'overdue' => (bool) $mission->is_overdue,
            'evidence' => json_decode($mission->evidence_requirements_json, true, flags: JSON_THROW_ON_ERROR),
        ] + array_intersect_key((array) $mission, array_flip(['title', 'type', 'brief', 'deadline_at',
            'publish_at', 'assignment_end_at', 'mission_duration_days',
            'point_value', 'status', 'created_at', 'updated_at']));
    }

    private function missions(): Builder
    {
        $query = DB::table('missions')->join('programs', 'programs.id', '=', 'missions.program_id')
            ->leftJoin('missions as parents', 'parents.id', '=', 'missions.parent_mission_id')
            ->select(['missions.id', 'missions.public_id', 'programs.public_id as program_public_id', 'missions.title',
                'parents.public_id as parent_public_id',
                'missions.type', 'missions.brief', 'missions.deadline_at', 'missions.point_value',
                'missions.publish_at', 'missions.assignment_end_at', 'missions.mission_duration_days',
                'missions.status', 'missions.evidence_requirements_json', 'missions.created_at', 'missions.updated_at']);

        $query->selectRaw('(CASE WHEN '.self::OVERDUE_SQL.' THEN 1 ELSE 0 END) as is_overdue', [now(), now()])
            ->selectSub(DB::table('mission_assignments as ra')->whereColumn('ra.mission_id', 'missions.id')->selectRaw('COUNT(*)'), 'recipient_count')
            ->selectSub(DB::table('mission_assignments as sa')->whereColumn('sa.mission_id', 'missions.id')
                ->whereExists(fn (Builder $sub) => $sub->selectRaw('1')->from('mission_submissions as s')->whereColumn('s.mission_assignment_id', 'sa.id'))
                ->selectRaw('COUNT(*)'), 'submitted_count');

        return PointRules::withMissionPoints($query, 'missions');
    }
}
