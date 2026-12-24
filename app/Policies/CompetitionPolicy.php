<?php

namespace App\Policies;

use App\Enums\CompetitionStatus;
use App\Models\Competition;
use App\Models\User;

class CompetitionPolicy
{
    public function view(?User $user, Competition $competition): bool
    {
        return ($user?->canAccessAdministration() ?? false)
            || (in_array($competition->status, [CompetitionStatus::Published, CompetitionStatus::Closed, CompetitionStatus::Cancelled], true)
                && $competition->event()->publiclyVisible()->exists());
    }

    public function create(User $user): bool
    {
        return $user->canAccessAdministration();
    }

    public function update(User $user, Competition $competition): bool
    {
        return $user->canAccessAdministration();
    }

    public function delete(User $user, Competition $competition): bool
    {
        return false;
    }
}
