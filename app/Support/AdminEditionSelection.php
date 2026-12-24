<?php

namespace App\Support;

use App\Enums\EventStatus;
use App\Models\Event;

class AdminEditionSelection
{
    /** @param array<string, mixed>|null $filters */
    public function eventId(?array $filters): ?int
    {
        $requestedId = filter_var($filters['event_id'] ?? null, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);

        if ($requestedId !== false && Event::query()->whereKey($requestedId)->exists()) {
            return $requestedId;
        }

        return Event::query()
            ->where('status', EventStatus::Published)
            ->whereNull('officially_closed_at')
            ->orderByDesc('year')
            ->value('id')
            ?? Event::query()->orderByDesc('year')->value('id');
    }
}
