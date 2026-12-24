<?php

namespace App\Policies;

use App\Enums\MemberRole;
use App\Enums\RegistrationStatus;
use App\Enums\UserRole;
use App\Models\RegistrationMember;
use App\Models\User;

class RegistrationMemberPolicy
{
    public function view(User $user, RegistrationMember $member): bool
    {
        return $user->canAccessAdministration()
            || ($user->hasRole(UserRole::Participant) && $member->registration()->where('user_id', $user->id)->retentionAccessible()->exists());
    }

    public function create(User $user): bool
    {
        return $user->hasRole(UserRole::Participant);
    }

    public function update(User $user, RegistrationMember $member): bool
    {
        return $user->hasRole(UserRole::Participant)
            && $member->registration()->where('user_id', $user->id)->retentionAccessible()->where(function ($query): void {
                $query->where('status', RegistrationStatus::Draft->value)
                    ->orWhere(fn ($revision) => $revision->where('status', RegistrationStatus::RevisionRequired->value)
                        ->whereHas('competition', fn ($competition) => $competition->where('revision_deadline_at', '>', now())));
            })->exists();
    }

    public function delete(User $user, RegistrationMember $member): bool
    {
        return $this->update($user, $member) && $member->member_role !== MemberRole::Leader;
    }
}
