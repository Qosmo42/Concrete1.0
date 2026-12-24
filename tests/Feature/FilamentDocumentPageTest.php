<?php

use App\Enums\CompetitionStatus;
use App\Enums\RegistrationStatus;
use App\Enums\RegistrationType;
use App\Models\Competition;
use App\Models\CompetitionRequirement;
use App\Models\Event;
use App\Models\Registration;
use App\Models\User;
use App\Services\Documents\DocumentScanner;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Support\LegalFixtures;

uses(RefreshDatabase::class);

it('renders the private chunk upload page for its owner without a Livewire file upload', function (): void {
    $scanner = Mockery::mock(DocumentScanner::class);
    $scanner->shouldReceive('isAvailable')->andReturn(true);
    $this->app->instance(DocumentScanner::class, $scanner);

    $owner = User::factory()->create(['email_verified_at' => now()]);
    LegalFixtures::accept($owner);
    $other = User::factory()->create(['email_verified_at' => now()]);
    LegalFixtures::accept($other);
    $event = Event::factory()->published()->create(['year' => 2026, 'registration_privacy_approved' => true]);
    $competition = Competition::factory()->create([
        'event_id' => $event->id,
        'status' => CompetitionStatus::Published,
        'registration_type' => RegistrationType::Team,
        'team_size_configured' => true,
        'minimum_members_configured' => true,
        'minimum_members' => 3,
        'maximum_members' => 5,
        'maximum_members_includes_leader' => true,
        'registration_fee_idr' => 0,
        'quota_policy' => 'unlimited',
        'quota' => null,
        'eligibility_configured' => true,
        'eligible_school_levels' => ['sma'],
        'duplicate_registration_policy' => 'one_per_account_per_competition',
        'registration_requirements_confirmed' => true,
        'registration_enabled' => true,
        'registration_opens_at' => now()->subHour(),
        'registration_closes_at' => now()->addDay(),
    ]);
    $registration = Registration::factory()->create(['user_id' => $owner->id, 'competition_id' => $competition->id]);
    CompetitionRequirement::factory()->create([
        'competition_id' => $registration->competition_id,
        'type' => 'document',
        'name' => 'Surat Delegasi Sekolah',
        'allowed_mime_types' => ['application/pdf'],
        'maximum_file_size_kb' => 20480,
    ]);

    $url = "/participant-v2/registrations/{$registration->id}/documents";
    $this->actingAs($owner)->get($url)->assertOk()->assertSee('Surat Delegasi Sekolah')->assertSee('data-registration-id="'.$registration->id.'"', false);
    $this->actingAs($other)->get($url)->assertNotFound();

    $registration->forceFill(['status' => RegistrationStatus::Submitted, 'submitted_at' => now()])->save();
    $this->actingAs($owner)->get($url)->assertOk()->assertDontSee('data-registration-id="'.$registration->id.'"', false);

    $reviewer = User::factory()->admin()->withTwoFactor()->create(['email_verified_at' => now()]);
    $registration->forceFill([
        'status' => RegistrationStatus::RevisionRequired,
        'reviewed_by' => $reviewer->id,
        'reviewed_at' => now(),
        'review_notes' => 'Perbaiki dokumen sebelum batas revisi.',
    ])->save();
    $competition->forceFill(['revision_deadline_at' => now()->addHour()])->save();
    $this->actingAs($owner)->get($url)->assertOk()->assertSee('data-registration-id="'.$registration->id.'"', false);

    $competition->forceFill(['revision_deadline_at' => now()->subSecond()])->save();
    $this->actingAs($owner)->get($url)->assertOk()->assertDontSee('data-registration-id="'.$registration->id.'"', false);
});
