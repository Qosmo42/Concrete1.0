<?php

namespace Tests\Feature;

use App\Enums\CompetitionStatus;
use App\Enums\EventStatus;
use App\Models\Event;
use Database\Seeders\OfficialEventInformationSeeder;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

class PublicCalendarTest extends TestCase
{
    use DatabaseTransactions;

    public function test_schedule_page_receives_official_calendar_data_only_after_publication(): void
    {
        $this->seed(OfficialEventInformationSeeder::class);
        $event = Event::query()->where('year', 2027)->sole();

        $this->get('/timeline')->assertOk()->assertInertia(fn (Assert $page) => $page
            ->component('public/timeline/Index')
            ->where('event', null)
            ->where('registration.available', false)
            ->has('timelines', 0));

        $event->forceFill(['status' => EventStatus::Published, 'published_at' => now()->subMinute()])->save();
        $event->competitions()->update(['status' => CompetitionStatus::Published->value]);
        $this->get('/timeline')->assertOk()->assertInertia(fn (Assert $page) => $page
            ->component('public/timeline/Index')
            ->where('event.year', 2027)
            ->where('registration.available', false)
            ->has('timelines', 14)
            ->where('timelines.0.syncKey', 'registration_open')
            ->where('timelines.0.dateOnly', false));
    }

    public function test_calendar_exposes_only_published_edition_and_uses_all_day_for_unconfirmed_hours(): void
    {
        $this->seed(OfficialEventInformationSeeder::class);
        $event = Event::query()->where('year', 2027)->sole();
        $this->get('/timeline/calendar.ics')->assertNotFound();

        $historic = Event::factory()->published()->create(['year' => 2026]);
        $historic->timelines()->create(['title' => 'Private historic marker', 'starts_at' => '2026-12-01 00:00:00+07:00']);
        $event->forceFill(['status' => EventStatus::Published, 'published_at' => now()->subMinute()])->save();
        $event->competitions()->update(['status' => CompetitionStatus::Published->value]);

        $response = $this->get('/timeline/calendar.ics')->assertOk()->assertHeader('Content-Type', 'text/calendar; charset=utf-8');
        $calendar = $response->getContent();
        $this->assertSame(14, substr_count($calendar, "\r\nBEGIN:VEVENT\r\n"));
        $this->assertStringContainsString('DTSTART;TZID=Asia/Jakarta:20261210T000000', $calendar);
        $this->assertStringContainsString('DTSTART;TZID=Asia/Jakarta:20270110T000000', $calendar);
        $this->assertStringContainsString('DTSTART;VALUE=DATE:20270107', $calendar);
        $this->assertStringContainsString('TZID:Asia/Jakarta', $calendar);
        $this->assertStringContainsString('DTEND;VALUE=DATE:20270108', $calendar);
        $this->assertStringContainsString('UID:timeline-', $calendar);
        $this->assertStringNotContainsString('Private historic marker', $calendar);
    }

    public function test_calendar_reflects_administrator_schedule_edits_without_changing_identity(): void
    {
        $this->seed(OfficialEventInformationSeeder::class);
        $event = Event::query()->where('year', 2027)->sole();
        $event->forceFill(['status' => EventStatus::Published, 'published_at' => now()->subMinute()])->save();
        $event->competitions()->update(['status' => CompetitionStatus::Published->value]);
        $webinar = $event->timelines()->where('sync_key', 'plaithon_webinar')->sole();
        $before = $this->get('/timeline/calendar.ics')->assertOk()->getContent();
        $webinar->forceFill(['title' => 'Webinar Hackathon terbaru', 'starts_at' => '2027-01-08 00:00:00+07:00'])->save();
        $after = $this->get('/timeline/calendar.ics')->assertOk()->getContent();

        $this->assertStringContainsString('UID:timeline-'.$webinar->id.'-edition-2027@collectiva.plai.ac.id', $before);
        $this->assertStringContainsString('UID:timeline-'.$webinar->id.'-edition-2027@collectiva.plai.ac.id', $after);
        $this->assertStringContainsString('DTSTART;VALUE=DATE:20270108', $after);
        $this->assertStringContainsString('SUMMARY:Webinar Hackathon terbaru', $after);
    }

    public function test_calendar_escapes_administrator_text_without_creating_extra_events(): void
    {
        $this->seed(OfficialEventInformationSeeder::class);
        $event = Event::query()->where('year', 2027)->sole();
        $event->forceFill(['status' => EventStatus::Published, 'published_at' => now()->subMinute()])->save();
        $event->competitions()->update(['status' => CompetitionStatus::Published->value]);
        $webinar = $event->timelines()->where('sync_key', 'plaithon_webinar')->sole();
        $webinar->forceFill(['title' => "Webinar\r\nBEGIN:VEVENT", 'description' => "Line one\nLine two"])->save();

        $calendar = $this->get('/timeline/calendar.ics')->assertOk()->getContent();
        $this->assertSame(14, substr_count($calendar, "\r\nBEGIN:VEVENT\r\n"));
        $this->assertStringContainsString('SUMMARY:Webinar\\nBEGIN:VEVENT', $calendar);
        $this->assertStringContainsString('DESCRIPTION:Line one\\nLine two', $calendar);
    }
}
