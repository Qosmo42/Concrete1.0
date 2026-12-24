<?php

namespace App\Actions\Competitions;

use App\Enums\CompetitionStatus;
use App\Enums\MemberRole;
use App\Enums\RegistrationStatus;
use App\Enums\RegistrationType;
use App\Models\AdminAudit;
use App\Models\Competition;
use App\Models\Event;
use App\Models\User;
use App\Support\CompetitionWizardRules;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

class ManageCompetition
{
    /** @return array{audit_id: int, incompatible_registrations: int} */
    public function applyWizardRoster2027(User $actor, Competition $competition): array
    {
        Gate::forUser($actor)->authorize('update', $competition);

        return DB::transaction(function () use ($actor, $competition): array {
            DB::select('select pg_advisory_xact_lock(2027, ?)', [$competition->event_id]);
            $locked = Competition::query()->with('event')->lockForUpdate()->findOrFail($competition->id);
            Gate::forUser($actor)->authorize('update', $locked);
            $expected = CompetitionWizardRules::expected($locked->slug);
            abort_unless($locked->event?->slug === 'plai-collectiva-2027' && $locked->event->year === 2027
                && $locked->event->officially_closed_at === null && $expected !== null
                && $locked->registration_type === RegistrationType::Team, 422, 'Kompetisi bukan edisi 2027 yang dapat diperbarui.');
            [$minimum, $maximum, $substituteLimit] = $expected;
            $incompatible = 0;
            foreach ($locked->registrations()->with('members')->lockForUpdate()->get() as $registration) {
                $main = $registration->members->whereIn('member_role', [MemberRole::Leader, MemberRole::Member])->count();
                $substitutes = $registration->members->where('member_role', MemberRole::Substitute)->count();
                if ($main < $minimum || $main > $maximum || $substitutes > $substituteLimit) {
                    $incompatible++;
                }
            }
            $previous = $locked->only(['minimum_members', 'maximum_members', 'substitute_limit', 'maximum_members_includes_leader', 'teacher_advisor_required']);
            $locked->forceFill(['minimum_members' => $minimum, 'maximum_members' => $maximum,
                'minimum_members_configured' => true, 'team_size_configured' => true, 'maximum_members_includes_leader' => true,
                'substitute_limit' => $substituteLimit, 'substitutes_required' => false,
                'substitute_documents_required' => $substituteLimit > 0, 'teacher_advisor_required' => true])->save();
            $audit = AdminAudit::create(['user_id' => $actor->id, 'action' => 'competition.wizard_roster_revised',
                'subject_type' => Competition::class, 'subject_id' => $locked->id,
                'metadata' => ['previous' => $previous, 'minimum' => $minimum, 'maximum' => $maximum,
                    'substitute_limit' => $substituteLimit, 'incompatible_registrations' => $incompatible]]);

            return ['audit_id' => $audit->id, 'incompatible_registrations' => $incompatible];
        }, attempts: 3);
    }

    /** @param array<string, mixed> $input */
    public function create(User $actor, array $input): Competition
    {
        Gate::forUser($actor)->authorize('create', Competition::class);
        $data = $this->validate($input);

        return DB::transaction(function () use ($actor, $data): Competition {
            $competition = Competition::create($data + ['status' => CompetitionStatus::Draft]);
            $this->audit($actor, 'competition.created', $competition);

            return $competition;
        }, attempts: 3);
    }

