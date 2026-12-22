<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\ProgramMember;
use App\Support\AuditLog;
use App\Support\AutomaticMissionAssignment;
use App\Support\InAppNotification;
use App\Support\PointRules;
use App\Support\PrivateMedia;
use Carbon\CarbonImmutable;
use Illuminate\Database\Query\Builder;
use Illuminate\Database\Query\JoinClause;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\URL;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\StreamedResponse;
use Throwable;

class MissionSubmissionController extends Controller
{
    public function memberIndex(Request $request, string $membership): JsonResponse
    {
        $member = $request->user()->accessibleMembership($membership);
        $pagination = $request->validate(['page' => ['sometimes', 'integer', 'min:1'],
            'per_page' => ['sometimes', 'integer', 'between:1,50']]);
        $filters = $request->validate(['status' => ['sometimes', 'in:to_do,submitted,rejected,approved,overdue'], 'q' => ['sometimes', 'nullable', 'string', 'max:100'], 'type' => ['sometimes', 'nullable', 'in:tiktok,reels,story']]);
        $tab = $filters['status'] ?? null;
        $search = trim((string) ($filters['q'] ?? ''));
        // Legacy mission types stay reachable through the filter of their platform.
        $types = ['tiktok' => ['tiktok', 'instagram_reels_tiktok'], 'reels' => ['reels', 'instagram_reels', 'instagram_reels_tiktok'], 'story' => ['story', 'instagram_story']][$filters['type'] ?? ''] ?? null;
        $now = now();
        $base = fn () => $this->assignments()->where('a.program_member_id', $member->id)
            ->where(fn (Builder $query) => $query->where('m.status', '<>', 'archived')->orWhereNotIn('a.status', ['to_do', 'revision']));
        $overdue = fn (Builder $query) => $query->whereIn('a.status', ['to_do', 'revision'])->where('a.due_at', '<', $now);
        $counts = DB::query()->fromSub((clone $base())->reorder()->select(['a.status', 'a.due_at']), 'x')
            ->selectRaw("COUNT(*) as total,
                COALESCE(SUM(CASE WHEN x.status IN ('to_do','revision') AND x.due_at < ? THEN 1 ELSE 0 END), 0) as overdue", [$now])
            ->selectRaw("COALESCE(SUM(CASE WHEN x.status IN ('to_do','revision') AND x.due_at >= ? THEN 1 ELSE 0 END), 0) as to_do,
                COALESCE(SUM(CASE WHEN x.status = 'submitted' THEN 1 ELSE 0 END), 0) as submitted,
                COALESCE(SUM(CASE WHEN x.status = 'rejected' THEN 1 ELSE 0 END), 0) as rejected,
                COALESCE(SUM(CASE WHEN x.status = 'approved' THEN 1 ELSE 0 END), 0) as approved", [$now])->first();
        // Search narrows the list only; the status counts above stay for the whole membership.
        $query = $base()->when($types !== null, fn (Builder $query) => $query->whereIn('m.type', $types))
            ->when($search !== '', fn (Builder $query) => $query->where('m.title', 'like', '%'.addcslashes($search, '%_\\').'%'))
            ->when($tab === 'overdue', $overdue)
            ->when($tab !== null && $tab !== 'overdue', fn (Builder $query) => $query
                ->when($tab === 'to_do', fn (Builder $inner) => $inner->whereIn('a.status', ['to_do', 'revision'])->where('a.due_at', '>=', $now),
                    fn (Builder $inner) => $inner->where('a.status', $tab)))
            ->when($tab === null, fn (Builder $query) => $query->whereNot(fn (Builder $inner) => $overdue($inner)));
        $assignments = $query->orderBy('a.due_at')->orderBy('a.id')->simplePaginate($pagination['per_page'] ?? 15)->withQueryString()
            ->through(fn (object $record) => $this->assignmentData($record));
        $counts = ['all' => (int) $counts->total - (int) $counts->overdue, 'to_do' => (int) $counts->to_do, 'submitted' => (int) $counts->submitted,
            'rejected' => (int) $counts->rejected, 'approved' => (int) $counts->approved, 'overdue' => (int) $counts->overdue];

        return response()->json($assignments->toArray() + ['counts' => $counts], 200, ['Cache-Control' => 'no-store']);
    }

    public function memberShow(Request $request, string $membership, string $assignment): JsonResponse
    {
        $member = $request->user()->accessibleMembership($membership);

        return $this->show($request, $assignment, $member);
    }

    public function adminIndex(Request $request): JsonResponse
    {
        $filters = $request->validate([
            'status' => ['sometimes', 'required', 'in:submitted,approved,rejected'],
            'type' => ['sometimes', 'required', 'in:reels,instagram_story,tiktok'],
            'page' => ['sometimes', 'integer', 'min:1'],
            'per_page' => ['sometimes', 'integer', 'between:1,50'],
        ]);
        $assignments = $this->assignments(summary: true)->where('a.status', $filters['status'] ?? 'submitted')
            ->when(isset($filters['type']), fn (Builder $query) => $query->whereIn('m.type',
                $filters['type'] === 'instagram_story' ? ['story', 'instagram_story'] : [$filters['type']]))
            ->join('mission_submissions as latest', function (JoinClause $join): void {
                $join->on('latest.mission_assignment_id', '=', 'a.id')
                    ->where('latest.version', '=', DB::table('mission_submissions as versions')->selectRaw('MAX(versions.version)')
                        ->whereColumn('versions.mission_assignment_id', 'a.id'));
            })
            ->addSelect('latest.version as submission_version', 'latest.submitted_at')
            ->orderBy('a.due_at')->orderBy('a.id')->simplePaginate($filters['per_page'] ?? 20)->withQueryString()
            ->through(fn (object $record) => ['id' => $record->public_id, 'member_name' => $record->member_name,
                'title' => $record->title, 'type' => $record->type, 'status' => $record->status, 'due_at' => $record->due_at,
                'submission_version' => (int) $record->submission_version, 'submitted_at' => $record->submitted_at]);

        return response()->json($assignments, 200, ['Cache-Control' => 'no-store']);
    }

    // Lightweight count for the admin sidebar's Submission Review badge, across every program.
    public function pendingCount(): JsonResponse
    {
        return response()->json(['data' => ['pending' => $this->assignments(summary: true)->where('a.status', 'submitted')->count()]],
            200, ['Cache-Control' => 'no-store']);
    }

    public function adminShow(Request $request, string $assignment): JsonResponse
    {
        return $this->show($request, $assignment, null);
    }

    public function store(Request $request, string $membership, string $assignment): JsonResponse
    {
        $member = $request->user()->accessibleMembership($membership);
        $assets = [];
        $disk = Storage::disk('local');

        try {
            $record = $this->assignments($member->id)->where('a.public_id', $assignment)->first();
            $evidence = $this->submissionEvidence($member, $record);
            $multiple = is_array($request->file('screenshot')) || is_array($request->input('screenshot'));
            $required = in_array($evidence['mode'], ['screenshot', 'both'], true) ? 'required' : 'nullable';
            $rules = [
                'content_url' => [in_array($evidence['mode'], ['link', 'both'], true) ? 'required' : 'nullable', 'url:http,https', 'max:2048'],
                'screenshot' => [$required, ...($multiple ? ['array', 'min:1', 'max:'.PrivateMedia::SCREENSHOT_MAX_FILES] : PrivateMedia::validationRules('submission'))],
            ];
            if ($multiple) $rules['screenshot.*'] = ['required', ...PrivateMedia::validationRules('submission')];
            $data = $request->validate($rules, [
                'screenshot.required' => 'Unggah minimal satu screenshot.',
                'screenshot.uploaded' => 'Screenshot gagal diunggah. Periksa ukuran file dan coba kembali.',
                'screenshot.*.uploaded' => 'Screenshot gagal diunggah. Periksa ukuran file dan coba kembali.',
                'screenshot.array' => 'Pilih screenshot yang valid.',
                'screenshot.max' => $multiple ? 'Maksimal 3 screenshot per submission.' : 'Ukuran screenshot maksimal 5 MB.',
                'screenshot.*.max' => 'Ukuran setiap screenshot maksimal 5 MB.',
                'screenshot.mimetypes' => 'Screenshot harus berupa JPG, JPEG, PNG, atau WebP.',
                'screenshot.*.mimetypes' => 'Screenshot harus berupa JPG, JPEG, PNG, atau WebP.',
                'screenshot.image' => 'File screenshot bukan gambar yang valid.',
                'screenshot.*.image' => 'File screenshot bukan gambar yang valid.',
            ]);
            $screenshots = isset($data['screenshot']) ? ($multiple ? $data['screenshot'] : [$data['screenshot']]) : [];
            if ($evidence['mode'] === 'either' && empty($data['content_url']) && $screenshots === []) {
                throw ValidationException::withMessages(['content_url' => ['Masukkan link konten atau unggah screenshot.']]);
            }
            foreach ($screenshots as $index => $screenshot) {
                $assets[] = PrivateMedia::storeScreenshot($screenshot, $multiple ? 'screenshot.'.$index : 'screenshot');
            }
            return DB::transaction(function () use ($request, $assignment, $member, $data, $assets, $evidence): JsonResponse {
                $member = ProgramMember::query()->whereKey($member->id)->accessible()->lockForUpdate()->firstOrFail();
                $record = $this->assignments($member->id)->where('a.public_id', $assignment)->lockForUpdate()->first();
                abort_unless($this->submissionEvidence($member, $record) === $evidence, 409,
                    'Mission evidence requirements changed. Reload before submitting.');

                $submissions = DB::table('mission_submissions')->where('mission_assignment_id', $record->id);
                $version = (int) $submissions->max('version') + 1;
                $publicId = (string) Str::uuid();
                $id = $submissions->insertGetId([
                    'public_id' => $publicId,
                    'mission_assignment_id' => $record->id,
                    'version' => $version,
                    'content_url' => $data['content_url'] ?? null,
                    'status' => 'submitted',
                    'submitted_at' => now(),
                ]);

                foreach ($assets as $asset) {
                    DB::table('submission_assets')->insert($asset + [
                        'submission_id' => $id,
                        'asset_type' => 'screenshot',
                    ]);
                }

                DB::table('mission_assignments')->where('id', $record->id)->update(['status' => 'submitted']);
                AuditLog::record($request->user()->id, 'mission_submission.submitted', 'mission_submission', $id,
                    'Member submitted evidence.', [], ['version' => $version]);

                return response()->json(['data' => ['id' => $publicId, 'version' => $version, 'status' => 'submitted']], 201);
            });
        } catch (Throwable $exception) {
            if ($assets !== []) $disk->delete(array_column($assets, 'private_file_key'));

            throw $exception;
        }
    }

    private function submissionEvidence(ProgramMember $member, ?object $record): array
    {
        abort_if($record === null, 404);
        abort_unless($member->status === 'active' && in_array($record->status, ['to_do', 'revision'], true),
            409, 'The assignment does not accept a submission.');
        $evidence = json_decode($record->evidence_requirements_json, true, flags: JSON_THROW_ON_ERROR);
        abort_unless(in_array($evidence['mode'] ?? null, ['link', 'screenshot', 'both', 'either', 'none'], true),
            503, 'The mission evidence policy is unavailable.');
        abort_if($record->mission_status === 'archived', 409, 'The mission has been deleted.');
        abort_if($record->mission_status === 'paused', 409, 'The mission has been temporarily deactivated.');
        abort_if(CarbonImmutable::parse($record->due_at, 'UTC')->isPast(), 409, 'The submission deadline has passed.');

        return $evidence;
    }

    public function review(Request $request, string $assignment, string $submission): Response
    {
        $data = $request->validate([
            'decision' => ['required', 'in:approved,revision,rejected'],
            'comment' => ['required', 'string', 'max:1000'],
        ]);

        DB::transaction(function () use ($request, $data, $assignment, $submission): void {
            $lookup = DB::table('mission_assignments')->where('public_id', $assignment)->first();
            abort_unless($lookup, 404);
            $member = ProgramMember::query()->forKol()->whereKey($lookup->program_member_id)->lockForUpdate()->firstOrFail();
            abort_unless($member->status === 'active' && $member->user->status === 'active', 409);
            $record = $this->assignments()->where('a.public_id', $assignment)->lockForUpdate()->first();
            abort_if($record === null, 404);
            $versions = DB::table('mission_submissions')->where('mission_assignment_id', $record->id);
            $selected = (clone $versions)->where('public_id', $submission)->first();
            abort_if($selected === null, 404);
            abort_unless($record->status === 'submitted' && $selected->status === 'submitted'
                && (int) $selected->version === (int) $versions->max('version'), 409, 'Only the current submission can be reviewed.');

            $decision = $data['decision'];
            $actor = $request->user()->id;
            $points = (int) $record->point_value;

            if ($record->point_event !== null && $decision === 'approved') {
                $snapshot = $record->point_snapshot_json ? json_decode($record->point_snapshot_json, true, flags: JSON_THROW_ON_ERROR)
                    : PointRules::snapshot($record->point_event);
                $points = $snapshot['points'];
                if ($record->point_event === 'content_insights') {
                    abort_unless(PointRules::qualifyingParent($record->parent_mission_id, $record->program_member_id), 409);
                }
                if ($record->point_event === 'weekly_reflection') {
                    $start = CarbonImmutable::today($record->timezone)->startOfWeek()->toDateString();
                    abort_if(DB::table('point_transactions')->where('program_member_id', $record->program_member_id)
                        ->where('event_type', 'weekly_reflection')->whereBetween('ranking_date', [$start, CarbonImmutable::parse($start)->addDays(6)->toDateString()])
                        ->whereNotExists(fn ($q) => $q->selectRaw('1')->from('point_transactions as reversals')
                            ->whereColumn('reversals.reversal_of_id', 'point_transactions.id'))->exists(), 409);
                }
                PointRules::credit($record->program_member_id, $snapshot, 'mission-approved:'.$record->id,
                    CarbonImmutable::today($record->timezone)->toDateString(), $actor);
                DB::table('mission_assignments')->where('id', $record->id)
                    ->update(['point_snapshot_json' => json_encode($snapshot, JSON_THROW_ON_ERROR)]);
            }

            if ($record->point_event === null && $decision === 'approved' && $points > 0) {
                abort_unless(in_array($record->type, ['story', 'reels', 'tiktok', 'reflection', 'weekly_reflection',
                    'healthy_habit_challenge', 'instagram_story', 'instagram_reels_tiktok', 'content_insights'], true), 409);
                $ranking = config('hai.mission_ranking_eligible');
                abort_unless(config('hai.operational_mission_points_enabled') === true && is_bool($ranking),
                    503, 'The mission point policy is unavailable.');
                $credit = DB::table('point_transactions')->insertGetId([
                    'program_member_id' => $record->program_member_id,
                    'event_type' => 'mission_approved',
                    'points_delta' => $points,
                    'ranking_eligible' => $ranking,
                    'ranking_date' => CarbonImmutable::today($record->timezone)->toDateString(),
                    'idempotency_key' => "mission-approved:{$record->id}",
                    'created_at' => now(),
                    'snapshot_json' => json_encode(['event' => 'mission_approved', 'points' => $points,
                        'ranking_eligible' => $ranking, 'legacy_assignment' => true], JSON_THROW_ON_ERROR),
                ]);
                AuditLog::record($actor, 'point_transaction.credited', 'point_transaction', $credit, $data['comment'], [],
                    ['mission_assignment_id' => $record->id, 'points_delta' => $points]);
            }

            DB::table('mission_assignments')->where('id', $record->id)->update(['status' => $decision]);
            DB::table('mission_submissions')->where('id', $selected->id)->update(['status' => $decision]);
            DB::table('submission_reviews')->insert([
                'submission_id' => $selected->id,
                'reviewer_id' => $actor,
                'decision' => $decision,
                'comment' => $data['comment'],
                'reviewed_at' => now(),
            ]);
            AuditLog::record($actor, "mission_submission.{$decision}", 'mission_submission', $selected->id, $data['comment'],
                ['status' => 'submitted'], ['status' => $decision]);
            if (in_array($decision, ['approved', 'revision', 'rejected'], true)) {
                InAppNotification::send($record->program_member_id, 'mission_status', 'mission:'.$selected->public_id.':'.$decision,
                    ['resource_id' => $record->public_id, 'status' => $decision]);
            }
            if ($decision === 'approved') {
                AutomaticMissionAssignment::forMember($member, $actor, $lookup->mission_id);
            }
        });

        return response()->noContent();
    }

    public function memberDownload(Request $request, string $membership, string $assignment, string $asset): StreamedResponse
    {
        $member = $request->user()->accessibleMembership($membership);

        return $this->download($assignment, $asset, $member->id);
    }

    public function adminDownload(string $assignment, string $asset): StreamedResponse
    {
        return $this->download($assignment, $asset, null);
    }

    private function assignments(?int $membership = null, bool $summary = false): Builder
    {
        $query = DB::table('mission_assignments as a')->join('missions as m', 'm.id', '=', 'a.mission_id')
            ->join('program_members as pm', 'pm.id', '=', 'a.program_member_id')
            ->join('users as u', 'u.id', '=', 'pm.user_id')
            ->join('programs as p', 'p.id', '=', 'm.program_id')
            ->whereColumn('pm.program_id', 'm.program_id')
            ->whereIn('m.status', ['published', 'paused', 'archived'])
            ->when($membership !== null, fn (Builder $query) => $query->where('a.program_member_id', $membership));
        if ($summary) {
            return $query->select(['a.public_id', 'a.status', 'a.due_at', 'u.name as member_name', 'm.title', 'm.type']);
        }
        $query->select(['a.id', 'a.public_id', 'a.program_member_id', 'a.status', 'a.assigned_at', 'a.due_at',
                'pm.public_id as member_public_id', 'm.public_id as mission_public_id', 'p.public_id as program_public_id',
                'u.name as member_name', 'p.timezone', 'm.title', 'm.brief', 'm.type', 'm.point_value', 'm.evidence_requirements_json',
                'm.point_event', 'm.parent_mission_id', 'a.point_snapshot_json', 'm.status as mission_status']);

        return PointRules::withMissionPoints($query, 'm');
    }

    private function show(Request $request, string $assignment, ?ProgramMember $membership): JsonResponse
    {
        $pagination = $request->validate(['history_page' => ['sometimes', 'integer', 'min:1'],
            'per_page' => ['sometimes', 'integer', 'between:1,50']]);
        $record = $this->assignments($membership?->id)->where('a.public_id', $assignment)->first();
        abort_if($record === null, 404);
        $query = DB::table('mission_submissions')->where('mission_assignment_id', $record->id)->orderByDesc('version');
        $columns = ['id', 'public_id', 'version', 'content_url', 'status', 'submitted_at'];
        $history = (clone $query)->simplePaginate($pagination['per_page'] ?? 20, $columns, 'history_page')->withQueryString();
        $versions = collect($history->items());
        $latest = $history->currentPage() === 1 ? $versions->first() : (clone $query)->first($columns);
        $loaded = $versions->keyBy('id');
        if ($latest) $loaded->put($latest->id, $latest);
        $versionIds = $loaded->keys()->all();
        $reviews = DB::table('submission_reviews')->whereIn('submission_id', $versionIds)
            ->orderBy('id')->get(['submission_id', 'decision', 'comment', 'reviewed_at'])->groupBy('submission_id');
        $assets = DB::table('submission_assets')->whereIn('submission_id', $versionIds)
            ->orderBy('id')->get(['public_id', 'submission_id', 'asset_type'])->groupBy('submission_id');

        foreach ($loaded as $version) {
            $internalId = $version->id;
            $version->id = $version->public_id;
            unset($version->public_id);
            $version->reviews = collect($reviews->get($internalId, []))->map(fn (object $review) => array_intersect_key((array) $review, array_flip(['decision', 'comment', 'reviewed_at'])));
            $version->assets = collect($assets->get($internalId, []))->map(fn (object $asset) => [
                'id' => $asset->public_id,
                'type' => $asset->asset_type,
                'download_url' => URL::temporarySignedRoute(
                    $membership === null ? 'admin.mission-assets.download' : 'member.mission-assets.download',
                    now()->addMinutes(5),
                    array_filter(['membership' => $membership?->public_id, 'assignment' => $record->public_id, 'asset' => $asset->public_id]),
                ),
            ]);
        }

        $record->submissions = $versions;
        $record->latest_submission = $latest;
        $record->submission_history = ['current_page' => $history->currentPage(), 'per_page' => $history->perPage(),
            'next_page_url' => $history->nextPageUrl(), 'prev_page_url' => $history->previousPageUrl()];

        return response()->json(['data' => $this->assignmentData($record, $membership === null)], 200, ['Cache-Control' => 'no-store']);
    }

    private function assignmentData(object $record, bool $includeMember = false): array
    {
        $record->point_value = PointRules::missionPoints($record);

        return [
            'id' => $record->public_id,
            'program_member_id' => $record->member_public_id,
            'mission_id' => $record->mission_public_id,
            'program_id' => $record->program_public_id,
            'evidence' => json_decode($record->evidence_requirements_json, true, flags: JSON_THROW_ON_ERROR),
            'overdue' => in_array($record->status, ['to_do', 'revision'], true)
                && CarbonImmutable::parse($record->due_at, 'UTC')->isPast(),
        ] + ($includeMember ? ['member_name' => $record->member_name] : [])
            + array_intersect_key((array) $record, array_flip(['status', 'assigned_at', 'due_at', 'title', 'brief',
                'type', 'point_value', 'submissions', 'latest_submission', 'submission_history', 'submission_version', 'submitted_at']));
    }

    private function download(string $assignment, string $asset, ?int $membership): StreamedResponse
    {
        $key = $this->assignments($membership)->where('a.public_id', $assignment)
            ->join('mission_submissions as s', 's.mission_assignment_id', '=', 'a.id')
            ->join('submission_assets as assets', 'assets.submission_id', '=', 's.id')
            ->where('assets.public_id', $asset)->select('assets.private_file_key')->value('assets.private_file_key');
        abort_if($key === null, 404);

        return PrivateMedia::download($key);
    }
}
