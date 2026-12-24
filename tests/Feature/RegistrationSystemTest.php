<?php

namespace Tests\Feature;

use App\Enums\CompetitionStatus;
use App\Enums\RegistrationType;
use App\Enums\UserRole;
use App\Models\Competition;
use App\Models\Event;
use App\Models\Registration;
use App\Models\RegistrationDocument;
use App\Models\User;
use App\Services\RegistrationAvailability;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Storage;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\Support\LegalFixtures;
use Tests\TestCase;

class RegistrationSystemTest extends TestCase
{
    use RefreshDatabase;

    public function test_guest_and_unverified_users_cannot_access_registration_routes(): void
    {
        $competition = Competition::factory()->create();
        $this->get(route('participant.registrations.index'))->assertRedirect(route('login'));
        $this->get(route('participant.registrations.start', $competition))->assertRedirect(route('login'));

        $unverified = User::factory()->unverified()->create(['role' => UserRole::Participant]);
        $this->actingAs($unverified)
            ->get(route('participant.registrations.index'))
            ->assertRedirect(route('verification.notice'));
    }

    public function test_only_participant_role_can_use_participant_registration_routes(): void
    {
        $admin = User::factory()->admin()->create(['email_verified_at' => now()]);

        $this->actingAs($admin)
            ->get(route('participant.registrations.index'))
            ->assertForbidden();
    }

    public function test_participant_can_view_only_their_own_registration(): void
    {
        $owner = User::factory()->create(['email_verified_at' => now()]);
        LegalFixtures::accept($owner);
        $other = User::factory()->create(['email_verified_at' => now()]);
        LegalFixtures::accept($other);
        $registration = Registration::factory()->create(['user_id' => $owner->id]);

        $this->actingAs($owner)->get(route('participant.registrations.show', $registration))->assertOk();
        $this->actingAs($other)->get(route('participant.registrations.show', $registration))->assertForbidden();
    }

    public function test_nested_document_routes_are_scoped_to_the_parent_registration(): void
    {
        $owner = User::factory()->create(['email_verified_at' => now()]);
        LegalFixtures::accept($owner);
        $parent = Registration::factory()->create(['user_id' => $owner->id]);
        $otherRegistration = Registration::factory()->create(['user_id' => $owner->id]);
        $document = RegistrationDocument::factory()->create(['registration_id' => $otherRegistration->id]);

        $this->actingAs($owner)
            ->get(route('participant.registrations.documents.download', [$parent, $document]))
            ->assertNotFound();
    }

    public function test_registration_document_download_requires_ownership_and_uses_private_storage(): void
    {
        Storage::fake('participant-private');
        $owner = User::factory()->create(['email_verified_at' => now()]);
        LegalFixtures::accept($owner);
        $other = User::factory()->create(['email_verified_at' => now()]);
        LegalFixtures::accept($other);
        $registration = Registration::factory()->create(['user_id' => $owner->id]);
        $document = RegistrationDocument::factory()->create([
            'registration_id' => $registration->id,
            'disk' => 'participant-private',
            'file_path' => 'registrations/'.$registration->id.'/private.pdf',
        ]);
        Storage::disk('participant-private')->put($document->file_path, 'synthetic private file');

        $this->actingAs($owner)
            ->get(route('participant.registrations.documents.download', [$registration, $document]))
            ->assertDownload('document.pdf');

        $this->actingAs($other)
            ->get(route('participant.registrations.documents.download', [$registration, $document]))
            ->assertForbidden();
    }

    public function test_unscanned_document_cannot_be_downloaded_even_by_its_owner(): void
    {
        Storage::fake('participant-private');
        $owner = User::factory()->create(['email_verified_at' => now()]);
        LegalFixtures::accept($owner);
        $registration = Registration::factory()->create(['user_id' => $owner->id]);
        $document = RegistrationDocument::factory()->create([
            'registration_id' => $registration->id,
            'security_status' => 'unavailable',
            'file_path' => 'quarantine/document.pdf',
        ]);
        Storage::disk('participant-private')->put($document->file_path, "%PDF-1.7\nSynthetic");

        $this->actingAs($owner)
            ->get(route('participant.registrations.documents.download', [$registration, $document]))
            ->assertStatus(423);
    }

