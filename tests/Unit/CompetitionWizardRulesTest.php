<?php

use App\Models\Competition;
use App\Support\CompetitionWizardRules;

it('requires the official roster configuration for each competition', function (string $slug, int $minimum, int $maximum, int $substitutes): void {
    $competition = new Competition(['slug' => $slug, 'minimum_members' => $minimum, 'maximum_members' => $maximum,
        'substitute_limit' => $substitutes, 'maximum_members_includes_leader' => true,
        'teacher_advisor_required' => true, 'substitutes_required' => false]);
    expect(CompetitionWizardRules::matchesConfiguration($competition))->toBeTrue();
    $competition->maximum_members++;
    expect(CompetitionWizardRules::matchesConfiguration($competition))->toBeFalse();
})->with([
    ['plai-flaghunt', 2, 2, 0], ['plaithon', 3, 5, 0], ['plai-clash', 5, 5, 1], ['plai-sonic', 4, 8, 0],
]);
