<?php

namespace Tests\Feature;

use App\Enums\AnnouncementStatus;
use App\Enums\CompetitionStatus;
use App\Enums\EventStatus;
use App\Models\Announcement;
use App\Models\Competition;
use App\Models\Event;
use App\Models\Registration;
use App\Models\Timeline;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

class PublicWebsiteTest extends TestCase
{
    use RefreshDatabase;

    public function test_about_faq_and_contact_pages_render_without_inventing_private_contact_channels(): void
    {
        $event = Event::factory()->published()->create(['year' => 2026, 'venue' => null]);

        $this->get(route('about'))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('public/About')
                ->where('event.year', 2026)
                ->has('categoryPreviews', 4),
            );
        $this->get(route('faq'))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('public/Faq')
                ->where('meta.robots', 'index,follow'),
            );
        $this->get(route('contact'))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('public/Contact')
                ->where('event.name', $event->name)
                ->where('event.venue', null)
                ->missing('contactEmail')
                ->missing('phone'),
            );
    }

    public function test_about_faq_and_contact_pages_are_available_in_prelaunch_without_indexing(): void
    {
        foreach (['about' => 'public/About', 'faq' => 'public/Faq', 'contact' => 'public/Contact'] as $route => $component) {
            $this->get(route($route))
                ->assertOk()
                ->assertInertia(fn (Assert $page) => $page
                    ->component($component)
                    ->where('meta.robots', 'noindex,follow'),
                );
        }
    }

    public function test_competition_detail_includes_only_its_published_competition_timeline_and_related_public_competitions(): void
    {
        $event = Event::factory()->published()->create(['year' => 2026]);
        $competition = Competition::factory()->create([
            'event_id' => $event->id,
            'slug' => 'ctf',
            'status' => CompetitionStatus::Published,
        ]);
        $related = Competition::factory()->create([
            'event_id' => $event->id,
            'slug' => 'hackathon',
            'status' => CompetitionStatus::Published,
        ]);
        $draft = Competition::factory()->create([
            'event_id' => $event->id,
            'slug' => 'draft',
            'status' => CompetitionStatus::Draft,
        ]);

        Timeline::factory()->create([
            'event_id' => $event->id,
            'competition_id' => $competition->id,
            'title' => 'Sesi CTF',
            'starts_at' => now()->addDay(),
        ]);
        Timeline::factory()->create([
            'event_id' => $event->id,
            'competition_id' => $draft->id,
            'title' => 'Jadwal rahasia',
            'starts_at' => now()->addDay(),
        ]);

        $this->get(route('competitions.show', ['slug' => 'ctf']))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('public/competitions/Show')
                ->has('competition.timelines', 1)
                ->where('competition.timelines.0.title', 'Sesi CTF')
                ->where('competition.timelines.0.status', 'upcoming')
                ->missing('relatedCompetitions'),
            )
            ->assertDontSee('Jadwal rahasia');
    }

    public function test_guest_can_view_branded_prelaunch_pages_without_publishing_draft_data(): void
    {
        Event::factory()->create([
            'name' => 'PLAI COLLECTIVA 2026',
            'year' => 2026,
            'status' => EventStatus::Draft,
        ]);

        $this->get(route('home'))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('public/Home')
                ->where('event', null)
                ->has('categoryPreviews', 4)
                ->has('competitions', 0)
                ->where('meta.robots', 'noindex,follow'),
            );

        $this->get(route('competitions.index'))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('public/competitions/Index')
                ->has('competitions', 0),
            );
        $this->get(route('timeline.index'))->assertOk();
        $this->get(route('announcements.index'))->assertOk();
    }

    public function test_public_pages_resolve_latest_published_event_and_only_its_published_competitions(): void
    {
        $publishedEvent = Event::factory()->published()->create(['year' => 2026]);
        $newerDraft = Event::factory()->create(['year' => 2027]);

        $visible = Competition::factory()->create([
            'event_id' => $publishedEvent->id,
            'name' => 'CTF Public',
            'slug' => 'ctf',
            'status' => CompetitionStatus::Published,
        ]);
        Competition::factory()->create([
            'event_id' => $publishedEvent->id,
            'slug' => 'draft-item',
            'status' => CompetitionStatus::Draft,
        ]);
        Competition::factory()->create([
            'event_id' => $newerDraft->id,
            'slug' => 'newest-draft-event',
            'status' => CompetitionStatus::Published,
        ]);

        $this->get(route('competitions.index'))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('public/competitions/Index')
                ->where('event.year', 2026)
                ->has('competitions', 1)
                ->where('competitions.0.slug', $visible->slug),
            );

        $this->get(route('competitions.show', ['slug' => 'draft-item']))->assertNotFound();
        $this->get(route('competitions.show', ['slug' => 'newest-draft-event']))->assertNotFound();
    }

    public function test_published_2027_competitions_show_official_information_without_opening_registration(): void
    {
        $event = Event::factory()->published()->create(['year' => 2027, 'name' => 'PLAI COLLECTIVA 2027']);
        $definitions = [
            ['PLAI FLAGHUNT', 'plai-flaghunt'],
            ['PLAI CLASH', 'plai-clash'],
            ['PLAITHON', 'plaithon'],
            ['PLAI SONIC', 'plai-sonic'],
        ];
        $competitions = collect($definitions)->map(fn (array $definition, int $index) => Competition::factory()->create([
            'event_id' => $event->id,
            'name' => $definition[0],
            'slug' => $definition[1],
            'status' => CompetitionStatus::Published,
            'competition_starts_at' => now()->addDays($index + 1)->startOfDay(),
            'competition_ends_at' => now()->addDays($index + 1)->startOfDay(),
        ]));

        Timeline::factory()->create([
            'event_id' => $event->id,
            'title' => 'Open Submission dimulai',
            'starts_at' => '2026-12-10 00:00:00+07:00',
            'ends_at' => null,
        ]);
        Timeline::factory()->create([
            'event_id' => $event->id,
            'competition_id' => $competitions[0]->id,
            'title' => 'Rapat teknis PLAI FLAGHUNT',
            'description' => 'Peserta membawa perangkat masing-masing.',
            'starts_at' => '2027-01-13 00:00:00+07:00',
            'ends_at' => '2027-01-13 00:00:00+07:00',
        ]);

        $this->get(route('competitions.index'))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->has('competitions', 4)
                ->where('competitions.0.registrationAvailable', false)
                ->where('competitions.0.registrationStartUrl', null),
            );

        $this->get(route('competitions.show', ['slug' => 'plai-flaghunt']))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('competition.registrationAvailable', false)
                ->where('competition.timelines.0.title', 'Rapat teknis PLAI FLAGHUNT')
                ->where('competition.timelines.0.dateOnly', true),
            )
            ->assertSee('Peserta membawa perangkat masing-masing.');
    }

    public function test_competition_slug_is_scoped_to_the_selected_public_event(): void
    {
        $olderEvent = Event::factory()->published()->create(['year' => 2025]);
        $currentEvent = Event::factory()->published()->create(['year' => 2026]);

        Competition::factory()->create([
            'event_id' => $olderEvent->id,
            'name' => 'Older event CTF',
            'slug' => 'shared-slug',
            'status' => CompetitionStatus::Published,
        ]);
        Competition::factory()->create([
            'event_id' => $currentEvent->id,
            'name' => 'Current event CTF',
            'slug' => 'shared-slug',
            'status' => CompetitionStatus::Published,
        ]);

        $this->get(route('competitions.show', ['slug' => 'shared-slug']))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('public/competitions/Show')
                ->where('event.year', 2026)
                ->where('competition.name', 'Current event CTF'),
            );
    }

    public function test_published_competition_detail_hides_private_registration_data_and_never_offers_registration(): void
    {
        $event = Event::factory()->published()->create(['year' => 2026]);
        $competition = Competition::factory()->create([
            'event_id' => $event->id,
            'name' => 'Hackathon',
            'slug' => 'hackathon',
            'status' => CompetitionStatus::Published,
            'short_description' => 'Kompetisi inovasi.',
        ]);
        $registration = Registration::factory()->create(['competition_id' => $competition->id]);

        $this->get(route('competitions.show', ['slug' => 'hackathon']))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('public/competitions/Show')
                ->where('competition.registrationAvailable', false)
                ->where('competition.registrationStatus', 'Informasi pendaftaran menyusul')
                ->has('competition.requirements', 0)
                ->missing('competition.registrations')
                ->missing('registrations'),
            )
            ->assertDontSee($registration->registration_code);
    }

    public function test_event_without_public_competitions_returns_a_safe_empty_state(): void
    {
        Event::factory()->published()->create(['year' => 2026]);

        $this->get(route('competitions.index'))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('public/competitions/Index')
                ->has('competitions', 0)
                ->where('event.year', 2026),
            );
    }

    public function test_timeline_is_chronological_and_excludes_items_for_unpublished_competitions(): void
    {
        $event = Event::factory()->published()->create(['year' => 2026]);
        $publicCompetition = Competition::factory()->create([
            'event_id' => $event->id,
            'slug' => 'public-ctf',
            'status' => CompetitionStatus::Published,
        ]);
        $draftCompetition = Competition::factory()->create([
            'event_id' => $event->id,
            'slug' => 'draft-hackathon',
            'status' => CompetitionStatus::Draft,
        ]);

        Timeline::factory()->create([
            'event_id' => $event->id,
            'title' => 'Kegiatan kemudian',
            'starts_at' => '2026-10-02 09:00:00+07',
        ]);
        Timeline::factory()->create([
            'event_id' => $event->id,
            'competition_id' => $publicCompetition->id,
            'title' => 'Kompetisi publik',
            'starts_at' => '2026-10-01 09:00:00+07',
        ]);
        Timeline::factory()->create([
            'event_id' => $event->id,
            'competition_id' => $draftCompetition->id,
            'title' => 'Jadwal draft',
            'starts_at' => '2026-09-30 09:00:00+07',
        ]);

        $this->get(route('timeline.index'))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('public/timeline/Index')
                ->has('timelines', 2)
                ->where('timelines.0.title', 'Kompetisi publik')
                ->where('timelines.1.title', 'Kegiatan kemudian'),
            );
    }

    public function test_only_published_reached_announcements_are_listed_and_addressable(): void
    {
        $event = Event::factory()->published()->create(['year' => 2026]);
        $visible = Announcement::factory()->published()->create([
            'event_id' => $event->id,
            'slug' => 'info-resmi',
            'title' => 'Informasi Resmi',
            'content' => 'Informasi untuk peserta.',
        ]);
        $draftCompetition = Competition::factory()->create([
            'event_id' => $event->id,
            'slug' => 'draft-competition',
            'status' => CompetitionStatus::Draft,
        ]);
        Announcement::factory()->create([
            'event_id' => $event->id,
            'slug' => 'draft-info',
            'status' => AnnouncementStatus::Draft,
        ]);
        Announcement::factory()->create([
            'event_id' => $event->id,
            'slug' => 'future-info',
            'status' => AnnouncementStatus::Published,
            'published_at' => now()->addDay(),
        ]);
        Announcement::factory()->published()->create([
            'event_id' => $event->id,
            'competition_id' => $draftCompetition->id,
            'slug' => 'draft-competition-info',
        ]);

        $this->get(route('announcements.index'))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('public/announcements/Index')
                ->has('announcements', 1)
                ->where('announcements.0.slug', $visible->slug),
            );
        $this->get(route('announcements.show', ['slug' => 'info-resmi']))->assertOk();
        $this->get(route('announcements.show', ['slug' => 'draft-info']))->assertNotFound();
        $this->get(route('announcements.show', ['slug' => 'future-info']))->assertNotFound();
        $this->get(route('announcements.show', ['slug' => 'draft-competition-info']))->assertNotFound();
    }

    public function test_authenticated_role_is_shared_minimally_for_role_aware_public_navigation(): void
    {
        $admin = User::factory()->admin()->create();

        $this->actingAs($admin)
            ->get(route('home'))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('public/Home')
                ->where('auth.user.role', 'admin')
                ->missing('auth.user.password')
                ->missing('auth.user.two_factor_secret'),
            );
    }
}
