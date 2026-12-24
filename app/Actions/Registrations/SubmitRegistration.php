<?php

namespace App\Actions\Registrations;

use App\Enums\MemberRole;
use App\Enums\RegistrationStatus;
use App\Enums\RegistrationType;
use App\Enums\RequirementScope;
use App\Enums\RequirementType;
use App\Models\Competition;
use App\Models\CompetitionRequirement;
use App\Models\Registration;
use App\Models\RegistrationMember;
use App\Models\RegistrationStatusHistory;
use App\Notifications\RegistrationSubmittedNotification;
use App\Services\Documents\PrivateDocumentStorage;
use App\Services\RegistrationAvailability;
use App\Support\ApplicableLegalDocuments;
use App\Support\CompetitionWizardRules;
use App\Support\GoogleDriveVideoLink;
use App\Support\IndonesianRegions;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Validation\ValidationException;

class SubmitRegistration
{
    public function __construct(private readonly RegistrationAvailability $availability, private readonly PrivateDocumentStorage $privateStorage) {}

    public function assertReviewComplete(Registration $registration, Competition $competition): void
    {
        if ($competition->event?->slug !== 'plai-collectiva-2027') {
            return;
        }
        if ($registration->participation_agreed_at === null) {
            throw ValidationException::withMessages(['registration' => 'Persetujuan mengikuti perlombaan belum tercatat.']);
        }
        $registration->setRelation('competition', $competition);
        $registration->load(['members', 'documents']);
        $this->validateRegistration($registration, $competition);
        $this->validateRequiredDocuments($registration);
    }

    public function handle(Registration $registration, bool $competitionAgreement = false): Registration
    {
        $submitted = DB::transaction(function () use ($registration, $competitionAgreement): Registration {
            DB::select('select pg_advisory_xact_lock(2027, ?)', [$registration->competition->event_id]);
            $competition = Competition::query()->with('event')->lockForUpdate()->findOrFail($registration->competition_id);
            $locked = Registration::query()->with(['members', 'documents'])->lockForUpdate()->findOrFail($registration->id);

            if (! in_array($locked->status, [RegistrationStatus::Draft, RegistrationStatus::RevisionRequired], true)) {
                throw ValidationException::withMessages(['registration' => 'Pendaftaran ini sudah dikirim atau tidak dapat diubah.']);
            }
            if ($locked->status === RegistrationStatus::RevisionRequired
                && ($competition->revision_deadline_at === null || $competition->revision_deadline_at->lessThanOrEqualTo(now()))) {
                throw ValidationException::withMessages(['registration' => 'Batas waktu perbaikan belum dikonfirmasi atau telah berakhir.']);
            }

            $legal = app(ApplicableLegalDocuments::class);
            $documents = $legal->current();
            $missing = $legal->missing($locked->user);
            if ($documents['privacy'] === null || $documents['terms'] === null || $missing['privacy'] || $missing['terms']) {
                throw ValidationException::withMessages(['legal' => 'Dokumen legal yang berlaku harus disetujui sebelum pengiriman.']);
            }

            $availability = $this->availability->forCompetition($competition);
            if (! $availability['available']) {
                throw ValidationException::withMessages(['registration' => $availability['reason']]);
            }
            if ($locked->school_consent_declared_at === null
                || $locked->school_consent_sop_sha256 !== VerifySchoolConsent::sopHash()) {
                throw ValidationException::withMessages(['school_consent' => 'Pernyataan persetujuan melalui sekolah untuk SOP yang berlaku wajib dicatat sebelum pengiriman.']);
            }
            if ($competition->event?->slug === 'plai-collectiva-2027' && ! $competitionAgreement) {
                throw ValidationException::withMessages(['competitionAgreement' => 'Persetujuan mengikuti perlombaan wajib diberikan sebelum pengiriman.']);
            }

            $this->validateRegistration($locked, $competition);
            $this->validateRequiredDocuments($locked);

            $previousStatus = $locked->status->value;

            $locked->forceFill([
                'status' => RegistrationStatus::Submitted,
                'submitted_at' => now(),
                'reviewed_by' => null,
                'reviewed_at' => null,
                'review_notes' => null,
                'participation_agreed_at' => $competition->event?->slug === 'plai-collectiva-2027' ? now() : $locked->participation_agreed_at,
            ])->save();

            RegistrationStatusHistory::query()->create([
                'registration_id' => $locked->id,
                'from_status' => $previousStatus,
                'to_status' => RegistrationStatus::Submitted->value,
                'actor_user_id' => $locked->user_id,
            ]);

            DB::afterCommit(function () use ($locked): void {
                try {
                    $locked->user->notify(new RegistrationSubmittedNotification($locked->id));
                } catch (\Throwable) {
                    // A mail transport outage must not undo or duplicate a committed submission.
                    Log::warning('Registration submission notification could not be queued.');
                }
            });

            return $locked->load(['competition.event', 'members', 'documents']);
        }, attempts: 3);

        return $submitted;
    }

