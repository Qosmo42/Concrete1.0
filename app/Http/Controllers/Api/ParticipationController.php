<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Program;
use App\Models\ProgramMember;
use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use App\Support\MemberProgress;
use App\Support\ParticipationAnalytics;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpFoundation\StreamedResponse;

class ParticipationController extends Controller
{
    public function dashboard(Request $request, string $program): JsonResponse
    {
        $filters = $request->validate([
            'period' => ['bail', 'sometimes', 'string', 'in:week,month'],
            'only' => ['bail', 'sometimes', 'string', 'in:checkin_trend'],
        ]);
        $program = Program::query()->where('public_id', $program)->firstOrFail();
        $today = CarbonImmutable::today($program->timezone);
        $trendToday = CarbonImmutable::today('Asia/Jakarta');
        $days = ($filters['period'] ?? 'week') === 'month' ? 30 : 7;
        $checkins = DB::table('daily_checkins as c')
            ->join('program_members as pm', 'pm.id', '=', 'c.program_member_id')
            ->join('users as u', 'u.id', '=', 'pm.user_id')
            ->where('pm.program_id', $program->id)->where('u.role', User::MEMBER);
        $counts = (clone $checkins)->whereBetween('c.checkin_date', [$trendToday->subDays($days - 1)->toDateString(), $trendToday->toDateString()])
            ->whereColumn('c.checkin_date', '>=', 'pm.start_date')->whereColumn('c.checkin_date', '<=', 'pm.end_date')
            ->select('c.checkin_date')->selectRaw('COUNT(DISTINCT c.program_member_id) as total')
            ->groupBy('c.checkin_date')->pluck('total', 'checkin_date');
        $trend = collect(range($days - 1, 0))->map(fn (int $offset) => [
            'date' => $day = $trendToday->subDays($offset)->toDateString(),
            'checkins' => (int) ($counts[$day] ?? 0),
        ]);
        if (($filters['only'] ?? null) === 'checkin_trend') {
            return response()->json(['data' => ['checkin_trend' => $trend]], 200, ['Cache-Control' => 'no-store']);
        }
        $pending = DB::table('mission_assignments as a')
            ->join('missions as m', 'm.id', '=', 'a.mission_id')
            ->join('program_members as pm', 'pm.id', '=', 'a.program_member_id')
            ->join('users as u', 'u.id', '=', 'pm.user_id')
            ->where('pm.program_id', $program->id)->where('m.program_id', $program->id)
            ->where('u.role', User::MEMBER)->where('a.status', 'submitted');
        $due = DB::table('mission_assignments as a')->join('missions as m', 'm.id', '=', 'a.mission_id')
            ->where('m.program_id', $program->id)->where('m.status', 'published')
            ->whereIn('a.status', ['to_do', 'revision'])
            ->where('a.due_at', '>=', $today->utc())
            ->where('a.due_at', '<', $today->addDays(7)->utc());
        $missionCounts = DB::table('mission_assignments as a')
            ->join('missions as m', 'm.id', '=', 'a.mission_id')
            ->leftJoin('mission_submissions as s', 's.mission_assignment_id', '=', 'a.id')
            ->where('m.program_id', $program->id)
            ->groupBy('a.mission_id')->select('a.mission_id')
            ->selectRaw('COUNT(DISTINCT a.id) as recipient_count')
            ->selectRaw('COUNT(DISTINCT CASE WHEN s.submitted_at IS NOT NULL THEN a.id END) as submitted_count');

        return response()->json(['data' => [
            'today' => $today->toDateString(), 'timezone' => $program->timezone,
            'active_kols' => ProgramMember::query()->forKol()->where('program_id', $program->id)
                ->where('status', 'active')->whereRelation('user', 'status', 'active')->count(),
            'pending_submissions' => (clone $pending)->count(),
            'checkins_today' => (clone $checkins)->where('c.checkin_date', $today->toDateString())->count(),
            'missions_due' => (clone $due)->distinct()->count('m.id'),
            'checkin_trend' => $trend,
            // Whole program so far: from the first member's start date until today (WIB).
            'summary' => ParticipationAnalytics::forProgram($program, ['range' => 'custom', 'to' => $trendToday->toDateString(),
                'from' => min((string) (DB::table('program_members')->where('program_id', $program->id)->min('start_date') ?? $trendToday->toDateString()), $trendToday->toDateString())])['summary'],
            // "Total Poin" card: the leaderboard's own total, not points issued in a period, so
            // redeeming a reward/voucher never moves this number (see leaderboardPointsTotal).
            'leaderboard_points_total' => ParticipationAnalytics::leaderboardPointsTotal($program),
            'due_missions' => $due->joinSub($missionCounts, 'counts', 'counts.mission_id', '=', 'm.id')
                ->groupBy('m.id', 'm.public_id', 'm.title', 'm.point_value', 'counts.recipient_count', 'counts.submitted_count')
                ->select(['m.public_id as id', 'm.title', 'm.point_value', 'counts.recipient_count', 'counts.submitted_count'])
                ->selectRaw('MIN(a.due_at) as due_at')
                ->orderBy('due_at')->orderBy('m.id')->limit(5)->get()
                ->map(function (object $mission): object {
                    $mission->recipient_count = (int) $mission->recipient_count;
                    $mission->submitted_count = (int) $mission->submitted_count;

                    return $mission;
                }),
            'review_queue' => $pending->orderBy('a.due_at')->orderBy('a.id')->limit(5)
                ->get(['a.public_id as id', 'm.title', 'a.due_at', 'a.status']),
        ]], 200, ['Cache-Control' => 'no-store']);
    }

