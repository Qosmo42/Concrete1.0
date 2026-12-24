<?php

use App\Enums\CompetitionStatus;
use App\Enums\EventStatus;
use App\Models\Competition;
use App\Models\Event;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Inertia\Testing\AssertableInertia as Assert;

uses(DatabaseTransactions::class);

it('shows the welcome announcement automatically for a future opening', function (): void {
    $event = Event::factory()->published()->create(['year' => 2027]);
    Competition::factory()->create([
        'event_id' => $event->id,
        'status' => CompetitionStatus::Published,
        'registration_opens_at' => now()->addDay(),
        'registration_closes_at' => now()->addDays(20),
    ]);

    $this->get('/')->assertInertia(fn (Assert $page) => $page
        ->where('welcomeAnnouncement.show', true)
        ->where('registration.available', false));

    $this->travel(2)->days();
    $this->get('/')->assertInertia(fn (Assert $page) => $page->where('welcomeAnnouncement.show', true));
});

it('never announces a draft event or an already closed registration window', function (): void {
    $event = Event::factory()->create(['year' => 2027]);
    Competition::factory()->create([
        'event_id' => $event->id,
        'status' => CompetitionStatus::Published,
        'registration_opens_at' => now()->subDays(30),
        'registration_closes_at' => now()->subDay(),
    ]);

    $this->get('/')->assertInertia(fn (Assert $page) => $page->where('welcomeAnnouncement.show', false));

    $event->update(['status' => EventStatus::Published, 'published_at' => now()]);
    $this->get('/')->assertInertia(fn (Assert $page) => $page->where('welcomeAnnouncement.show', false));
});

it('announces an prelaunch automatically after opening while registration remains inactive', function (): void {
    $event = Event::factory()->published()->create(['year' => 2027, 'end_at' => now()->addMonth()]);
    $competition = Competition::factory()->create([
        'event_id' => $event->id,
        'status' => CompetitionStatus::Published,
        'registration_enabled' => false,
        'registration_opens_at' => now()->subDays(3),
        'registration_closes_at' => now()->addDays(20),
    ]);

    $this->get('/')->assertInertia(fn (Assert $page) => $page
        ->where('welcomeAnnouncement.show', true)
        ->where('registration.available', false));

    $competition->update(['registration_enabled' => true]);
    $this->get('/')->assertInertia(fn (Assert $page) => $page->where('welcomeAnnouncement.show', false));

    $competition->update(['registration_enabled' => false, 'registration_closes_at' => now()->subSecond()]);
    $this->get('/')->assertInertia(fn (Assert $page) => $page->where('welcomeAnnouncement.show', false));

    $competition->update(['registration_closes_at' => now()->addDays(20)]);
    $event->update(['status' => EventStatus::Completed]);
    $this->get('/')->assertInertia(fn (Assert $page) => $page->where('welcomeAnnouncement.show', false));
});
