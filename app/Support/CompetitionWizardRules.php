<?php

namespace App\Support;

use App\Models\Competition;

class CompetitionWizardRules
{
    /** @return array{0: int, 1: int, 2: int}|null */
    public static function expected(string $slug): ?array
    {
        return match ($slug) {
            'plai-flaghunt' => [2, 2, 0],
            'plaithon' => [3, 5, 0],
            'plai-clash' => [5, 5, 1],
            'plai-sonic' => [4, 8, 0],
            default => null,
        };
    }

    public static function matchesConfiguration(Competition $competition): bool
    {
        $expected = self::expected($competition->slug);

        return $expected !== null && $competition->minimum_members === $expected[0]
            && $competition->maximum_members === $expected[1] && $competition->substitute_limit === $expected[2]
            && $competition->maximum_members_includes_leader === true && $competition->teacher_advisor_required === true
            && $competition->substitutes_required === false;
    }
}
