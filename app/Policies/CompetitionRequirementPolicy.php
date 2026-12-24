<?php

namespace App\Policies;

use App\Models\CompetitionRequirement;
use App\Models\User;

class CompetitionRequirementPolicy
{
    public function view(User $user, CompetitionRequirement $requirement): bool
    {
        return $user->canAccessAdministration();
    }

    public function create(User $user): bool
    {
        return $user->canAccessAdministration();
    }

    public function update(User $user, CompetitionRequirement $requirement): bool
    {
        return $user->canAccessAdministration();
    }

    public function delete(User $user, CompetitionRequirement $requirement): bool
    {
        return false;
    }
}