    public function index(Request $request, string $program): JsonResponse
    {
        if ($request->query('only') === 'analytics') {
            $filters = $this->analyticsFilters($request);
            $programModel = Program::query()->where('public_id', $program)->firstOrFail();
            // "Poin Diterbitkan" mirrors the Dashboard's "Total Poin": the leaderboard's own total,
            // not points issued within the selected period, so the two cards never show different
            // numbers for what reads like the same thing.
            $analytics = ParticipationAnalytics::forProgram($programModel, $filters);
            $analytics['summary']['total_points_issued'] = ParticipationAnalytics::leaderboardPointsTotal($programModel);
            return response()->json(['data' => $analytics], 200, ['Cache-Control' => 'no-store']);
        }
        $data = $request->validate([
            'member' => ['nullable', 'uuid:4'],
            'q' => ['nullable', 'string', 'max:255'],
            'status' => ['nullable', 'in:'.self::STATUSES],
        ]);
        $programModel = Program::query()->where('public_id', $program)->firstOrFail();
        $members = $this->members($programModel, $data)
            ->when($data['member'] ?? null, fn ($query, $id) => $query->where('public_id', $id))
            ->orderBy('id')->simplePaginate(25)->withQueryString();
        $rows = $this->rows($programModel, $members->getCollection());
        $members->through(fn (ProgramMember $member) => $rows[$member->public_id]);

        return response()->json($members, 200, ['Cache-Control' => 'no-store']);
    }

