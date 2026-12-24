<?php

namespace Database\Factories;

use App\Enums\RequirementScope;
use App\Enums\RequirementType;
use App\Models\Competition;
use App\Models\CompetitionRequirement;
use Illuminate\Database\Eloquent\Factories\Factory;

/** @extends Factory<CompetitionRequirement> */
class CompetitionRequirementFactory extends Factory
{
    protected $model = CompetitionRequirement::class;

    public function definition(): array
    {
        return [
            'competition_id' => Competition::factory(),
            'name' => fake()->unique()->words(3, true),
            'description' => null,
            'type' => RequirementType::Information,
            'applies_to' => RequirementScope::Registration,
            'is_required' => false,
            'allowed_mime_types' => null,
            'maximum_file_size_kb' => null,
            'sort_order' => 0,
        ];
    }
}