    private function validateRegistration(Registration $registration, Competition $competition): void
    {
        $members = $registration->members;
        $leaders = $members->filter(fn ($member): bool => $member->member_role === MemberRole::Leader);
        $mainRoster = $members->filter(fn ($member): bool => in_array($member->member_role, [MemberRole::Leader, MemberRole::Member], true));
        $substitutes = $members->filter(fn ($member): bool => $member->member_role === MemberRole::Substitute);
        $advisors = $members->filter(fn ($member): bool => $member->member_role === MemberRole::Advisor);

        if ($competition->event?->slug === 'plai-collectiva-2027') {
            if (! CompetitionWizardRules::matchesConfiguration($competition)) {
                throw ValidationException::withMessages(['registration' => 'Konfigurasi jumlah peserta kompetisi belum sesuai ketentuan edisi ini.']);
            }
            $provinceCode = $registration->province_code;
            $regencyCode = $registration->regency_code;
            $regions = app(IndonesianRegions::class);
            if (! is_string($provinceCode) || ! is_string($regencyCode) || ! $regions->contains($provinceCode, $regencyCode)
                || $registration->province !== $regions->provinces()[$provinceCode]
                || $registration->regency_city !== $regions->regencies($provinceCode)[$regencyCode]
                || blank($registration->school_address)) {
                throw ValidationException::withMessages(['identity' => 'Provinsi, kabupaten atau kota, dan alamat sekolah wajib dilengkapi dengan benar.']);
            }
        }

        if ($competition->registration_type === null || $leaders->count() !== 1) {
            throw ValidationException::withMessages(['members' => 'Data ketua peserta belum lengkap.']);
        }

        if ($competition->registration_type === RegistrationType::Individual && $mainRoster->count() !== 1) {
            throw ValidationException::withMessages(['members' => 'Perlombaan individu hanya menerima satu peserta.']);
        }

        if ($competition->registration_type === RegistrationType::Team && blank($registration->team_name)) {
            throw ValidationException::withMessages(['teamName' => 'Nama tim wajib diisi.']);
        }

        if ($competition->registration_type === RegistrationType::Team && $competition->minimum_members !== null && $mainRoster->count() < $competition->minimum_members) {
            throw ValidationException::withMessages(['members' => 'Tambahkan peserta utama hingga berjumlah '.$competition->minimum_members.'. Saat ini baru '.$mainRoster->count().'.']);
        }

        if ($competition->maximum_members !== null) {
            if ($competition->maximum_members_includes_leader === null) {
                throw ValidationException::withMessages(['members' => 'Ketentuan apakah batas tim mencakup ketua belum dikonfirmasi.']);
            }

            $counted = $competition->maximum_members_includes_leader ? $mainRoster->count() : $mainRoster->count() - 1;
            if ($counted > $competition->maximum_members) {
                throw ValidationException::withMessages(['members' => 'Jumlah peserta utama melebihi batas perlombaan.']);
            }
        }

        if ($competition->substitute_limit !== null && $substitutes->count() > $competition->substitute_limit) {
            throw ValidationException::withMessages(['members' => 'Jumlah pemain cadangan melebihi batas perlombaan.']);
        }
        if ($competition->substitutes_required === true && $substitutes->isEmpty()) {
            throw ValidationException::withMessages(['members' => 'Pemain cadangan wajib ditambahkan.']);
        }
        if ($competition->teacher_advisor_required && $advisors->count() !== 1) {
            throw ValidationException::withMessages(['members' => 'Satu guru pembimbing wajib didaftarkan.']);
        }
        if ($advisors->count() > 1) {
            throw ValidationException::withMessages(['members' => 'Hanya satu guru pembimbing yang dapat didaftarkan.']);
        }

        if (blank($registration->school_name) || blank($registration->province) || blank($registration->regency_city) || blank($registration->contact_phone)) {
            throw ValidationException::withMessages(['identity' => 'Nama sekolah, provinsi, kabupaten/kota, dan WhatsApp kontak wajib dilengkapi.']);
        }

        foreach ($members as $member) {
            if (in_array($member->member_role, [MemberRole::Leader, MemberRole::Member, MemberRole::Substitute], true)) {
                if (blank($member->nisn) || blank($member->school_name) || $member->school_level === null || ! in_array($member->school_level->value, ['sma', 'smk', 'ma', 'sederajat'], true)) {
                    throw ValidationException::withMessages(['members' => 'Nama, NISN, sekolah, dan jenjang SMA/SMK/MA/sederajat wajib dilengkapi untuk setiap pemain.']);
                }
                if ($competition->event?->slug === 'plai-collectiva-2027' && ! in_array($member->school_level->value, ['sma', 'smk', 'ma'], true)) {
                    throw ValidationException::withMessages(['members' => 'Jenjang peserta harus SMA, SMK, atau MA.']);
                }
                if ($competition->game_id_required && blank($member->game_id)) {
                    throw ValidationException::withMessages(['members' => 'Game ID wajib dilengkapi untuk setiap pemain dan cadangan.']);
                }
                if ($competition->server_zone_id_required === true && blank($member->game_server_id)) {
                    throw ValidationException::withMessages(['members' => 'ID server atau zona game wajib dilengkapi.']);
                }
                if ($competition->event->year === 2027 && $competition->slug === 'plai-clash'
                    && (! preg_match('/^[0-9]+$/D', (string) $member->game_id)
                        || ! preg_match('/^[0-9]+$/D', (string) $member->game_server_id))) {
                    throw ValidationException::withMessages(['members' => 'User ID dan Zone ID Mobile Legends harus berisi angka untuk setiap pemain, termasuk cadangan.']);
                }
                if ($competition->event?->slug === 'plai-collectiva-2027' && $competition->slug === 'plai-clash' && blank($member->game_nickname)) {
                    throw ValidationException::withMessages(['members' => 'Nickname Mobile Legends wajib dilengkapi untuk setiap pemain dan cadangan.']);
                }
                if ($competition->instrument_roles_required && empty($member->instrument_roles)) {
                    throw ValidationException::withMessages(['members' => 'Instrumen atau peran setiap anggota band wajib dilengkapi.']);
                }
            }
            if ($member->member_role === MemberRole::Advisor
                && (blank($member->nip) || ($competition->event->slug === 'plai-collectiva-2027' && blank($member->school_name)))) {
                throw ValidationException::withMessages(['members' => 'Nama sekolah dan NIP guru pembimbing wajib dilengkapi.']);
            }
            if ($competition->event?->slug === 'plai-collectiva-2027' && $member->member_role === MemberRole::Advisor
                && (! in_array($member->advisor_school_status, ['negeri', 'swasta'], true) || blank($member->advisor_phone))) {
                throw ValidationException::withMessages(['members' => 'Status sekolah dan WhatsApp guru pendamping wajib dilengkapi.']);
            }
        }

        $students = $members->filter(fn ($member): bool => in_array($member->member_role, [MemberRole::Leader, MemberRole::Member, MemberRole::Substitute], true));
        $nisns = $students->pluck('nisn')->map(fn ($nisn): string => trim((string) $nisn));
        if ($nisns->unique()->count() !== $nisns->count()) {
            throw ValidationException::withMessages(['members' => 'NISN yang sama tidak boleh digunakan oleh dua anggota tim.']);
        }
        if ($competition->event->year === 2027 && $competition->slug === 'plai-clash') {
            $gameAccounts = $students->map(fn ($member): string => trim((string) $member->game_id).':'.trim((string) $member->game_server_id));
            if ($gameAccounts->unique()->count() !== $gameAccounts->count()) {
                throw ValidationException::withMessages(['members' => 'Kombinasi User ID dan Zone ID Mobile Legends harus berbeda untuk setiap pemain.']);
            }
        }
        $elsewhere = RegistrationMember::query()->whereIn('nisn', $nisns->all())
            ->whereIn('member_role', [MemberRole::Leader->value, MemberRole::Member->value, MemberRole::Substitute->value])
            ->whereHas('registration', fn ($query) => $query->whereKeyNot($registration->id)
                ->whereIn('status', [RegistrationStatus::Submitted->value, RegistrationStatus::RevisionRequired->value, RegistrationStatus::Approved->value])
                ->whereHas('competition', fn ($competitionQuery) => $competitionQuery->where('event_id', $competition->event_id)))
            ->exists();
        if ($elsewhere) {
            throw ValidationException::withMessages(['members' => 'NISN peserta sudah tercatat pada pendaftaran lain dalam edisi ini. Hubungi panitia jika datanya perlu diperiksa.']);
        }
    }

