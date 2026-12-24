<?php

namespace Database\Factories;

use App\Enums\CompetitionStatus;
use App\Models\Competition;
use App\Models\Event;
use Illuminate\Database\Eloquent\Factories\Factory;
use Illuminate\Support\Str;

/** @extends Factory<Competition> */
class CompetitionFactory extends Factory
{
    protected $model = Competition::class;

    public function definition(): array
    {
        $name = fake()->unique()->sentence(2);

        return [
            'event_id' => Event::factory(),
            'name' => Str::title($name),
            'slug' => Str::slug($name),
            'short_description' => null,
            'description' => null,
            'registration_type' => null,
            'minimum_members' => null,
            'maximum_members' => null,
            'quota' => null,
            'registration_opens_at' => null,
            'registration_closes_at' => null,
            'competition_starts_at' => null,
            'competition_ends_at' => null,
            'guidebook_path' => null,
            'status' => CompetitionStatus::Draft,
            'sort_order' => 0,
        ];
    }
}
