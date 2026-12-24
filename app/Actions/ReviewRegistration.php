<?php

namespace App\Actions;

use App\Actions\Registrations\SubmitRegistration;
use App\Actions\Registrations\VerifySchoolConsent;
use App\Enums\DocumentReviewStatus;
use App\Enums\MemberRole;
use App\Enums\RegistrationStatus;
use App\Enums\RequirementScope;
use App\Enums\RequirementType;
use App\Models\AdminAudit;
use App\Models\Competition;
use App\Models\Registration;
use App\Models\RegistrationDocument;
use App\Models\RegistrationStatusHistory;
use App\Models\User;
use App\Notifications\RegistrationStatusChangedNotification;
use App\Services\Documents\PrivateDocumentStorage;
use App\Support\GoogleDriveVideoLink;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\ValidationException;

class ReviewRegistration
{
    public function __construct(private PrivateDocumentStorage $privateStorage, private VerifySchoolConsent $schoolConsent) {}

    public function verifyAuditionLink(User $actor, Registration $registration): void
    {
        Gate::forUser($actor)->authorize('approve', $registration);
        DB::transaction(function () use ($actor, $registration): void {
            $locked = Registration::query()->with('competition.event')->lockForUpdate()->findOrFail($registration->id);
            Gate::forUser($actor)->authorize('approve', $locked);
            if ($locked->status !== RegistrationStatus::Submitted || $locked->competition->event?->slug !== 'plai-collectiva-2027'
                || $locked->competition->slug !== 'plai-sonic' || ! is_string($locked->audition_drive_url)
                || ! GoogleDriveVideoLink::valid($locked->audition_drive_url)) {
                throw ValidationException::withMessages(['registration' => 'Tautan video audisi belum tersedia untuk diverifikasi.']);
            }
            $locked->forceFill(['audition_drive_reviewed_by' => $actor->id, 'audition_drive_reviewed_at' => now()])->save();
            AdminAudit::create(['user_id' => $actor->id, 'action' => 'registration.audition_link_verified',
                'subject_type' => Registration::class, 'subject_id' => $locked->id]);
        }, attempts: 3);
    }

