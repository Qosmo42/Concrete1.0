<?php

namespace App\Policies;

use App\Enums\RegistrationStatus;
use App\Enums\RegistrationType;
use App\Enums\UserRole;
use App\Models\Registration;
use App\Models\User;

class RegistrationPolicy
{
    public function viewAny(User $user): bool
    {
        return $user->hasRole(UserRole::Participant) || $user->canAccessAdministration();
    }

    public function view(User $user, Registration $registration): bool
    {
        return $user->canAccessAdministration()
            || ($user->hasRole(UserRole::Participant) && $registration->user_id === $user->id
                && $registration->processing_restricted_at === null
                && $registration->competition?->event !== null
                && $registration->competition->event->officially_closed_at === null);
    }

    public function create(User $user): bool
    {
        return $user->hasRole(UserRole::Participant);
    }

    public function update(User $user, Registration $registration): bool
    {
        return $user->hasRole(UserRole::Participant)
            && $registration->user_id === $user->id
            && $registration->processing_restricted_at === null
            && $registration->competition?->event !== null
            && $registration->competition->event->officially_closed_at === null
            && ($registration->status === RegistrationStatus::Draft
                || ($registration->status === RegistrationStatus::RevisionRequired
                    && $registration->competition->revision_deadline_at !== null
                    && $registration->competition->revision_deadline_at->isFuture()));
    }

    public function submit(User $user, Registration $registration): bool
    {
        return $this->update($user, $registration);
    }

    public function createMember(User $user, Registration $registration): bool
    {
        return $this->update($user, $registration)
            && $registration->competition?->registration_type === RegistrationType::Team;
    }

    public function approve(User $user, Registration $registration): bool
    {
        return $user->canAccessAdministration();
    }

    public function reject(User $user, Registration $registration): bool
    {
        return $user->canAccessAdministration();
    }

    public function withdraw(User $user, Registration $registration): bool
    {
        return $user->canAccessAdministration();
    }

    public function requestWithdrawal(User $user, Registration $registration): bool
    {
        return $this->view($user, $registration)
            && $user->hasRole(UserRole::Participant)
            && $registration->user_id === $user->id
            && $registration->status === RegistrationStatus::Approved;
    }
}
