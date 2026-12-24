<?php

namespace App\Actions\Retention;

use App\Models\AdminAudit;
use App\Models\Event;
use App\Models\User;
use App\Services\Documents\PrivateDocumentStorage;
use Illuminate\Filesystem\FilesystemAdapter;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Queue;
use RuntimeException;
use Throwable;

class ExecuteRetention
{
    public function __construct(private PrivateDocumentStorage $storage, private ManageRetention $management) {}

    /** @return array<string, int|string|bool> */
    public function handle(Event $event): array
    {
        if (! config('collectiva.retention.execution_enabled', false)) {
            throw new RuntimeException('Operational retention execution is disabled.');
        }

        $lock = DB::selectOne('select pg_try_advisory_lock(?, ?) as acquired', [271828, $event->id]);
        if (! $lock?->acquired) {
            throw new RuntimeException('Retention for this event is already running.');
        }
        try {
            return $this->run($event);
        } finally {
            DB::selectOne('select pg_advisory_unlock(?, ?)', [271828, $event->id]);
        }
    }

    /** @return array{deleted: int, files: int} */
    public function handleRequest(User $actor, Event $event, int $requestId): array
    {
        Gate::forUser($actor)->authorize('update', $event);
        if (! config('collectiva.retention.execution_enabled', false)) {
            throw new RuntimeException('Operational retention execution is disabled.');
        }
        $lock = DB::selectOne('select pg_try_advisory_lock(?, ?) as acquired', [271828, $event->id]);
        if (! $lock?->acquired) {
            throw new RuntimeException('Retention for this event is already running.');
        }
        try {
            $request = DB::table('retention_requests')->where('event_id', $event->id)->where('id', $requestId)->first();
            if ($request === null || $request->decision !== 'approved' || $request->identity_verified_at === null) {
                throw new RuntimeException('A verified and approved subject request is required.');
            }
            if ($request->processed_at !== null) {
                return ['deleted' => 0, 'files' => 0];
            }
            if ($request->registration_id === null || Queue::size() !== 0
                || now()->lessThan(Carbon::parse($request->received_at)->addMinutes((int) config('session.lifetime', 120)))) {
                throw new RuntimeException('Subject request deletion preflight is incomplete.');
            }
            $result = $this->deleteRegistration($event, (int) $request->registration_id);
            if ($result['deleted'] !== 1) {
                throw new RuntimeException('A scoped legal hold or changed registration prevented deletion.');
            }
            DB::table('retention_cases')->where('event_id', $event->id)->whereIn('status', ['approved', 'previewed'])
                ->update(['status' => 'preparing', 'approved_by' => null, 'approved_at' => null, 'updated_at' => now()]);
            AdminAudit::create(['user_id' => $actor->id, 'action' => 'retention.request_executed',
                'subject_type' => Event::class, 'subject_id' => $event->id,
                'metadata' => ['request_id' => $requestId, 'registrations_deleted' => 1, 'files_deleted' => $result['files']]]);

            return $result;
        } finally {
            DB::selectOne('select pg_advisory_unlock(?, ?)', [271828, $event->id]);
        }
    }

