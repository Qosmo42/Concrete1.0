<?php

namespace App\Policies;

use App\Enums\EventStatus;
use App\Models\Event;
use App\Models\User;

class EventPolicy
{
    public function view(?User $user, Event $event): bool
    {
        return ($user?->canAccessAdministration() ?? false)
            || (in_array($event->status, [EventStatus::Published, EventStatus::Completed], true)
                && $event->published_at !== null
                && $event->published_at->isPast());
    }

    public function create(User $user): bool
    {
        return $user->canAccessAdministration();
    }

    public function update(User $user, Event $event): bool
    {
        return $user->canAccessAdministration();
    }

    public function delete(User $user, Event $event): bool
    {
        return false;
    }
}