    private function validateRequiredDocuments(Registration $registration): void
    {
        $disk = $this->privateStorage->disk();
        $registration->setRelation('documents', $registration->documents->filter(
            fn ($document): bool => $document->disk === $this->privateStorage->name() && $disk->exists($document->file_path)
        ));
        if ($registration->competition->event?->slug === 'plai-collectiva-2027' && $registration->competition->slug === 'plai-sonic') {
            $url = $registration->audition_drive_url;
            if ($url !== null && ! GoogleDriveVideoLink::valid($url)) {
                throw ValidationException::withMessages(['documents' => 'Tautan video Google Drive tidak valid.']);
            }
            $video = $registration->competition->requirements()->where('name', 'Video Audisi Band')->first();
            $cleanVideo = $video !== null && $registration->documents->contains(fn ($document): bool => $document->competition_requirement_id === $video->id
                && $document->registration_member_id === null && $document->upload_status === 'uploaded'
                && $document->security_status === 'clean' && $document->mime_type === 'video/mp4' && $document->file_size <= 209715200);
            if (! $cleanVideo && $url === null) {
                throw ValidationException::withMessages(['documents' => 'Unggah video audisi MP4 atau berikan tautan Google Drive.']);
            }
        }
        $requirements = $registration->competition->requirements()
            ->where('is_required', true)
            ->where('type', RequirementType::Document->value)
            ->get();

        $groups = $requirements->whereNotNull('group_key')->groupBy('group_key');
        foreach ($groups as $groupRequirements) {
            $oneOptionComplete = $groupRequirements->groupBy('group_option')->contains(function ($optionRequirements) use ($registration): bool {
                return $optionRequirements->every(fn ($requirement): bool => $this->requirementDocumentsComplete($registration, $requirement));
            });
            if (! $oneOptionComplete) {
                throw ValidationException::withMessages(['documents' => 'Pilih dan lengkapi salah satu opsi dokumen persyaratan.']);
            }
        }

        foreach ($requirements->whereNull('group_key') as $requirement) {
            if ($requirement->applies_to === RequirementScope::Registration) {
                $exists = $registration->documents->contains(fn ($document): bool => $document->competition_requirement_id === $requirement->id && $document->registration_member_id === null && $document->upload_status === 'uploaded' && $document->security_status === 'clean');
                if (! $exists) {
                    throw ValidationException::withMessages(['documents' => 'Dokumen wajib belum diunggah.']);
                }

                continue;
            }

            $applicableMembers = collect();
            if (in_array($requirement->applies_to, [RequirementScope::Participant, RequirementScope::Member], true)) {
                $applicableMembers = $registration->members->filter(fn ($member): bool => in_array($member->member_role, [MemberRole::Leader, MemberRole::Member], true));
            } elseif ($requirement->applies_to === RequirementScope::Advisor) {
                $applicableMembers = $registration->members->filter(fn ($member): bool => $member->member_role === MemberRole::Advisor);
            } elseif ($requirement->applies_to === RequirementScope::Substitute) {
                $applicableMembers = $registration->members->filter(fn ($member): bool => $member->member_role === MemberRole::Substitute);
            }

            foreach ($applicableMembers as $member) {
                $exists = $registration->documents->contains(fn ($document): bool => $document->competition_requirement_id === $requirement->id && $document->registration_member_id === $member->id && $document->upload_status === 'uploaded' && $document->security_status === 'clean');
                if (! $exists) {
                    throw ValidationException::withMessages(['documents' => $requirement->name.' untuk '.$member->full_name.' belum diunggah atau belum lolos pemeriksaan keamanan.']);
                }
            }
        }
    }

    private function requirementDocumentsComplete(Registration $registration, CompetitionRequirement $requirement): bool
    {
        if ($requirement->applies_to === RequirementScope::Registration) {
            return $registration->documents->contains(fn ($document): bool => $document->competition_requirement_id === $requirement->id
                && $document->registration_member_id === null && $document->upload_status === 'uploaded' && $document->security_status === 'clean');
        }

        $roles = match ($requirement->applies_to) {
            RequirementScope::Advisor => [MemberRole::Advisor],
            RequirementScope::Substitute => [MemberRole::Substitute],
            default => [MemberRole::Leader, MemberRole::Member],
        };
        $members = $registration->members->filter(fn ($member): bool => in_array($member->member_role, $roles, true));

        return $members->every(fn ($member): bool => $registration->documents->contains(fn ($document): bool => $document->competition_requirement_id === $requirement->id
            && $document->registration_member_id === $member->id && $document->upload_status === 'uploaded' && $document->security_status === 'clean'));
    }
}
