<?php

namespace Database\Factories;

use App\Models\Event;
use App\Models\Timeline;
use Illuminate\Database\Eloquent\Factories\Factory;

/** @extends Factory<Timeline> */
class TimelineFactory extends Factory
{
    protected $model = Timeline::class;

    public function definition(): array
    {
        return [
            'event_id' => Event::factory(),
            'competition_id' => null,
            'title' => fake()->sentence(4),
            'description' => null,
            'starts_at' => null,
            'ends_at' => null,
            'location' => null,
            'sort_order' => 0,
        ];
    }
}