    public function execute(User $actor, Registration $registration, RegistrationStatus $status, ?string $note = null): void
    {
        abort_unless(in_array($status, [RegistrationStatus::Approved, RegistrationStatus::Rejected, RegistrationStatus::RevisionRequired], true), 422);
        Gate::forUser($actor)->authorize($status === RegistrationStatus::Approved ? 'approve' : 'reject', $registration);

        if ($status !== RegistrationStatus::Approved) {
            Validator::make(['note' => $note], ['note' => ['required', 'string', 'min:10', 'max:3000']])->validate();
        }

        DB::transaction(function () use ($actor, $registration, $status, $note): void {
            $competition = Competition::query()->with('event')->lockForUpdate()->findOrFail($registration->competition_id);
            $locked = Registration::query()->lockForUpdate()->findOrFail($registration->id);
            if ($locked->status !== RegistrationStatus::Submitted) {
                throw ValidationException::withMessages(['registration' => 'Pendaftaran ini sudah ditinjau atau tidak berada dalam antrean verifikasi.']);
            }
            if ($competition->quota_policy !== 'unlimited' || $competition->quota !== null) {
                throw ValidationException::withMessages(['registration' => 'Tinjauan memerlukan kebijakan kapasitas tidak terbatas yang telah disetujui.']);
            }
            if ($status === RegistrationStatus::Approved) {
                if ($competition->event?->year === 2027 && ! $this->schoolConsent->isCurrentVerified($locked)) {
                    throw ValidationException::withMessages(['registration' => 'Verifikasi persetujuan melalui sekolah belum lengkap atau perlu diperbarui.']);
                }
                $documents = $locked->documents()->get(['id', 'disk', 'file_path', 'upload_status', 'security_status']);
                $privateDisk = $this->privateStorage->disk();
                if ($documents->isEmpty() || $documents->contains(fn (RegistrationDocument $document): bool => $document->disk !== $this->privateStorage->name() || $document->upload_status !== 'uploaded' || $document->security_status !== 'clean' || ! $privateDisk->exists($document->file_path))) {
                    throw ValidationException::withMessages(['registration' => 'Persetujuan ditahan sampai dokumen yang dikirim memiliki status pemeriksaan keamanan aman.']);
                }
                if ($competition->event?->year === 2027) {
                    $delegation = $competition->requirements()->where('name', 'Surat Delegasi Sekolah')->first();
                    $letter = $delegation === null ? null : $locked->documents()
                        ->where('competition_requirement_id', $delegation->id)
                        ->whereNull('registration_member_id')
                        ->first();
                    if ($letter?->review_status !== DocumentReviewStatus::Accepted->value) {
                        throw ValidationException::withMessages(['registration' => 'Surat Delegasi Sekolah harus diverifikasi dan diterima panitia sebelum pendaftaran disetujui.']);
                    }
                    if ($competition->event->slug === 'plai-collectiva-2027') {
                        app(SubmitRegistration::class)->assertReviewComplete($locked, $competition);
                        $this->assertRequiredDocumentsReviewed($locked, $competition);
                        if ($competition->slug === 'plai-sonic') {
                            $videoRequirement = $competition->requirements()->where('name', 'Video Audisi Band')->first();
                            $videoAccepted = $videoRequirement !== null && $locked->documents()
                                ->where('competition_requirement_id', $videoRequirement->id)->whereNull('registration_member_id')
                                ->where('upload_status', 'uploaded')->where('security_status', 'clean')->where('review_status', 'accepted')->exists();
                            $linkAccepted = is_string($locked->audition_drive_url) && GoogleDriveVideoLink::valid($locked->audition_drive_url)
                                && $locked->audition_drive_reviewed_by !== null && $locked->audition_drive_reviewed_at !== null;
                            if (! $videoAccepted && ! $linkAccepted) {
                                throw ValidationException::withMessages(['registration' => 'Video audisi atau tautan Google Drive harus ditinjau sebelum persetujuan.']);
                            }
                        }
                        $scopes = ['Pas Foto Peserta' => RequirementScope::Participant, 'Kartu Pelajar Peserta' => RequirementScope::Participant];
                        $scopes['Pas Foto Guru Pendamping'] = RequirementScope::Advisor;
                        if ($competition->slug === 'plai-clash') {
                            $scopes['Pas Foto Cadangan'] = RequirementScope::Substitute;
                            $scopes['Kartu Pelajar Cadangan'] = RequirementScope::Substitute;
                        }
                        $requirements = $competition->requirements()->whereIn('name', array_keys($scopes))->get();
                        if ($requirements->count() !== count($scopes)
                            || $requirements->contains(fn ($requirement): bool => ! $requirement->is_required || $requirement->applies_to !== $scopes[$requirement->name])) {
                            throw ValidationException::withMessages(['registration' => 'Persyaratan identitas per peserta belum lengkap.']);
                        }
                        $memberDocuments = $locked->documents()->whereIn('competition_requirement_id', $requirements->pluck('id'))->get();
                        foreach ($requirements as $requirement) {
                            $roles = match ($scopes[$requirement->name]) {
                                RequirementScope::Substitute => [MemberRole::Substitute],
                                RequirementScope::Advisor => [MemberRole::Advisor],
                                default => [MemberRole::Leader, MemberRole::Member],
                            };
                            foreach ($locked->members()->whereIn('member_role', array_map(fn (MemberRole $role): string => $role->value, $roles))->get() as $member) {
                                if (! $memberDocuments->contains(fn (RegistrationDocument $document): bool => $document->competition_requirement_id === $requirement->id
                                    && $document->registration_member_id === $member->id
                                    && $document->upload_status === 'uploaded' && $document->security_status === 'clean'
                                    && $document->review_status === DocumentReviewStatus::Accepted->value)) {
                                    throw ValidationException::withMessages(['registration' => 'Pas foto dan kartu pelajar setiap peserta wajib ditinjau dan diterima sebelum pendaftaran disetujui.']);
                                }
                            }
                        }
                    }
                }
            }
            if ($status === RegistrationStatus::RevisionRequired && ($competition->revision_deadline_at === null || $competition->revision_deadline_at->lessThanOrEqualTo(now()))) {
                throw ValidationException::withMessages(['registration' => 'Batas waktu revisi belum dikonfirmasi atau telah lewat.']);
            }

            RegistrationStatusHistory::query()->create([
                'registration_id' => $locked->id,
                'from_status' => $locked->status->value,
                'to_status' => $status->value,
                'actor_user_id' => $actor->id,
                'participant_visible_note' => $status === RegistrationStatus::RevisionRequired ? $note : null,
            ]);
            $locked->forceFill([
                'status' => $status,
                'reviewed_by' => $actor->id,
                'reviewed_at' => now(),
                'review_notes' => $status === RegistrationStatus::Approved ? null : $note,
            ])->save();
            AdminAudit::create([
                'user_id' => $actor->id,
                'action' => 'registration.'.match ($status) {
                    RegistrationStatus::Approved => 'approved',
                    RegistrationStatus::RevisionRequired => 'revision_requested',
                    RegistrationStatus::Rejected => 'rejected',
                },
                'subject_type' => Registration::class,
                'subject_id' => $locked->id,
            ]);
            DB::afterCommit(function () use ($locked, $status): void {
                try {
                    $locked->user->notify(new RegistrationStatusChangedNotification($locked->id, $status));
                } catch (\Throwable) {
                    Log::warning('Registration status notification could not be queued.');
                }
            });
        }, attempts: 3);
    }

