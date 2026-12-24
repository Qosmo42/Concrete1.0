<?php

namespace App\Actions\Registrations;

use App\Enums\MemberRole;
use App\Enums\RegistrationStatus;
use App\Models\AdminAudit;
use App\Models\LegalDocumentVersion;
use App\Models\Registration;
use App\Models\RegistrationDocument;
use App\Models\User;
use App\Services\Documents\PrivateDocumentStorage;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\ValidationException;

class VerifySchoolConsent
{
    public function __construct(private PrivateDocumentStorage $storage) {}

    public static function sopHash(): string
    {
        $document = LegalDocumentVersion::current('school_consent');
        abort_unless($document !== null, 422, 'SOP persetujuan sekolah belum diterbitkan.');

        return hash('sha256', $document->content);
    }

    public function declare(User $actor, Registration $registration): void
    {
        abort_unless($registration->user_id === $actor->id, 403);
        DB::transaction(function () use ($actor, $registration): void {
            $locked = Registration::query()->lockForUpdate()->findOrFail($registration->id);
            abort_unless($locked->user_id === $actor->id, 403);
            if ($locked->school_consent_declared_at !== null) {
                return;
            }
            $locked->forceFill([
                'school_consent_declared_at' => now(), 'school_consent_declared_by' => $actor->id,
                'school_consent_sop_sha256' => self::sopHash(),
            ])->save();
        });
    }

    /** @param array<string, mixed> $input */
    public function review(User $actor, Registration $registration, array $input): void
    {
        Gate::forUser($actor)->authorize('approve', $registration);
        $data = Validator::make($input, [
            'status' => ['required', 'in:verified,clarification_required,rejected'],
            'schools_covered' => ['required', 'boolean'],
            'guardian_evidence_at_school' => ['required', 'boolean'],
            'adult_self_consent_checked' => ['required', 'boolean'],
            'privacy_information_provided' => ['required', 'boolean'],
            'clarification_reference' => ['nullable', 'string', 'max:255'],
        ])->validate();

        DB::transaction(function () use ($actor, $registration, $data): void {
            $locked = Registration::query()->with('competition.event')->lockForUpdate()->findOrFail($registration->id);
            if ($locked->status === RegistrationStatus::Withdrawn || $locked->competition->event?->officially_closed_at !== null) {
                throw ValidationException::withMessages(['consent' => 'Verifikasi tidak dapat diubah setelah pengunduran diri atau penutupan edisi.']);
            }
            $document = $this->delegation($locked);
            $this->validateDocument($document);
            if ($locked->school_consent_declared_at === null || $locked->school_consent_sop_sha256 !== self::sopHash()) {
                throw ValidationException::withMessages(['consent' => 'Pernyataan ketua tim untuk SOP yang berlaku belum tercatat.']);
            }
            if ($this->schoolCount($locked) < 1 || $locked->members()->whereIn('member_role', [MemberRole::Leader->value, MemberRole::Member->value, MemberRole::Substitute->value])
                ->where(fn ($query) => $query->whereNull('school_name')->orWhere('school_name', ''))->exists()) {
                throw ValidationException::withMessages(['consent' => 'Sekolah setiap peserta harus teridentifikasi untuk pemeriksaan surat delegasi.']);
            }
            if ($data['status'] === 'verified' && (! $data['schools_covered'] || ! $data['guardian_evidence_at_school']
                || ! $data['adult_self_consent_checked'] || ! $data['privacy_information_provided'])) {
                throw ValidationException::withMessages(['consent' => 'Seluruh pemeriksaan sekolah dan persetujuan harus dikonfirmasi.']);
            }
            if ($data['status'] !== 'verified' && blank($data['clarification_reference'] ?? null)) {
                throw ValidationException::withMessages(['clarification_reference' => 'Rujukan klarifikasi atau eskalasi wajib dicatat.']);
            }
            $attributes = [
                'delegation_document_id' => $document->id, 'delegation_sha256' => $document->sha256,
                'roster_sha256' => $this->rosterHash($locked), 'status' => $data['status'],
                'schools_covered' => $data['schools_covered'],
                'guardian_evidence_at_school' => $data['guardian_evidence_at_school'],
                'adult_self_consent_checked' => $data['adult_self_consent_checked'],
                'privacy_information_provided' => $data['privacy_information_provided'],
                'verified_by' => $actor->id, 'verified_at' => now(),
                'clarification_reference' => $data['clarification_reference'] ?? null, 'updated_at' => now(),
            ];
            DB::table('school_consent_verifications')->updateOrInsert(['registration_id' => $locked->id], $attributes + ['created_at' => now()]);
            $locked->forceFill(['processing_restricted_at' => $data['status'] === 'rejected' ? now() : null])->save();
            AdminAudit::create(['user_id' => $actor->id, 'action' => 'registration.school_consent_'.$data['status'],
                'subject_type' => Registration::class, 'subject_id' => $locked->id,
                'metadata' => ['delegation_document_id' => $document->id, 'school_count' => $this->schoolCount($locked)]]);
        }, attempts: 3);
    }