    // One CSV row per member: the participation table columns, then the detail-page recap, in the same order and wording as the screen.
    public function export(Request $request, string $program): StreamedResponse
    {
        if ($request->query('only') === 'analytics') return $this->exportAnalytics($request, $program);
        $filters = $request->validate(['q' => ['nullable', 'string', 'max:255'], 'status' => ['nullable', 'in:'.self::STATUSES]]);
        $programModel = Program::query()->where('public_id', $program)->firstOrFail();
        $members = $this->members($programModel, $filters);

        return response()->streamDownload(function () use ($members, $programModel): void {
            $output = fopen('php://output', 'wb');
            fputcsv($output, ['id', 'no', 'nama_kol', 'hari_program', 'total_checkin', 'persentase_checkin', 'checkin_terakhir', 'status',
                'status_program', 'periode_mulai', 'periode_selesai', 'checkin_tercatat', 'misi_submitted', 'misi_approved', 'misi_total', 'saldo_poin', 'tanggal_penghapusan'], escape: '');
            $number = 0;

            $members->chunkById(500, function ($chunk) use ($output, $programModel, &$number): void {
                $rows = $this->rows($programModel, $chunk);
                foreach ($chunk as $member) {
                    $row = $rows[$member->public_id];
                    $progress = $row['progress'];
                    $percentage = $progress['checkins']['percentage'] ?? null;
                    $this->csvRow($output, [$member->public_id, ++$number, $row['name'], $this->programDay($row), $progress['checkins']['completed'] ?? '',
                        $percentage === null ? 'Belum tersedia' : str_replace('.', ',', (string) $percentage).'%',
                        $row['last_checkin_at'] ? CarbonImmutable::parse($row['last_checkin_at'], 'UTC')->setTimezone('Asia/Jakarta')->format('Y-m-d H:i') : 'Belum ada check-in',
                        $row['status'] === 'active' ? 'Active' : 'Inactive', $row['program_status'], $row['start_date'], $row['end_date'], $row['checkins'],
                        $row['submitted_missions'], $row['approved_missions'], $progress['missions']['total'] ?? '', $row['point_balance'],
                        $row['deleted_at'] ? CarbonImmutable::parse($row['deleted_at'], 'UTC')->setTimezone('Asia/Jakarta')->format('Y-m-d H:i') : '']);
                }
            });

            fclose($output);
        }, 'participation.csv', ['Content-Type' => 'text/csv; charset=UTF-8', 'Cache-Control' => 'no-store']);
    }

    // One CSV, in the same blocks as the Analytics Programs screen (summary, trend, content, submissions, missions), each with its own header row.
    private function exportAnalytics(Request $request, string $program): StreamedResponse
    {
        $filters = $this->analyticsFilters($request);
        $programModel = Program::query()->where('public_id', $program)->firstOrFail();
        $data = ParticipationAnalytics::forProgram($programModel, $filters);
        $data['summary']['total_points_issued'] = ParticipationAnalytics::leaderboardPointsTotal($programModel);

        return response()->streamDownload(function () use ($data): void {
            $output = fopen('php://output', 'wb');
            $summary = $data['summary'];
            fputcsv($output, ['Ringkasan Program'], escape: '');
            fputcsv($output, ['Metrik', 'Nilai'], escape: '');
            $this->csvRow($output, ['Periode', $data['from'].' s.d. '.$data['to'].' ('.$data['timezone'].')']);
            $this->csvRow($output, ['Total Member', $summary['total_members']]);
            $this->csvRow($output, ['Check-in Valid', $summary['valid_checkins']]);
            $this->csvRow($output, ['Compliance Rate (%)', $summary['checkin_compliance'] ?? 'Belum tersedia']);
            $this->csvRow($output, ['Assignment Misi', $summary['total_assignments']]);
            $this->csvRow($output, ['Penyelesaian Misi (%)', $summary['mission_completion_rate'] ?? 'Belum tersedia']);
            $this->csvRow($output, ['Poin Diterbitkan', $summary['total_points_issued']]);
            fputcsv($output, [], escape: '');

            fputcsv($output, ['Tren Check-in Harian'], escape: '');
            fputcsv($output, ['Tanggal', 'Jumlah Check-in'], escape: '');
            foreach ($data['checkin_trend'] as $row) $this->csvRow($output, [$row['date'], $row['checkins']]);
            fputcsv($output, [], escape: '');

            fputcsv($output, ['Distribusi Jenis Konten'], escape: '');
            fputcsv($output, ['Jenis Konten', 'Total Assignment', 'Approved'], escape: '');
            foreach ($data['content_types'] as $row) $this->csvRow($output, [$row['type'], $row['assignments'], $row['approved']]);
            fputcsv($output, [], escape: '');

            fputcsv($output, ['Status Submission'], escape: '');
            fputcsv($output, ['Status', 'Total'], escape: '');
            foreach ($data['submission_statuses'] as $row) $this->csvRow($output, [$row['status'], $row['total']]);
            fputcsv($output, [], escape: '');

            fputcsv($output, ['Performa Misi (5 Teratas)'], escape: '');
            fputcsv($output, ['Judul Misi', 'Tipe', 'Assigned', 'Approved', 'Submitted', 'Rejected', 'Overdue', 'Pending'], escape: '');
            foreach ($data['mission_performance']['data'] as $row) {
                $this->csvRow($output, [$row['title'], $row['type'], $row['assigned'], $row['approved'], $row['submitted'], $row['rejected'], $row['overdue'], $row['pending']]);
            }
            fclose($output);
        }, 'analytics-programs.csv', ['Content-Type' => 'text/csv; charset=UTF-8', 'Cache-Control' => 'no-store']);
    }