    private function assertRequiredDocumentsReviewed(Registration $registration, Competition $competition): void
    {
        $requirements = $competition->requirements()->where('type', RequirementType::Document->value)->where('is_required', true)->get();
        if ($competition->slug === 'plaithon') {
            $proposal = $requirements->where('name', 'Proposal Inovasi');
            $integrity = $requirements->where('group_key', 'hackathon_integrity');
            $combined = $integrity->where('group_option', 'combined')->where('group_part', 'combined')->isNotEmpty();
            $separate = $integrity->where('group_option', 'separate')->pluck('group_part')->unique();
            if ($proposal->count() !== 1 || (! $combined && (! $separate->contains('pact') || ! $separate->contains('ai_usage_log')))) {
                throw ValidationException::withMessages(['registration' => 'Persyaratan proposal dan integritas belum dikonfigurasi lengkap.']);
            }
        }
        $documents = $registration->documents()->get();
        $members = $registration->members()->get();
        $accepted = function ($requirement) use ($documents, $members): bool {
            $matching = $documents->where('competition_requirement_id', $requirement->id)
                ->where('upload_status', 'uploaded')->where('security_status', 'clean')->where('review_status', 'accepted');
            if ($requirement->applies_to === RequirementScope::Registration) {
                return $matching->contains(fn ($document): bool => $document->registration_member_id === null);
            }
            $roles = match ($requirement->applies_to) {
                RequirementScope::Advisor => [MemberRole::Advisor],
                RequirementScope::Substitute => [MemberRole::Substitute],
                default => [MemberRole::Leader, MemberRole::Member],
            };

            return $members->filter(fn ($member): bool => in_array($member->member_role, $roles, true))
                ->every(fn ($member): bool => $matching->contains(fn ($document): bool => $document->registration_member_id === $member->id));
        };
        foreach ($requirements->whereNull('group_key') as $requirement) {
            if (! $accepted($requirement)) {
                throw ValidationException::withMessages(['registration' => 'Semua dokumen wajib harus diterima panitia sebelum persetujuan.']);
            }
        }
        foreach ($requirements->whereNotNull('group_key')->groupBy('group_key') as $group) {
            if (! $group->groupBy('group_option')->contains(fn ($option): bool => $option->every($accepted))) {
                throw ValidationException::withMessages(['registration' => 'Dokumen wajib yang berkelompok harus diterima panitia sebelum persetujuan.']);
            }
        }
    }
}
