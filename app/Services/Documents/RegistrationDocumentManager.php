<?php

namespace App\Services\Documents;

use App\Enums\DocumentReviewStatus;
use App\Enums\DocumentSecurityStatus;
use App\Enums\RegistrationStatus;
use App\Models\Competition;
use App\Models\CompetitionRequirement;
use App\Models\Registration;
use App\Models\RegistrationDocument;
use App\Models\RegistrationDocumentVersion;
use App\Models\RegistrationMember;
use App\Services\RegistrationAvailability;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class RegistrationDocumentManager
{
    public function __construct(private DocumentFileInspector $inspector, private DocumentScanner $scanner, private PrivateDocumentStorage $privateStorage, private RegistrationAvailability $availability) {}

    public function finalize(Registration $registration, CompetitionRequirement $requirement, ?RegistrationMember $member, string $sourcePath, string $originalName, int $userId): RegistrationDocument
    {
        if ($requirement->competition_id !== $registration->competition_id) {
            throw ValidationException::withMessages(['requirementId' => 'Persyaratan tidak sesuai dengan perlombaan.']);
        }
        $metadata = $this->inspector->inspectPath($sourcePath, $originalName, $requirement);
        $security = $this->scanner->inspect($sourcePath);
        $diskName = $this->privateStorage->name();
        $disk = $this->privateStorage->disk();
        $cleanName = preg_replace('/[\x00-\x1F\x7F]/u', '', basename(str_replace('\\', '/', $originalName))) ?: 'document';
        $cleanName = Str::limit($cleanName, 250, '');
        $folder = $security === DocumentSecurityStatus::Clean ? 'registrations' : '.quarantine/registrations';
        $newPath = $folder.'/'.$registration->id.'/'.Str::uuid().'.'.$metadata['extension'];
        $stream = fopen($sourcePath, 'rb');
        if ($stream === false) {
            throw ValidationException::withMessages(['file' => 'Berkas gagal dibaca.']);
        }
        $stored = $disk->put($newPath, $stream);
        fclose($stream);
        if (! $stored) {
            throw ValidationException::withMessages(['file' => 'Berkas gagal disimpan secara privat.']);
        }

        $oldPath = null;
        try {
            $document = DB::transaction(function () use ($registration, $requirement, $member, $metadata, $security, $diskName, $newPath, $cleanName, $userId, &$oldPath): RegistrationDocument {
                $competition = Competition::query()->with('event')->lockForUpdate()->findOrFail($registration->competition_id);
                $locked = Registration::query()->lockForUpdate()->findOrFail($registration->id);
                if ($locked->user_id !== $userId || ! in_array($locked->status, [RegistrationStatus::Draft, RegistrationStatus::RevisionRequired], true)) {
                    abort(403);
                }
                $availability = $this->availability->forCompetition($competition);
                if (! $availability['available']) {
                    throw ValidationException::withMessages(['registration' => $availability['reason']]);
                }
                $query = $locked->documents()->where('competition_requirement_id', $requirement->id);
                $member === null ? $query->whereNull('registration_member_id') : $query->where('registration_member_id', $member->id);
                $existing = $query->lockForUpdate()->first();

                if ($existing !== null) {
                    RegistrationDocumentVersion::query()->create([
                        'registration_document_id' => $existing->id,
                        'replaced_by_user_id' => $userId,
                        'sha256' => $existing->sha256,
                        'mime_type' => $existing->mime_type,
                        'file_size' => $existing->file_size,
                        'replaced_at' => now(),
                    ]);
                    $oldPath = $existing->file_path;
                    $existing->fill([
                        'disk' => $diskName, 'file_path' => $newPath, 'original_filename' => $cleanName,
                        'mime_type' => $metadata['mime'], 'file_size' => $metadata['size'], 'sha256' => $metadata['sha256'],
                        'upload_status' => 'uploaded', 'security_status' => $security->value, 'security_checked_at' => now(),
                        'review_status' => DocumentReviewStatus::Pending->value, 'reviewed_by' => null, 'reviewed_at' => null, 'review_notes' => null, 'uploaded_at' => now(),
                    ])->save();

                    return $existing;
                }

                return $locked->documents()->create([
                    'competition_id' => $locked->competition_id, 'competition_requirement_id' => $requirement->id,
                    'registration_member_id' => $member?->id, 'disk' => $diskName, 'file_path' => $newPath,
                    'original_filename' => $cleanName, 'mime_type' => $metadata['mime'], 'file_size' => $metadata['size'],
                    'sha256' => $metadata['sha256'], 'upload_status' => 'uploaded', 'security_status' => $security->value,
                    'security_checked_at' => now(), 'review_status' => DocumentReviewStatus::Pending->value, 'uploaded_at' => now(),
                ]);
            }, attempts: 3);
        } catch (\Throwable $exception) {
            $disk->delete($newPath);
            throw $exception;
        }

        if ($oldPath !== null) {
            DB::afterCommit(fn () => $disk->delete($oldPath));
        }

        return $document;
    }
}
