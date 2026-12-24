<?php

namespace App\Services;

use App\Models\RegistrationMember;

class RegistrationDuplicateIndicator
{
    public function hasPossibleDuplicate(RegistrationMember $member, int $eventId): bool
    {
        if (blank($member->nisn) || ! in_array($member->member_role->value, ['leader', 'member', 'substitute'], true)) {
            return false;
        }

        return RegistrationMember::query()
            ->whereKeyNot($member->id)
            ->where('nisn', $member->nisn)
            ->whereIn('member_role', ['leader', 'member', 'substitute'])
            ->whereHas('registration', fn ($query) => $query->whereIn('status', ['submitted', 'revision_required', 'approved'])
                ->whereHas('competition', fn ($competition) => $competition->where('event_id', $eventId)))
            ->exists();
    }
}