    public function isCurrentVerified(Registration $registration): bool
    {
        $verification = DB::table('school_consent_verifications')->where('registration_id', $registration->id)->first();
        if ($verification === null || $verification->status !== 'verified'
            || $registration->processing_restricted_at !== null
            || $registration->school_consent_sop_sha256 !== self::sopHash()) {
            return false;
        }
        try {
            $document = $this->delegation($registration);
            $this->validateDocument($document);
        } catch (ValidationException) {
            return false;
        }

        return $verification->delegation_document_id === $document->id
            && $verification->delegation_sha256 === $document->sha256
            && $verification->roster_sha256 === $this->rosterHash($registration)
            && $verification->schools_covered && $verification->guardian_evidence_at_school
            && $verification->adult_self_consent_checked && $verification->privacy_information_provided;
    }

    public function schoolCount(Registration $registration): int
    {
        return $registration->members()->whereIn('member_role', [MemberRole::Leader->value, MemberRole::Member->value, MemberRole::Substitute->value])
            ->whereNotNull('school_name')->distinct()->count('school_name');
    }

    private function delegation(Registration $registration): RegistrationDocument
    {
        $requirement = $registration->competition->requirements()->where('name', 'Surat Delegasi Sekolah')->first();
        $document = $requirement === null ? null : $registration->documents()
            ->where('competition_requirement_id', $requirement->id)->whereNull('registration_member_id')->first();
        if ($document === null) {
            throw ValidationException::withMessages(['delegation' => 'Surat Delegasi Sekolah belum tersedia.']);
        }

        return $document;
    }

    private function validateDocument(RegistrationDocument $document): void
    {
        $disk = $this->storage->disk();
        if ($document->disk !== $this->storage->name() || $document->mime_type !== 'application/pdf'
            || $document->file_size > 20971520 || $document->upload_status !== 'uploaded'
            || $document->security_status !== 'clean' || $document->review_status !== 'accepted'
            || ! is_string($document->sha256)
            || ! str_starts_with($document->file_path, 'registrations/'.$document->registration_id.'/')
            || str_contains($document->file_path, '..') || str_contains($document->file_path, '\\')
            || ! $disk->exists($document->file_path)) {
            throw ValidationException::withMessages(['delegation' => 'Surat delegasi harus berupa PDF privat yang aman dan sudah diterima.']);
        }
        $path = $disk->path($document->file_path);
        $actual = hash_file('sha256', $path);
        if (! is_string($actual) || ! hash_equals($document->sha256, $actual)
            || filesize($path) !== $document->file_size) {
            throw ValidationException::withMessages(['delegation' => 'Integritas surat delegasi tidak sesuai.']);
        }
    }

    private function rosterHash(Registration $registration): string
    {
        $rows = $registration->members()->whereIn('member_role', [MemberRole::Leader->value, MemberRole::Member->value, MemberRole::Substitute->value])
            ->orderBy('id')->get(['id', 'full_name', 'nisn', 'school_name', 'member_role'])
            ->map(fn ($member): array => [$member->id, $member->full_name, $member->nisn, $member->school_name, $member->member_role->value])->all();

        return hash('sha256', json_encode($rows, JSON_THROW_ON_ERROR));
    }
}
