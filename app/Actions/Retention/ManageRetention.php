<?php

namespace App\Actions\Retention;

use App\Enums\EventStatus;
use App\Models\AdminAudit;
use App\Models\Event;
use App\Models\User;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\ValidationException;

class ManageRetention
{
    public function close(User $actor, Event $event, string $closedAt, string $authorityName, string $reference): void
    {
        Gate::forUser($actor)->authorize('update', $event);
        $data = Validator::make(['closed_at' => $closedAt, 'authority_name' => $authorityName, 'reference' => $reference], [
            'closed_at' => ['required', 'date', 'before_or_equal:now'],
            'authority_name' => ['required', 'string', 'max:160'],
            'reference' => ['required', 'string', 'max:2000'],
        ])->validate();
        DB::transaction(function () use ($actor, $event, $data): void {
            $locked = Event::query()->lockForUpdate()->findOrFail($event->id);
            if ($locked->officially_closed_at !== null || $locked->end_at === null || $locked->end_at->isFuture()
                || Carbon::parse($data['closed_at'])->lessThan($locked->end_at)) {
                throw ValidationException::withMessages(['event' => 'Penutupan resmi tidak dapat dicatat untuk edisi ini.']);
            }
            $locked->forceFill(['officially_closed_at' => $data['closed_at'], 'officially_closed_by' => $actor->id,
                'closure_authority_name' => $data['authority_name'], 'closure_confirmation_reference' => $data['reference'],
                'status' => EventStatus::Completed])->save();
            $locked->competitions()->update(['registration_enabled' => false]);
            DB::table('retention_cases')->insert(['event_id' => $locked->id, 'status' => 'preparing', 'created_at' => now(), 'updated_at' => now()]);
            $this->audit($actor, $locked, 'retention.event_closed');
        });
    }

    /** @return array<string, int> */
    public function preview(User $actor, Event $event): array
    {
        Gate::forUser($actor)->authorize('update', $event);

        return DB::transaction(function () use ($actor, $event): array {
            $locked = Event::query()->lockForUpdate()->findOrFail($event->id);
            if ($locked->officially_closed_at === null) {
                throw ValidationException::withMessages(['event' => 'Edisi belum ditutup resmi.']);
            }
            $case = DB::table('retention_cases')->where('event_id', $locked->id)->lockForUpdate()->first();
            if (in_array($case?->status, ['running', 'failed'], true)) {
                throw ValidationException::withMessages(['event' => 'Pulihkan proses retensi yang berjalan atau gagal sebelum membuat pratinjau baru.']);
            }
            $counts = $this->counts($locked);
            DB::table('retention_cases')->updateOrInsert(['event_id' => $locked->id], [
                'status' => 'previewed', 'preview' => json_encode($counts, JSON_THROW_ON_ERROR),
                'previewed_at' => now(), 'approved_by' => null, 'approved_at' => null, 'updated_at' => now(),
            ]);
            $this->audit($actor, $locked, 'retention.previewed');

            return $counts;
        });
    }

    /** @param array<string, mixed> $input */
    public function hold(User $actor, Event $event, array $input): void
    {
        Gate::forUser($actor)->authorize('update', $event);
        $data = Validator::make($input, [
            'registration_id' => ['required', 'integer'],
            'reason' => ['required', 'string', 'max:2000'],
            'legal_basis' => ['required', 'string', 'max:2000'],
            'custodian' => ['required', 'string', 'max:160'],
            'review_at' => ['required', 'date', 'after:now'],
        ])->validate();
        DB::transaction(function () use ($actor, $event, $data): void {
            $locked = Event::query()->lockForUpdate()->findOrFail($event->id);
            $case = DB::table('retention_cases')->where('event_id', $locked->id)->lockForUpdate()->first();
            if (in_array($case?->status, ['running', 'failed'], true)) {
                throw ValidationException::withMessages(['event' => 'Pulihkan proses retensi sebelum mengubah legal hold.']);
            }
            $belongs = DB::table('registrations')->join('competitions', 'competitions.id', '=', 'registrations.competition_id')
                ->where('competitions.event_id', $locked->id)->where('registrations.id', $data['registration_id'])->exists();
            if (! $belongs || $locked->officially_closed_at === null) {
                throw ValidationException::withMessages(['registration_id' => 'Pendaftaran tidak termasuk edisi yang telah ditutup.']);
            }
            DB::table('retention_holds')->insert($data + ['event_id' => $locked->id, 'created_by' => $actor->id, 'created_at' => now(), 'updated_at' => now()]);
            DB::table('retention_cases')->where('event_id', $locked->id)->update(['status' => 'preparing', 'approved_by' => null, 'approved_at' => null, 'updated_at' => now()]);
            $this->audit($actor, $locked, 'retention.hold_created');
        });
    }

