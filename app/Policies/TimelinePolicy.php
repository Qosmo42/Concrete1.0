<?php

namespace App\Policies;

use App\Models\Timeline;
use App\Models\User;

class TimelinePolicy
{
    public function view(?User $user, Timeline $timeline): bool
    {
        return ($user?->canAccessAdministration() ?? false)
            || ($timeline->event()->publiclyVisible()->exists()
                && ($timeline->competition_id === null || ($timeline->competition?->isPubliclyVisible() ?? false)));
    }

    public function create(User $user): bool
    {
        return $user->canAccessAdministration();
    }

    public function update(User $user, Timeline $timeline): bool
    {
        return $user->canAccessAdministration();
    }

    public function delete(User $user, Timeline $timeline): bool
    {
        return $user->canAccessAdministration();
    }
}