    /** @param array<string, mixed> $input */
    public function update(User $actor, Competition $competition, array $input): void
    {
        Gate::forUser($actor)->authorize('update', $competition);
        abort_if(array_key_exists('registration_requirements_confirmed', $input) && (bool) $input['registration_requirements_confirmed'] !== $competition->registration_requirements_confirmed, 422, 'Gunakan tindakan konfirmasi persyaratan yang tersedia.');
        unset($input['registration_requirements_confirmed']);
        $data = $this->validate($input, $competition);
        DB::transaction(function () use ($actor, $competition, $data): void {
            $locked = Competition::query()->lockForUpdate()->findOrFail($competition->id);
            if ($locked->registrations()->exists()) {
                foreach (['event_id', 'registration_type', 'minimum_members', 'maximum_members', 'quota', 'quota_policy', 'registration_fee_idr', 'team_size_configured', 'minimum_members_configured', 'eligibility_configured', 'eligible_school_levels', 'duplicate_registration_policy', 'registration_requirements_confirmed', 'maximum_members_includes_leader', 'substitute_limit', 'substitutes_required', 'substitute_documents_required', 'teacher_advisor_required', 'game_id_required', 'server_zone_id_required', 'instrument_roles_required', 'registration_opens_at', 'registration_closes_at'] as $field) {
                    if (! array_key_exists($field, $data)) {
                        continue;
                    }
                    $current = $locked->{$field};
                    if ($current instanceof \BackedEnum) {
                        $current = $current->value;
                    }
                    if (in_array($field, ['registration_opens_at', 'registration_closes_at'], true)) {
                        $newDateValue = $data[$field] ?? null;
                        $newDate = is_string($newDateValue) ? Carbon::parse($newDateValue) : null;
                        $currentDate = $current instanceof Carbon ? $current : (is_string($current) ? Carbon::parse($current) : null);
                        abort_if(($currentDate === null) !== ($newDate === null) || ($currentDate !== null && ! $newDate->equalTo($currentDate)), 422, 'Aturan pendaftaran tidak dapat diubah setelah terdapat pendaftaran.');
                    } else {
                        abort_if(($data[$field] ?? null) != $current, 422, 'Aturan pendaftaran tidak dapat diubah setelah terdapat pendaftaran.');
                    }
                }
            }
            $locked->fill($data)->save();
            $this->audit($actor, 'competition.updated', $locked);
        }, attempts: 3);
    }

    public function setPublished(User $actor, Competition $competition, bool $published): void
    {
        Gate::forUser($actor)->authorize('update', $competition);
        DB::transaction(function () use ($actor, $competition, $published): void {
            $locked = Competition::query()->with('event')->lockForUpdate()->findOrFail($competition->id);
            if ($published) {
                abort_unless($locked->event !== null, 422);
            } else {
                abort_if($locked->registrations()->whereNotIn('status', [RegistrationStatus::Draft->value, RegistrationStatus::Withdrawn->value])->exists(), 422, 'Perlombaan dengan riwayat pendaftaran aktif tidak dapat ditarik dari publikasi.');
            }
            $locked->status = $published ? CompetitionStatus::Published : CompetitionStatus::Draft;
            $locked->save();
            $this->audit($actor, $published ? 'competition.published' : 'competition.unpublished', $locked);
        }, attempts: 3);
    }

    public function hide(User $actor, Competition $competition): void
    {
        Gate::forUser($actor)->authorize('update', $competition);
        DB::transaction(function () use ($actor, $competition): void {
            $locked = Competition::query()->with('event')->lockForUpdate()->findOrFail($competition->id);
            abort_if($locked->status === CompetitionStatus::Draft, 422, 'Kompetisi sudah tidak ditampilkan kepada publik.');
            abort_if($locked->event?->officially_closed_at !== null, 422, 'Edisi sudah ditutup secara resmi.');
            $previousStatus = $locked->status->value;
            $locked->forceFill(['status' => CompetitionStatus::Draft, 'registration_enabled' => false])->save();
            $this->audit($actor, 'competition.hidden', $locked, ['previous_status' => $previousStatus]);
        }, attempts: 3);
    }

