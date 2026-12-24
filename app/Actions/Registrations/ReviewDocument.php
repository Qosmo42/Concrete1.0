<?php

namespace App\Actions\Registrations;

use App\Enums\DocumentReviewStatus;
use App\Models\AdminAudit;
use App\Models\Registration;
use App\Models\RegistrationDocument;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Validator;

class ReviewDocument
{
    public function execute(User $actor, Registration $registration, RegistrationDocument $document, string $status, ?string $notes): void
    {
        abort_unless($actor->canAccessAdministration(), 403);
        abort_unless($document->registration_id === $registration->id, 404);
        Gate::forUser($actor)->authorize('view', $registration);
        Validator::make(['status' => $status, 'notes' => $notes], [
            'status' => ['required', 'string', 'in:accepted,rejected'],
            'notes' => ['nullable', 'string', 'max:2000'],
        ])->validate();

        DB::transaction(function () use ($actor, $registration, $document, $status, $notes): void {
            $lockedRegistration = Registration::query()->lockForUpdate()->findOrFail($registration->id);
            $lockedDocument = $lockedRegistration->documents()->lockForUpdate()->findOrFail($document->id);
            abort_unless($lockedDocument->security_status === 'clean' && $lockedDocument->upload_status === 'uploaded', 423, 'Berkas harus lolos pemeriksaan keamanan sebelum ditinjau.');
            $lockedDocument->forceFill([
                'review_status' => DocumentReviewStatus::from($status),
                'reviewed_by' => $actor->id,
                'reviewed_at' => now(),
                'review_notes' => $notes,
            ])->save();
            AdminAudit::create([
                'user_id' => $actor->id,
                'action' => 'registration.document_review_'.$status,
                'subject_type' => RegistrationDocument::class,
                'subject_id' => $document->id,
            ]);
        }, attempts: 3);
    }
}