    public function releaseHold(User $actor, Event $event, int $holdId): void
    {
        Gate::forUser($actor)->authorize('update', $event);
        DB::transaction(function () use ($actor, $event, $holdId): void {
            $locked = Event::query()->lockForUpdate()->findOrFail($event->id);
            $case = DB::table('retention_cases')->where('event_id', $locked->id)->lockForUpdate()->first();
            if (in_array($case?->status, ['running', 'failed'], true)) {
                throw ValidationException::withMessages(['event' => 'Pulihkan proses retensi sebelum mengubah legal hold.']);
            }
            $updated = DB::table('retention_holds')->where('event_id', $locked->id)->where('id', $holdId)->whereNull('released_at')
                ->update(['released_at' => now(), 'released_by' => $actor->id, 'updated_at' => now()]);
            if ($updated !== 1) {
                throw ValidationException::withMessages(['hold' => 'Legal hold aktif tidak ditemukan.']);
            }
            DB::table('retention_cases')->where('event_id', $locked->id)->update(['status' => 'preparing', 'approved_by' => null, 'approved_at' => null, 'updated_at' => now()]);
            $this->audit($actor, $locked, 'retention.hold_released');
        });
    }

    public function approve(User $actor, Event $event, string $authorizationReference): void
    {
        Gate::forUser($actor)->authorize('update', $event);
        $validated = Validator::make(['reference' => $authorizationReference], [
            'reference' => ['required', 'string', 'max:2000'],
        ])->validate();
        DB::transaction(function () use ($actor, $event, $validated): void {
            $locked = Event::query()->lockForUpdate()->findOrFail($event->id);
            $case = DB::table('retention_cases')->where('event_id', $locked->id)->lockForUpdate()->first();
            if ($case === null || $case->status !== 'previewed') {
                throw ValidationException::withMessages(['event' => 'Pratinjau yang berlaku diperlukan.']);
            }
            if ($this->counts($locked) != json_decode($case->preview, true, flags: JSON_THROW_ON_ERROR)) {
                throw ValidationException::withMessages(['event' => 'Cakupan berubah. Buat pratinjau ulang.']);
            }
            DB::table('retention_cases')->where('id', $case->id)->update(['status' => 'approved', 'approved_by' => $actor->id, 'approved_at' => now(), 'updated_at' => now()]);
            AdminAudit::create(['user_id' => $actor->id, 'action' => 'retention.approved',
                'subject_type' => Event::class, 'subject_id' => $locked->id,
                'metadata' => ['authorization_reference' => $validated['reference'],
                    'approval_after_deadline' => $locked->retentionDeadlineAt()?->isPast() ?? false]]);
        });
    }

    /** @param array<string, mixed> $input */
    public function recordRequest(User $actor, Event $event, array $input): int
    {
        Gate::forUser($actor)->authorize('update', $event);
        $data = Validator::make($input, [
            'registration_id' => ['required', 'integer'],
            'requester_authority' => ['required', 'in:participant,guardian,authorized_representative'],
            'channel_reference' => ['required', 'string', 'max:255'],
            'received_at' => ['required', 'date', 'before_or_equal:now'],
        ])->validate();

        return DB::transaction(function () use ($actor, $event, $data): int {
            $locked = Event::query()->lockForUpdate()->findOrFail($event->id);
            if (DB::table('retention_cases')->where('event_id', $locked->id)->where('status', 'running')->exists()) {
                throw ValidationException::withMessages(['event' => 'Tunggu proses retensi edisi selesai sebelum mencatat permintaan.']);
            }
            $registration = DB::table('registrations')->join('competitions', 'competitions.id', '=', 'registrations.competition_id')
                ->where('competitions.event_id', $locked->id)->where('registrations.id', $data['registration_id'])
                ->select('registrations.competition_id')->first();
            if ($registration === null) {
                throw ValidationException::withMessages(['registration_id' => 'Pendaftaran tidak termasuk edisi ini.']);
            }
            $id = DB::table('retention_requests')->insertGetId($data + [
                'event_id' => $locked->id, 'competition_id' => $registration->competition_id,
                'created_at' => now(), 'updated_at' => now(),
            ]);
            $this->audit($actor, $locked, 'retention.request_recorded');

            return $id;
        });
    }