    // Guards every data cell against spreadsheet formula injection (a value starting with =, +, @ or - opens as a formula in Excel/Sheets).
    private function csvRow($output, array $fields): void
    {
        foreach ($fields as &$value) {
            if (is_string($value) && preg_match('/^[\s\p{Z}\x{FEFF}]*[=+@-]|^[\t\r\n]/u', $value)) $value = "'".$value;
        }
        unset($value);
        fputcsv($output, $fields, escape: '');
    }

    public function checkins(string $programMember): JsonResponse
    {
        $member = ProgramMember::query()->forKol()->where('public_id', $programMember)->firstOrFail();
        $checkins = DB::table('daily_checkins')->where('program_member_id', $member->id)
            ->orderByDesc('checkin_date')->simplePaginate(25, ['public_id as id', 'checkin_date', 'checked_in_at', 'source']);

        return response()->json($checkins, 200, ['Cache-Control' => 'no-store']);
    }

    private const STATUSES = 'invited,approved,active,suspended,completed,rejected,deleted,inactive';

    // "inactive" is every status except active, plus any member whose KOL account itself was
    // deactivated (User.status/deactivated_at) even while the program membership row is still
    // 'active' — otherwise reports.js's Active/Inactive badge disagreed with KOL Management.
    private function members(Program $program, array $filters)
    {
        $deactivatedAccount = fn ($query) => $query->where('status', '!=', 'active')->orWhereNotNull('deactivated_at');

        return ProgramMember::query()->forKol()->where('program_id', $program->id)
            ->select(['id', 'public_id', 'user_id', 'program_id', 'status', 'start_date', 'end_date', 'joined_at'])
            ->with('user:id,name,deleted_at,status,deactivated_at')
            ->when($filters['q'] ?? null, fn ($query, $name) => $query->whereHas('user', fn ($user) => $user->where('name', 'like', '%'.$name.'%')))
            ->when($filters['status'] ?? null, fn ($query, $status) => $status === 'active'
                ? $query->where('status', 'active')->whereDoesntHave('user', $deactivatedAccount)
                : ($status === 'inactive'
                    ? $query->where(fn ($q) => $q->where('status', '!=', 'active')->orWhereHas('user', $deactivatedAccount))
                    : $query->where('status', $status)));
    }

