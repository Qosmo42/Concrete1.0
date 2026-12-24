<?php

use App\Enums\CompetitionStatus;
use App\Models\Announcement;
use App\Models\Competition;
use App\Models\Event;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia as Assert;

uses(RefreshDatabase::class);

it('shares only current edition public competition destinations on every public page', function () {
    $older = Event::factory()->published()->create(['year' => 2026]);
    $current = Event::factory()->published()->create(['year' => 2027]);
    $future = Event::factory()->published()->create(['year' => 2028, 'published_at' => now()->addWeek()]);
    foreach ([$older, $future] as $edition) {
        Competition::factory()->create(['event_id' => $edition->id, 'status' => CompetitionStatus::Published]);
    }
    Competition::factory()->create(['event_id' => $current->id, 'status' => CompetitionStatus::Draft]);
    foreach ([CompetitionStatus::Closed, CompetitionStatus::Cancelled, CompetitionStatus::Published] as $order => $status) {
        Competition::factory()->create([
            'event_id' => $current->id, 'status' => $status, 'sort_order' => $order,
            'name' => 'Nama terkini '.$order, 'slug' => 'tujuan-baru-'.$order, 'short_description' => 'Ringkasan '.$order,
        ]);
    }
    $announcement = Announcement::factory()->create([
        'event_id' => $current->id, 'competition_id' => null, 'status' => 'published', 'published_at' => now()->subMinute(),
    ]);
    $items = array_map(fn (int $i): array => [
        'slug' => 'tujuan-baru-'.$i, 'name' => 'Nama terkini '.$i, 'shortDescription' => 'Ringkasan '.$i,
    ], [0, 1, 2]);
    foreach (['/', '/about', '/faq', '/contact', '/competitions', '/competitions/tujuan-baru-0', '/timeline', '/announcements', '/announcements/'.$announcement->slug] as $path) {
        $this->get($path)->assertOk()->assertInertia(fn (Assert $page) => $page
            ->where('competitionNavigation.preview', false)
            ->where('competitionNavigation.items', $items));
    }
});

it('returns editorial previews before publication without exposing draft data', function () {
    $assertPreviews = fn (Assert $page) => $page->where('competitionNavigation.preview', true)
        ->has('competitionNavigation.items', 4)->where('competitionNavigation.items.0.slug', 'ctf')
        ->where('competitionNavigation.items.3.slug', 'mlbb');
    $this->get('/faq')->assertOk()->assertInertia($assertPreviews);
    $edition = Event::factory()->published()->create();
    Competition::factory()->create(['event_id' => $edition->id, 'name' => 'Private fixture', 'status' => CompetitionStatus::Draft]);
    $this->get('/')->assertOk()->assertDontSee('Private fixture')->assertInertia($assertPreviews);
    foreach (['ctf', 'hackathon', 'band', 'mlbb'] as $slug) {
        $this->get('/competitions/'.$slug)->assertOk()->assertInertia(fn (Assert $page) => $page
            ->component('public/competitions/Show')
            ->where('preview', true)
            ->where('competition.slug', $slug)
            ->where('competition.registrationAvailable', false),
        );
    }
});
