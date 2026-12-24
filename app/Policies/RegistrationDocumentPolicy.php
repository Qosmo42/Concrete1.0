<?php

namespace App\Policies;

use App\Enums\RegistrationStatus;
use App\Enums\UserRole;
use App\Models\RegistrationDocument;
use App\Models\User;

class RegistrationDocumentPolicy
{
    public function view(User $user, RegistrationDocument $document): bool
    {
        return $user->canAccessAdministration()
            || ($user->hasRole(UserRole::Participant) && $document->registration()->where('user_id', $user->id)->retentionAccessible()->exists());
    }

    public function create(User $user): bool
    {
        return $user->hasRole(UserRole::Participant);
    }

    public function update(User $user, RegistrationDocument $document): bool
    {
        return $this->delete($user, $document);
    }

    public function delete(User $user, RegistrationDocument $document): bool
    {
        return $user->hasRole(UserRole::Participant)
            && $document->registration()->where('user_id', $user->id)->retentionAccessible()->where(function ($query): void {
                $query->where('status', RegistrationStatus::Draft->value)
                    ->orWhere(fn ($revision) => $revision->where('status', RegistrationStatus::RevisionRequired->value)
                        ->whereHas('competition', fn ($competition) => $competition->where('revision_deadline_at', '>', now())));
            })->exists();
    }
}