    /** @param array<string, mixed> $input */
    public function assessRequest(User $actor, Event $event, int $requestId, array $input): void
    {
        Gate::forUser($actor)->authorize('update', $event);
        $data = Validator::make($input, [
            'identity_verified' => ['required', 'boolean'],
            'decision' => ['required', 'in:approved,restricted,rejected'],
            'decision_reason' => ['required', 'string', 'max:2000'],
        ])->validate();
        DB::transaction(function () use ($actor, $event, $requestId, $data): void {
            $locked = Event::query()->lockForUpdate()->findOrFail($event->id);
            $request = DB::table('retention_requests')->where('event_id', $locked->id)->where('id', $requestId)->lockForUpdate()->first();
            if ($request === null || $request->decision !== 'pending') {
                throw ValidationException::withMessages(['request' => 'Permintaan terbuka tidak ditemukan.']);
            }
            if ($data['decision'] === 'approved' && (! $data['identity_verified'] || $request->registration_id === null)) {
                throw ValidationException::withMessages(['identity_verified' => 'Identitas dan kewenangan harus diverifikasi sebelum penghapusan disetujui.']);
            }
            if ($data['decision'] === 'approved' && DB::table('retention_requests')->where('registration_id', $request->registration_id)
                ->where('id', '!=', $requestId)->where('decision', 'approved')->exists()) {
                throw ValidationException::withMessages(['request' => 'Sudah ada permintaan penghapusan yang disetujui untuk pendaftaran ini.']);
            }
            DB::table('retention_requests')->where('id', $requestId)->update([
                'identity_verified_by' => $data['identity_verified'] ? $actor->id : null,
                'identity_verified_at' => $data['identity_verified'] ? now() : null,
                'assessed_by' => $actor->id, 'assessed_at' => now(),
                'decision' => $data['decision'], 'decision_reason' => $data['decision_reason'], 'updated_at' => now(),
            ]);
            $this->audit($actor, $locked, 'retention.request_assessed');
        });
    }

    public function recordResponse(User $actor, Event $event, int $requestId, string $reference): void
    {
        Gate::forUser($actor)->authorize('update', $event);
        $data = Validator::make(['reference' => $reference], ['reference' => ['required', 'string', 'max:255']])->validate();
        DB::transaction(function () use ($actor, $event, $requestId, $data): void {
            $locked = Event::query()->lockForUpdate()->findOrFail($event->id);
            $updated = DB::table('retention_requests')->where('event_id', $locked->id)->where('id', $requestId)
                ->where('decision', '!=', 'pending')
                ->where(fn ($query) => $query->where('decision', '!=', 'approved')->orWhereNotNull('processed_at'))
                ->update(['response_reference' => $data['reference'], 'updated_at' => now()]);
            if ($updated !== 1) {
                throw ValidationException::withMessages(['request' => 'Permintaan yang sudah dinilai tidak ditemukan.']);
            }
            $this->audit($actor, $locked, 'retention.request_responded');
        });
    }

    /** @return array<string, int> */
    public function counts(Event $event): array
    {
        $registrations = DB::table('registrations')->join('competitions', 'competitions.id', '=', 'registrations.competition_id')
            ->where('competitions.event_id', $event->id);
        $ids = $registrations->clone()->select('registrations.id');
        $users = $registrations->clone()->select('registrations.user_id');
        $otherEditionUsers = DB::table('registrations')->join('competitions', 'competitions.id', '=', 'registrations.competition_id')
            ->where('competitions.event_id', '!=', $event->id)->select('registrations.user_id');

        return [
            'registrations' => $registrations->count(),
            'members' => DB::table('registration_members')->whereIn('registration_id', $ids)->count(),
            'documents' => DB::table('registration_documents')->whereIn('registration_id', $ids)->count(),
            'upload_sessions' => DB::table('registration_upload_sessions')->whereIn('registration_id', $ids)->count(),
            'active_holds' => DB::table('retention_holds')->where('event_id', $event->id)->whereNull('released_at')->count(),
            'accounts_for_review' => DB::table('users')->whereIn('id', $users)->whereNotIn('id', $otherEditionUsers)->count(),
        ];
    }

    private function audit(User $actor, Event $event, string $action): void
    {
        AdminAudit::create(['user_id' => $actor->id, 'action' => $action, 'subject_type' => Event::class, 'subject_id' => $event->id]);
    }
}