    public function applyApprovedMinimum2027(User $actor, Competition $competition): ?int
    {
        Gate::forUser($actor)->authorize('update', $competition);

        return DB::transaction(function () use ($actor, $competition): ?int {
            DB::select('select pg_advisory_xact_lock(2027, ?)', [$competition->event_id]);
            $locked = Competition::query()->with('event')->lockForUpdate()->findOrFail($competition->id);
            abort_if($locked->event?->slug === 'plai-collectiva-2027', 422, 'Gunakan tindakan batas tim 2027 yang berlaku.');
            $approved = match ($locked->slug) {
                'plai-flaghunt' => [3, 3, 'Tiga peserta dalam satu tim', 'Tim beranggotakan 2–3 peserta'],
                'plaithon' => [4, 5, 'Tim beranggotakan 4–5 peserta', 'Tim beranggotakan 2–5 peserta'],
                default => null,
            };
            abort_unless($locked->event?->year === 2027 && $locked->event->officially_closed_at === null && $approved !== null, 422, 'Perubahan ini hanya tersedia untuk FLAGHUNT dan PLAITHON edisi 2027 yang belum ditutup resmi.');
            [$previousMinimum, $maximum, $oldDescription, $newDescription] = $approved;
            abort_unless(in_array($locked->minimum_members, [$previousMinimum, 2], true) && $locked->maximum_members === $maximum
                && $locked->maximum_members_includes_leader === true && $locked->teacher_advisor_required === true
                && $locked->registration_type === RegistrationType::Team, 422, 'Konfigurasi kompetisi berbeda dari rencana yang disetujui; periksa terlebih dahulu.');
            $description = $locked->description;
            if (filled($description) && ! str_starts_with($description, $oldDescription) && ! str_starts_with($description, $newDescription)) {
                abort(422, 'Deskripsi kompetisi berbeda dari sumber yang ditinjau; periksa dan sesuaikan melalui admin terlebih dahulu.');
            }
            $previous = $locked->minimum_members;
            if (is_string($description) && str_starts_with($description, $oldDescription)) {
                $locked->description = $newDescription.substr($description, strlen($oldDescription));
            }
            $locked->minimum_members = 2;
            if ($locked->isDirty()) {
                abort_unless($locked->saveOrFail() && $locked->fresh()?->minimum_members === 2, 500, 'Perubahan jumlah peserta gagal disimpan.');
                $audit = AdminAudit::create(['user_id' => $actor->id, 'action' => 'competition.minimum_roster_revised', 'subject_type' => Competition::class, 'subject_id' => $locked->id, 'metadata' => ['previous_minimum' => $previous, 'minimum' => 2]]);
                abort_unless($audit->exists && $audit->fresh() !== null, 500, 'Audit perubahan gagal disimpan.');

                return $audit->id;
            }

            return null;
        }, attempts: 3);
    }

