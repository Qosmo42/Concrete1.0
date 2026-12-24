<?php

namespace Tests\Feature;

use App\Enums\AnnouncementStatus;
use App\Enums\CompetitionStatus;
use App\Enums\RegistrationStatus;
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

class ParticipantDashboardTest extends TestCase
{
    use RefreshDatabase;

    public function test_dashboard_access_requires_verified_participant_role(): void
    {
        $this->get(route('dashboard'))->assertRedirect(route('login'));

        $unverified = User::factory()->unverified()->create();
        $this->actingAs($unverified)->get(route('dashboard'))->assertRedirect(route('verification.notice'));

        $admin = User::factory()->admin()->withTwoFactor()->create();
        $this->actingAs($admin)->get(route('dashboard'))->assertForbidden();
    }

    public function test_dashboard_summary_and_recent_registrations_are_limited_to_the_owner_across_editions(): void
    {
        $participant = User::factory()->create();

        LegalFixtures::accept($participant);
        $other = User::factory()->create();
        LegalFixtures::accept($other);
        $reviewer = User::factory()->admin()->create();
        Registration::factory()->create(['user_id' => $participant->id, 'status' => RegistrationStatus::Draft]);
        Registration::factory()->create(['user_id' => $participant->id, 'status' => RegistrationStatus::Submitted, 'submitted_at' => now()]);
        Registration::factory()->create([
            'user_id' => $participant->id,
            'status' => RegistrationStatus::RevisionRequired,
            'submitted_at' => now(),
            'reviewed_by' => $reviewer->id,
            'reviewed_at' => now(),
        ]);
        Registration::factory()->create([
            'user_id' => $other->id,
            'status' => RegistrationStatus::Approved,
            'reviewed_by' => $reviewer->id,
            'reviewed_at' => now(),
            'submitted_at' => now(),
        ]);

        $this->actingAs($participant)
            ->get(route('dashboard'))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('participant/Dashboard')
                ->where('summary.total', 3)
                ->where('summary.scope', 'all_editions')
                ->where('summary.byStatus.draft', 1)
                ->where('summary.byStatus.submitted', 1)
                ->where('summary.byStatus.revision_required', 1)
                ->where('summary.byStatus.approved', 0)
                ->has('recentRegistrations', 2)
                ->where('registrationActivationPending', true)
                ->where('recentRegistrations.0.canContinue', false)
                ->has('recentRegistrations.0.actionBlockedReason')
                ->missing('recentRegistrations.0.documents')
                ->missing('recentRegistrations.0.reviewed_by'),
            );
    }

    public function test_empty_dashboard_uses_real_zero_counts_and_empty_public_sections(): void
    {
        $participant = User::factory()->create();

        LegalFixtures::accept($participant);

        $this->actingAs($participant)
            ->get(route('dashboard'))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('summary.total', 0)
                ->where('summary.byStatus.draft', 0)
                ->where('summary.byStatus.submitted', 0)
                ->where('summary.byStatus.approved', 0)
                ->has('recentRegistrations', 0)
                ->has('actionRequired', 0)
                ->has('upcomingSchedules', 0)
                ->has('participantAnnouncements', 0)
                ->where('activeEvent', null),
            );
    }

    public function test_dashboard_shows_only_upcoming_public_schedules_and_reached_announcements_for_latest_public_event(): void
    {
        $participant = User::factory()->create();

        LegalFixtures::accept($participant);
        $older = Event::factory()->published()->create(['year' => 2025]);
        $event = Event::factory()->published()->create(['year' => 2026]);
        $visibleCompetition = Competition::factory()->create([
            'event_id' => $event->id,
            'status' => CompetitionStatus::Published,
        ]);
        $hiddenCompetition = Competition::factory()->create([
            'event_id' => $event->id,
            'status' => CompetitionStatus::Draft,
        ]);

        Timeline::factory()->create([
            'event_id' => $event->id,
            'title' => 'Jadwal umum mendatang',
            'starts_at' => now()->addDays(2),
        ]);
        Timeline::factory()->create([
            'event_id' => $event->id,
            'competition_id' => $visibleCompetition->id,
            'title' => 'Jadwal CTF mendatang',
            'starts_at' => now()->addDay(),
        ]);
        Timeline::factory()->create([
            'event_id' => $event->id,
            'title' => 'Jadwal berikutnya',
            'starts_at' => now()->addDays(3),
        ]);
        Timeline::factory()->create([
            'event_id' => $event->id,
            'competition_id' => $hiddenCompetition->id,
            'title' => 'Jadwal kompetisi draft',
            'starts_at' => now()->addHours(6),
        ]);
        Timeline::factory()->create([
            'event_id' => $older->id,
            'title' => 'Jadwal edisi lama',
            'starts_at' => now()->addHours(3),
        ]);

        Announcement::factory()->published()->create([
            'event_id' => $event->id,
            'title' => 'Pengumuman tersedia',
            'slug' => 'pengumuman-tersedia',
            'published_at' => now()->subMinute(),
        ]);
        Announcement::factory()->published()->create([
            'event_id' => $event->id,
            'title' => 'Pengumuman masa depan',
            'slug' => 'pengumuman-masa-depan',
            'published_at' => now()->addDay(),
        ]);
        Announcement::factory()->create([
            'event_id' => $event->id,
            'status' => AnnouncementStatus::Draft,
            'title' => 'Pengumuman draft',
        ]);
        Announcement::factory()->published()->create([
            'event_id' => $event->id,
            'competition_id' => $hiddenCompetition->id,
            'title' => 'Pengumuman kompetisi draft',
            'published_at' => now()->subMinute(),
        ]);

        $this->actingAs($participant)
            ->get(route('dashboard'))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('activeEvent.year', 2026)
                ->has('upcomingSchedules', 2)
                ->where('upcomingSchedules.0.title', 'Jadwal CTF mendatang')
                ->where('upcomingSchedules.1.title', 'Jadwal umum mendatang')
                ->where('upcomingSchedules.0.competition.name', $visibleCompetition->name)
                ->where('upcomingSchedules.0.competition.slug', $visibleCompetition->slug)
                ->has('participantAnnouncements', 1)
                ->where('participantAnnouncements.0.slug', 'pengumuman-tersedia')
                ->missing('participantAnnouncements.0.content'),
            );
    }

    public function test_dashboard_revision_feedback_is_limited_to_revision_required_registrations(): void
    {
        $participant = User::factory()->create();

        LegalFixtures::accept($participant);
        $reviewer = User::factory()->admin()->create();
        Registration::factory()->create([
            'user_id' => $participant->id,
            'status' => RegistrationStatus::RevisionRequired,
            'review_notes' => 'Mohon lengkapi informasi peserta.',
            'reviewed_by' => $reviewer->id,
            'reviewed_at' => now(),
            'submitted_at' => now(),
        ]);
        Registration::factory()->create([
            'user_id' => $participant->id,
            'status' => RegistrationStatus::Submitted,
            'submitted_at' => now(),
            'review_notes' => 'Catatan internal penyelenggara.',
        ]);

        $this->actingAs($participant)
            ->get(route('dashboard'))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('actionRequired.0.reviewNotes', 'Mohon lengkapi informasi peserta.')
                ->where('recentRegistrations.0.reviewNotes', null),
            );
    }
}
