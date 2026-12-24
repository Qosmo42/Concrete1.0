<?php

namespace Tests\Feature;

use App\Enums\CompetitionStatus;
use App\Models\Announcement;
use App\Models\Competition;
use App\Models\Event;
use App\Models\Registration;
use App\Models\Timeline;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\Support\LegalFixtures;
use Tests\TestCase;

class ParticipantInformationTest extends TestCase
{
    use RefreshDatabase;

    public function test_information_pages_require_a_verified_participant(): void
    {
        foreach (['participant.competitions.index', 'participant.schedule.index', 'participant.announcements.index', 'participant.profile.show'] as $route) {
            $this->get(route($route))->assertRedirect(route('login'));
        }

        $this->actingAs(User::factory()->admin()->withTwoFactor()->create())
            ->get(route('participant.profile.show'))->assertForbidden();
        $this->actingAs(User::factory()->unverified()->create())
            ->get(route('participant.competitions.index'))->assertRedirect(route('verification.notice'));
    }

    public function test_participant_information_excludes_drafts_and_competitions_from_another_event(): void
    {
        $participant = User::factory()->create();

        LegalFixtures::accept($participant);
        $event = Event::factory()->published()->create(['year' => 2027, 'published_at' => now()->subDay()]);
        $otherEvent = Event::factory()->create(['year' => 2028]);
        $visible = Competition::factory()->create(['event_id' => $event->id, 'slug' => 'visible-competition', 'status' => CompetitionStatus::Published]);
        $draft = Competition::factory()->create(['event_id' => $event->id, 'slug' => 'draft-competition']);
        Competition::factory()->create(['event_id' => $otherEvent->id, 'slug' => 'other-competition', 'status' => CompetitionStatus::Published]);
        Timeline::factory()->create(['event_id' => $event->id, 'title' => 'Jadwal umum']);
        Timeline::factory()->create(['event_id' => $event->id, 'competition_id' => $draft->id, 'title' => 'Jadwal draf']);
        Announcement::factory()->published()->create(['event_id' => $event->id, 'competition_id' => $visible->id, 'slug' => 'visible-news', 'published_at' => now()->subDay()]);
        Announcement::factory()->create(['event_id' => $event->id, 'slug' => 'draft-news']);
        Announcement::factory()->published()->create(['event_id' => $event->id, 'competition_id' => $draft->id, 'slug' => 'hidden-news', 'published_at' => now()->subDay()]);

        $this->actingAs($participant)->get(route('participant.competitions.index'))
            ->assertOk()->assertInertia(fn (Assert $page) => $page
            ->component('participant/competitions/Index')->has('competitions', 1)
            ->where('competitions.0.slug', 'visible-competition')
            ->where('competitions.0.startUrl', route('filament.participant.pages.choose-competition', ['competition' => $visible->id], absolute: false)));
        $this->get(route('participant.competitions.show', 'draft-competition'))->assertNotFound();
        $this->get(route('participant.schedule.index'))->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('participant/Schedule')->has('schedules', 1)
                ->where('schedules.0.title', 'Jadwal umum'));
        $this->get(route('participant.announcements.index'))->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('participant/announcements/Index')->has('announcements', 1)
                ->where('announcements.0.slug', 'visible-news'));
        $this->get(route('participant.announcements.show', 'hidden-news'))->assertNotFound();
    }

    public function test_profile_contains_only_the_authenticated_participants_account_summary(): void
    {
        $participant = User::factory()->create();

        LegalFixtures::accept($participant);
        $other = User::factory()->create();
        LegalFixtures::accept($other);
        Registration::factory()->create(['user_id' => $participant->id]);
        Registration::factory()->create(['user_id' => $other->id]);

        $this->actingAs($participant)->get(route('participant.profile.show'))
            ->assertOk()->assertInertia(fn (Assert $page) => $page
            ->component('participant/Profile')
            ->where('profile.email', $participant->email)
            ->where('profile.registrationCount', 1)
            ->missing('profile.password')
            ->missing('profile.two_factor_secret')
            ->missing('profile.registrations'));
    }
}