    public function test_submitted_registration_cannot_be_edited_by_its_owner(): void
    {
        $participant = User::factory()->create(['email_verified_at' => now()]);
        LegalFixtures::accept($participant);
        $registration = Registration::factory()->create([
            'user_id' => $participant->id,
            'status' => 'submitted',
            'submitted_at' => now(),
        ]);

        $this->actingAs($participant)
            ->get(route('participant.registrations.edit', $registration))
            ->assertForbidden();
    }

    public function test_competition_remains_blocked_until_registration_activation_and_privacy_are_confirmed(): void
    {
        $event = Event::factory()->published()->create(['year' => 2026]);
        $competition = Competition::factory()->create([
            'event_id' => $event->id,
            'status' => CompetitionStatus::Published,
            'registration_type' => RegistrationType::Individual,
            'quota' => 25,
            'registration_opens_at' => now()->subHour(),
            'registration_closes_at' => now()->addDay(),
        ])->load('event');

        $availability = app(RegistrationAvailability::class)->forCompetition($competition);

        $this->assertFalse($availability['available']);
        $this->assertStringContainsString('diaktifkan', mb_strtolower($availability['reason'] ?? ''));

        $participant = User::factory()->create(['email_verified_at' => now()]);
        LegalFixtures::accept($participant);
        $this->actingAs($participant)
            ->post(route('participant.registrations.store', $competition))
            ->assertSessionHasErrors('registration');

        $this->assertDatabaseCount('registrations', 0);
    }

    public function test_registration_start_page_explains_pending_configuration_without_creating_a_draft(): void
    {
        $competition = Competition::factory()->create();
        $participant = User::factory()->create(['email_verified_at' => now()]);
        LegalFixtures::accept($participant);

        $this->actingAs($participant)
            ->get(route('participant.registrations.start', $competition))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('participant/registrations/Start')
                ->where('availability.available', false)
                ->has('availability.reason'),
            );

        $this->assertDatabaseCount('registrations', 0);
    }

    public function test_submission_cannot_change_a_draft_when_competition_is_not_registerable(): void
    {
        $participant = User::factory()->create(['email_verified_at' => now()]);
        LegalFixtures::accept($participant);
        $registration = Registration::factory()->create(['user_id' => $participant->id]);

        $this->actingAs($participant)
            ->post(route('participant.registrations.submit', $registration))
            ->assertSessionHasErrors('registration');

        $this->assertDatabaseHas('registrations', [
            'id' => $registration->id,
            'status' => 'draft',
            'submitted_at' => null,
        ]);
    }

    public function test_owned_registration_detail_has_a_participant_visible_history_including_when_empty(): void
    {
        $user = User::factory()->create();
        LegalFixtures::accept($user);
        $registration = Registration::factory()->create(['user_id' => $user->id]);
        $detail = route('participant.registrations.show', $registration);

        $this->actingAs($user)->get($detail)->assertInertia(fn (Assert $page) => $page
            ->where('registration.statusHistory', []));

        $registration->statusHistory()->create([
            'from_status' => 'draft',
            'to_status' => 'submitted',
            'actor_user_id' => $user->id,
            'participant_visible_note' => 'Dokumen terkirim.',
        ]);
        $this->get($detail)->assertInertia(fn (Assert $page) => $page
            ->has('registration.statusHistory', 1)
            ->where('registration.statusHistory.0.status', 'submitted')
            ->where('registration.statusHistory.0.note', 'Dokumen terkirim.')
            ->missing('registration.statusHistory.0.actor_user_id'));
    }

    public function test_public_competition_details_expose_only_safe_registration_availability(): void
    {
        $event = Event::factory()->published()->create(['year' => 2026]);
        $competition = Competition::factory()->create([
            'event_id' => $event->id,
            'slug' => 'ctf-registration-test',
            'status' => CompetitionStatus::Published,
        ]);

        $this->get(route('competitions.show', $competition->slug))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('competition.registrationAvailable', false)
                ->where('competition.registrationStartUrl', null)
                ->has('competition.registrationUnavailableReason'),
            );
    }
}
