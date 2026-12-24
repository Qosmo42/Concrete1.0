<?php

namespace Database\Factories;

use App\Enums\EventStatus;
use App\Models\Event;
use Illuminate\Database\Eloquent\Factories\Factory;
use Illuminate\Support\Str;

/** @extends Factory<Event> */
class EventFactory extends Factory
{
    protected $model = Event::class;

    public function definition(): array
    {
        $name = fake()->unique()->sentence(3);

        return [
            'name' => Str::title($name),
            'slug' => Str::slug($name),
            'year' => fake()->unique()->numberBetween(2030, 2099),
            'organizer' => null,
            'description' => null,
            'venue' => null,
            'start_at' => null,
            'end_at' => null,
            'status' => EventStatus::Draft,
            'published_at' => null,
        ];
    }

    public function published(): static
    {
        return $this->state(fn (array $attributes) => [
            'status' => EventStatus::Published,
            'published_at' => now(),
        ]);
    }
}