    private function rows(Program $program, $members): array
    {
        $members->each(fn (ProgramMember $member) => $member->setRelation('program', $program));
        $progress = MemberProgress::forMembers($members);
        $stats = $this->report($program->public_id)->whereIn('pm.id', $members->modelKeys())
            ->selectSub(DB::table('daily_checkins')->whereColumn('program_member_id', 'pm.id')
                ->selectRaw('MAX(checked_in_at)'), 'last_checkin_at')->get()->keyBy('id');

        return $members->mapWithKeys(function (ProgramMember $member) use ($stats, $progress) {
            $accountInactive = $member->user->status !== 'active' || $member->user->deactivated_at !== null;

            return [$member->public_id => [
                'id' => $member->public_id,
                'name' => $member->user->name,
                'deleted_at' => $member->user->deleted_at,
                // Overridden to 'inactive' when the KOL account is deactivated, even if the program
                // membership row is still 'active' (see members()). 'deleted' stays as-is: it already
                // implies inactive and programDay() keys off it specifically.
                'status' => $member->status === 'deleted' ? 'deleted' : ($accountInactive ? 'inactive' : $member->status),
                'program_status' => $member->status,
                'start_date' => $member->start_date,
                'end_date' => $member->end_date,
                'checkins' => (int) $stats[$member->public_id]->checkins,
                'submitted_missions' => (int) $stats[$member->public_id]->submitted_missions,
                'approved_missions' => (int) $stats[$member->public_id]->approved_missions,
                'point_balance' => (int) $stats[$member->public_id]->point_balance,
                'last_checkin_at' => $stats[$member->public_id]->last_checkin_at,
                'progress' => $progress->get($member->public_id),
            ]];
        })->all();
    }

    private function programDay(array $row): string
    {
        $progress = $row['progress'];

        return match (true) {
            $row['status'] === 'deleted' => '—',
            ! $progress || $progress['program_day'] === null => 'Belum tersedia',
            $progress['state'] === 'pending_activation' => 'Menunggu aktivasi',
            $progress['state'] === 'not_started' => 'Belum dimulai',
            default => $progress['program_day'].'/'.$progress['total_days'].' hari',
        };
    }

    private function report(string $program): Builder
    {
        $programId = Program::query()->where('public_id', $program)->firstOrFail()->id;
        $missions = DB::table('mission_assignments')->whereColumn('program_member_id', 'pm.id')->selectRaw('COUNT(*)');

        return DB::table('program_members as pm')->join('users as u', 'u.id', '=', 'pm.user_id')
            ->where('pm.program_id', $programId)->where('u.role', User::MEMBER)
            ->select(['pm.public_id as id', 'pm.status', 'pm.start_date', 'pm.end_date'])
            ->selectSub(DB::table('daily_checkins')->whereColumn('program_member_id', 'pm.id')->selectRaw('COUNT(*)'), 'checkins')
            ->selectSub((clone $missions)->where('status', 'submitted'), 'submitted_missions')
            ->selectSub($missions->where('status', 'approved'), 'approved_missions')
            ->selectSub(DB::table('point_transactions')->whereColumn('program_member_id', 'pm.id')
                ->selectRaw('COALESCE(SUM(points_delta), 0)'), 'point_balance')->addSelect(['u.name', 'u.deleted_at']);
    }

    private function analyticsFilters(Request $request): array
    {
        return $request->validate(['range' => ['bail', 'sometimes', 'string', 'in:7,14,30,custom'],
            'mission_sort' => ['sometimes', 'in:most_assigned,fewest_assigned,highest_completion,lowest_completion,most_overdue,needs_review'],
            'mission_status' => ['sometimes', 'in:not_started,in_progress,completed,overdue,rejected'],
            'mission_page' => ['sometimes', 'integer', 'min:1'],
            'from' => ['bail', 'required_if:range,custom', 'string', 'date_format:Y-m-d', 'before_or_equal:to'],
            'to' => ['bail', 'required_if:range,custom', 'string', 'date_format:Y-m-d', 'before_or_equal:'.CarbonImmutable::today('Asia/Jakarta')->toDateString(),
                function ($attribute, $value, $fail) use ($request): void {
                    $first = $request->input('from');
                    if (is_string($first) && preg_match('/\A\d{4}-\d{2}-\d{2}\z/', $first)
                        && strtotime($value) - strtotime($first) > 365 * 86400) $fail('Rentang analytics maksimal 366 hari.');
                }],
        ]);
    }
}
