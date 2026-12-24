<?php

namespace App\Policies;

use App\Enums\AnnouncementStatus;
use App\Models\Announcement;
use App\Models\User;

class AnnouncementPolicy
{
    public function view(?User $user, Announcement $announcement): bool
    {
        return ($user?->canAccessAdministration() ?? false)
            || ($announcement->status === AnnouncementStatus::Published
                && $announcement->published_at !== null
                && $announcement->published_at->isPast()
                && $announcement->event()->publiclyVisible()->exists()
                && ($announcement->competition_id === null || ($announcement->competition?->isPubliclyVisible() ?? false)));
    }

    public function create(User $user): bool
    {
        return $user->canAccessAdministration();
    }

    public function update(User $user, Announcement $announcement): bool
    {
        return $user->canAccessAdministration();
    }

    public function delete(User $user, Announcement $announcement): bool
    {
        return $user->canAccessAdministration();
    }
}