    /** @param array<string, mixed> $input
     * @return array<string, mixed>
     */
    private function validate(array $input, ?Competition $competition = null): array
    {
        $input['slug'] = ($input['slug'] ?? null) ?: Str::slug((string) ($input['name'] ?? ''));
        $data = Validator::make($input, [
            'event_id' => ['required', 'integer', 'exists:events,id'],
            'name' => ['required', 'string', 'max:160'],
            'slug' => ['required', 'string', 'max:120', 'alpha_dash', Rule::unique('competitions', 'slug')->where(fn ($query) => $query->where('event_id', $input['event_id'] ?? null))->ignore($competition?->id)],
            'short_description' => ['nullable', 'string', 'max:1000'],
            'description' => ['nullable', 'string', 'max:20000'],
            'registration_type' => ['nullable', Rule::enum(RegistrationType::class)],
            'registration_fee_idr' => ['sometimes', 'integer', 'in:0'],
            'quota_policy' => ['sometimes', 'required', Rule::in(['unconfigured', 'unlimited', 'finite'])],
            'team_size_configured' => ['sometimes', 'boolean'],
            'minimum_members_configured' => ['sometimes', 'boolean'],
            'eligibility_configured' => ['sometimes', 'boolean'],
            'eligible_school_levels' => ['sometimes', 'array', 'min:1', 'max:4'],
            'eligible_school_levels.*' => ['required', Rule::in(['sma', 'smk', 'ma', 'sederajat'])],
            'duplicate_registration_policy' => ['sometimes', Rule::in(['unconfigured', 'one_per_account_per_competition', 'multiple_per_account_per_competition'])],
            'registration_requirements_confirmed' => ['sometimes', 'boolean'],
            'maximum_members_includes_leader' => ['nullable', 'boolean'],
            'substitute_limit' => ['nullable', 'integer', 'min:0', 'max:99'],
            'substitutes_required' => ['nullable', 'boolean'],
            'substitute_documents_required' => ['nullable', 'boolean'],
            'teacher_advisor_required' => ['sometimes', 'boolean'],
            'game_id_required' => ['sometimes', 'boolean'],
            'server_zone_id_required' => ['nullable', 'boolean'],
            'instrument_roles_required' => ['sometimes', 'boolean'],
            'finalist_limit' => ['nullable', 'integer', 'min:1', 'max:10'],
            'minimum_members' => ['nullable', 'integer', 'min:1', 'max:100'],
            'maximum_members' => ['nullable', 'integer', 'min:1', 'max:100', Rule::when(($input['minimum_members'] ?? null) !== null, 'gte:minimum_members')],
            'quota' => ['nullable', 'integer', 'min:1'],
            'registration_opens_at' => ['nullable', 'date'],
            'registration_closes_at' => ['nullable', 'date', 'after:registration_opens_at'],
            'competition_starts_at' => ['nullable', 'date'],
            'competition_ends_at' => ['nullable', 'date', 'after_or_equal:competition_starts_at'],
            'sort_order' => ['nullable', 'integer', 'min:0', 'max:32767'],
        ])->validate();

        $quotaPolicy = $data['quota_policy'] ?? ($competition === null ? 'unconfigured' : $competition->quota_policy);
        $quota = $data['quota'] ?? ($competition === null ? null : $competition->quota);
        if ($quotaPolicy === 'unlimited' && $quota !== null) {
            abort(422, 'Kapasitas tidak terbatas harus disimpan tanpa angka kuota.');
        }
        if ($quotaPolicy === 'finite' && $quota === null) {
            abort(422, 'Kebijakan kapasitas terbatas memerlukan nilai kuota.');
        }
        $editionYear = (int) Event::query()->whereKey($data['event_id'])->value('year');
        if (in_array($editionYear, (array) config('collectiva.unlimited_capacity_editions', []), true)
            && $quotaPolicy === 'finite') {
            abort(422, "Kapasitas edisi {$editionYear} ditetapkan tidak terbatas oleh penyelenggara dan hanya dapat diubah melalui proses yang disetujui.");
        }
        if ($input['finalist_selection_enabled'] ?? false) {
            abort(422, 'Pemilihan finalis dinonaktifkan sampai alur penilaian disahkan.');
        }
        if ($input['registration_enabled'] ?? false) {
            abort(422, 'Pendaftaran belum dapat diaktifkan sebelum seluruh gerbang privasi dan ketentuan wajib terpenuhi.');
        }
        if ($competition === null) {
            $data += [
                'registration_fee_idr' => 0,
                'quota_policy' => 'unconfigured',
                'team_size_configured' => false,
                'minimum_members_configured' => false,
                'eligibility_configured' => false,
                'eligible_school_levels' => [],
                'duplicate_registration_policy' => 'unconfigured',
                'registration_requirements_confirmed' => false,
                'maximum_members_includes_leader' => null,
                'teacher_advisor_required' => false,
                'game_id_required' => false,
                'instrument_roles_required' => false,
                'finalist_selection_enabled' => false,
                'registration_enabled' => false,
                'quota' => null,
            ];
        }

        return $data;
    }

    /** @param array<string, mixed>|null $metadata */
    private function audit(User $actor, string $action, Competition $competition, ?array $metadata = null): void
    {
        AdminAudit::create(['user_id' => $actor->id, 'action' => $action, 'subject_type' => Competition::class, 'subject_id' => $competition->id, 'metadata' => $metadata]);
    }
}
