<?php

namespace Database\Factories;

use App\Enums\AnnouncementStatus;
use App\Models\Announcement;
use App\Models\Event;
use Illuminate\Database\Eloquent\Factories\Factory;
use Illuminate\Support\Str;

/** @extends Factory<Announcement> */
class AnnouncementFactory extends Factory
{
    protected $model = Announcement::class;

    public function definition(): array
    {
        $title = fake()->unique()->sentence(3);

        return [
            'event_id' => Event::factory(),
            'competition_id' => null,
            'title' => $title,
            'slug' => Str::slug($title),
            'content' => fake()->paragraph(),
            'status' => AnnouncementStatus::Draft,
            'published_at' => null,
        ];
    }

    public function published(): static
    {
        return $this->state(fn (array $attributes) => [
            'status' => AnnouncementStatus::Published,
            'published_at' => now(),
        ]);
    }
}
