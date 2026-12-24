<?php

namespace Database\Seeders;

use App\Enums\CompetitionStatus;
use App\Enums\EventStatus;
use App\Models\Event;
use Illuminate\Database\Seeder;

class EventSeeder extends Seeder
{
    public function run(): void
    {
        $event = Event::query()->firstOrCreate(
            ['year' => 2026],
            [
                'name' => 'PLAI COLLECTIVA',
                'slug' => 'plai-collectiva-2026',
                'organizer' => 'Politeknik Artificial Intelligence Budi Mulia Dua',
                'status' => EventStatus::Draft,
            ],
        );

        $competitions = [
            ['name' => 'Capture The Flag (CTF)', 'slug' => 'ctf'],
            ['name' => 'Hackathon', 'slug' => 'hackathon'],
            ['name' => 'Band Competition', 'slug' => 'band'],
            ['name' => 'Mobile Legends: Bang Bang', 'slug' => 'mlbb'],
        ];

        foreach ($competitions as $sortOrder => $competition) {
            $event->competitions()->firstOrCreate(
                ['slug' => $competition['slug']],
                [
                    'name' => $competition['name'],
                    'status' => CompetitionStatus::Draft,
                    'sort_order' => $sortOrder + 1,
                ],
            );
        }
    }
}