    /** @return array<string, int|string|bool> */
    private function run(Event $event): array
    {

        $before = DB::transaction(function () use ($event): array {
            $locked = Event::query()->lockForUpdate()->findOrFail($event->id);
            $case = DB::table('retention_cases')->where('event_id', $locked->id)->lockForUpdate()->first();
            if ($locked->officially_closed_at === null || $locked->retentionDeadlineAt()?->isFuture()
                || $case === null || ! in_array($case->status, ['approved', 'running', 'failed'], true) || $case->approved_by === null) {
                throw new RuntimeException('The event is not closed, due, and approved for retention.');
            }
            if (now()->lessThan(Carbon::parse($case->created_at)->addMinutes((int) config('session.lifetime', 120)))) {
                throw new RuntimeException('Existing sessions have not yet expired after closure.');
            }
            if (Queue::size() !== 0) {
                throw new RuntimeException('The application queue must be drained before retention execution.');
            }
            if (DB::table('retention_requests')->where('event_id', $locked->id)->where('decision', 'pending')->exists()) {
                throw new RuntimeException('Pending subject requests require assessment before event retention.');
            }
            if ($case->status === 'approved' && $this->management->counts($locked) != json_decode($case->preview, true, flags: JSON_THROW_ON_ERROR)) {
                throw new RuntimeException('Retention scope changed after approval.');
            }
            $this->snapshotStatistics($locked);
            DB::table('retention_cases')->where('id', $case->id)->update([
                'status' => 'running', 'started_at' => $case->started_at ?? now(), 'failure' => null, 'updated_at' => now(),
            ]);

            return $this->management->counts($locked);
        });

        $deleted = 0;
        $files = 0;
        try {
            $ids = DB::table('registrations')->join('competitions', 'competitions.id', '=', 'registrations.competition_id')
                ->where('competitions.event_id', $event->id)->orderBy('registrations.id')->pluck('registrations.id');
            foreach ($ids as $registrationId) {
                $result = $this->deleteRegistration($event, (int) $registrationId);
                $deleted += (int) $result['deleted'];
                $files += (int) $result['files'];
            }

            $remaining = $this->management->counts($event);
            $holds = DB::table('retention_holds')->where('event_id', $event->id)->whereNull('released_at')
                ->distinct('registration_id')->count('registration_id');
            if ($remaining['registrations'] !== $holds) {
                throw new RuntimeException('Retention verification found remaining unheld records.');
            }
            $case = DB::table('retention_cases')->where('event_id', $event->id)->first();
            $total = (int) DB::table('retention_statistics')->where('event_id', $event->id)->sum('registration_count');
            $preview = json_decode($case->preview, true, flags: JSON_THROW_ON_ERROR);
            $report = [
                'event_id' => $event->id, 'approved_by_user_id' => (int) $case->approved_by,
                'executed_by' => 'scheduler', 'executed_at' => now()->toIso8601String(),
                'registrations_deleted_total' => $total - $remaining['registrations'],
                'members_deleted_this_run' => $before['members'] - $remaining['members'],
                'documents_deleted_this_run' => $before['documents'] - $remaining['documents'],
                'upload_sessions_deleted_this_run' => $before['upload_sessions'] - $remaining['upload_sessions'],
                'anonymous_statistic_rows' => DB::table('retention_statistics')->where('event_id', $event->id)->count(),
                'accounts_flagged_for_review' => $preview['accounts_for_review'] ?? 0,
                'registrations_deleted_this_run' => $deleted,
                'files_deleted_this_run' => $files, 'active_exceptions' => $holds,
                'remaining_registrations' => $remaining['registrations'], 'verified' => true,
                'backup_expiration_verified' => false,
            ];
            DB::table('retention_cases')->where('event_id', $event->id)->update([
                'status' => $holds === 0 ? 'completed' : 'held', 'finished_at' => now(),
                'report' => json_encode($report, JSON_THROW_ON_ERROR), 'updated_at' => now(),
            ]);
            AdminAudit::create(['action' => 'retention.execution_completed', 'subject_type' => Event::class,
                'subject_id' => $event->id, 'metadata' => $report]);

            return $report;
        } catch (Throwable $exception) {
            DB::table('retention_cases')->where('event_id', $event->id)->update([
                'status' => 'failed', 'failure' => substr($exception->getMessage(), 0, 1000),
                'report' => json_encode(['event_id' => $event->id, 'registrations_deleted_this_run' => $deleted,
                    'files_deleted_this_run' => $files, 'verified' => false], JSON_THROW_ON_ERROR),
                'updated_at' => now(),
            ]);
            AdminAudit::create(['action' => 'retention.execution_failed', 'subject_type' => Event::class,
                'subject_id' => $event->id, 'metadata' => ['verified' => false, 'registrations_deleted_this_run' => $deleted,
                    'files_deleted_this_run' => $files]]);
            Log::critical('Retention execution failed; administrative and technical review required.', ['event_id' => $event->id]);
            throw $exception;
        }
    }

    /** @return array{deleted: int, files: int} */
    private function deleteRegistration(Event $event, int $registrationId): array
    {
        return DB::transaction(function () use ($event, $registrationId): array {
            Event::query()->lockForUpdate()->findOrFail($event->id);
            $registration = DB::table('registrations')->join('competitions', 'competitions.id', '=', 'registrations.competition_id')
                ->where('competitions.event_id', $event->id)->where('registrations.id', $registrationId)
                ->select('registrations.id')->lockForUpdate()->first();
            if ($registration === null || DB::table('retention_holds')->where('event_id', $event->id)
                ->where('registration_id', $registrationId)->whereNull('released_at')->exists()) {
                return ['deleted' => 0, 'files' => 0];
            }

            $disk = $this->storage->disk();
            $status = DB::table('registrations')->where('id', $registrationId)->value('status');
            $paths = DB::table('registration_documents')->where('registration_id', $registrationId)->pluck('file_path')->all();
            $sessions = DB::table('registration_upload_sessions')->where('registration_id', $registrationId)->pluck('id')->all();
            $removedFiles = 0;
            foreach ($paths as $path) {
                if (! is_string($path) || ! in_array(true, [
                    str_starts_with($path, 'registrations/'.$registrationId.'/'),
                    str_starts_with($path, '.quarantine/registrations/'.$registrationId.'/'),
                ], true)) {
                    throw new RuntimeException('Unexpected document path; manual review required.');
                }
                if ($disk->exists($path)) {
                    $disk->delete($path);
                    $this->verifyAbsent($disk, $path);
                    $removedFiles++;
                }
            }
            foreach (['registrations/'.$registrationId, '.quarantine/registrations/'.$registrationId] as $directory) {
                if ($disk->exists($directory)) {
                    $disk->deleteDirectory($directory);
                    $this->verifyAbsent($disk, $directory);
                }
            }
            $chunks = DB::table('registration_upload_chunks')->whereIn('upload_session_id', $sessions)
                ->get(['upload_session_id', 'storage_path']);
            foreach ($chunks as $chunk) {
                if (! is_string($chunk->storage_path)
                    || ! str_starts_with($chunk->storage_path, '.staging/'.$chunk->upload_session_id.'/')) {
                    throw new RuntimeException('Unexpected temporary upload path; manual review required.');
                }
                if ($disk->exists($chunk->storage_path)) {
                    $disk->delete($chunk->storage_path);
                    $this->verifyAbsent($disk, $chunk->storage_path);
                    $removedFiles++;
                }
            }
            foreach ($sessions as $sessionId) {
                $directory = '.staging/'.$sessionId;
                if ($disk->exists($directory)) {
                    $disk->deleteDirectory($directory);
                    $this->verifyAbsent($disk, $directory);
                }
            }

            $documentIds = DB::table('registration_documents')->where('registration_id', $registrationId)->pluck('id');
            DB::table('school_consent_verifications')->where('registration_id', $registrationId)->delete();
            DB::table('registration_withdrawals')->where('registration_id', $registrationId)->delete();
            DB::table('registration_document_versions')->whereIn('registration_document_id', $documentIds)->delete();
            $sessionIds = DB::table('registration_upload_sessions')->where('registration_id', $registrationId)->pluck('id');
            DB::table('registration_upload_chunks')->whereIn('upload_session_id', $sessionIds)->delete();
            DB::table('registration_upload_sessions')->where('registration_id', $registrationId)->delete();
            DB::table('registration_documents')->where('registration_id', $registrationId)->delete();
            DB::table('registration_status_histories')->where('registration_id', $registrationId)->delete();
            DB::table('registration_members')->where('registration_id', $registrationId)->delete();
            DB::table('retention_requests')->where('registration_id', $registrationId)->where('decision', 'approved')
                ->update(['registration_status_at_deletion' => $status, 'processed_at' => now(), 'updated_at' => now()]);
            DB::table('admin_audits')->where('subject_type', 'App\\Models\\Registration')
                ->where('subject_id', $registrationId)->delete();
            DB::table('admin_audits')->where('subject_type', 'App\\Models\\RegistrationDocument')
                ->whereIn('subject_id', $documentIds)->delete();
            DB::table('registrations')->where('id', $registrationId)->delete();

            return ['deleted' => 1, 'files' => $removedFiles];
        });
    }

    private function snapshotStatistics(Event $event): void
    {
        $rows = DB::table('competitions')->where('event_id', $event->id)->get(['id']);
        foreach ($rows as $competition) {
            if (DB::table('retention_statistics')->where('event_id', $event->id)->where('competition_id', $competition->id)->exists()) {
                continue;
            }
            $totals = DB::table('registrations')->where('competition_id', $competition->id)
                ->selectRaw("count(*) as total, count(*) filter (where status = 'approved') as approved, count(*) filter (where status = 'rejected') as rejected")->first();
            $early = DB::table('retention_requests')->where('competition_id', $competition->id)->whereNotNull('processed_at')
                ->selectRaw("count(*) as total, count(*) filter (where registration_status_at_deletion = 'approved') as approved, count(*) filter (where registration_status_at_deletion = 'rejected') as rejected")->first();
            DB::table('retention_statistics')->insert([
                'event_id' => $event->id, 'competition_id' => $competition->id,
                'registration_count' => $totals->total + $early->total, 'approved_count' => $totals->approved + $early->approved,
                'rejected_count' => $totals->rejected + $early->rejected, 'created_at' => now(), 'updated_at' => now(),
            ]);
        }
    }

    private function verifyAbsent(FilesystemAdapter $disk, string $path): void
    {
        if ($disk->exists($path)) {
            throw new RuntimeException('Private retention file removal could not be verified.');
        }
    }
}
