<?php

use App\Enums\CompetitionStatus;
use App\Enums\RegistrationStatus;
use App\Models\Competition;
use App\Models\Event;
use App\Models\Registration;
use App\Models\User;
use App\Notifications\RegistrationStatusChangedNotification;
use App\Notifications\RegistrationSubmittedNotification;
use App\Services\RegistrationAvailability;
use App\Support\AuthenticatedDestination;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\Support\LegalFixtures;

uses(RefreshDatabase::class);

it('sends the public competition CTA to the selected Filament competition without changing availability', function (): void {
    $event = Event::factory()->published()->create(['year' => 2026]);
    $competition = Competition::factory()->create([
        'event_id' => $event->id,
        'slug' => 'cta-selected',
        'status' => CompetitionStatus::Published,
    ]);

    $availability = Mockery::mock(RegistrationAvailability::class);
    $availability->shouldReceive('forCompetition')->andReturn(['available' => true, 'status' => 'Pendaftaran dibuka', 'reason' => null]);
    app()->instance(RegistrationAvailability::class, $availability);

    $expected = route('filament.participant.pages.choose-competition', ['competition' => $competition->id], absolute: false);
    $this->get(route('competitions.show', $competition->slug))
        ->assertInertia(fn (Assert $page) => $page
            ->where('competition.registrationStartUrl', $expected)
            ->where('competition.registrationAvailable', true));
    $this->get($expected)->assertRedirect(route('login'));
    expect(Registration::query()->count())->toBe(0);

    $participant = User::factory()->create();
    LegalFixtures::accept($participant);
    $this->post(route('login.store'), ['email' => $participant->email, 'password' => 'password'])
        ->assertRedirect(route('filament.participant.pages.choose-competition', ['competition' => $competition->id], absolute: false));

    config(['app.env' => 'production']);
    expect(AuthenticatedDestination::registrationStartUrl($competition))
        ->toBe(route('participant.registrations.start', $competition, absolute: false));
});

it('uses configured application URL and the owned record in both notification destinations without sending mail', function (): void {
    config(['app.url' => 'https://collectiva.example.test']);
    $owner = User::factory()->create();
    LegalFixtures::accept($owner);
    $other = User::factory()->create();
    LegalFixtures::accept($other);
    $registration = Registration::factory()->create(['user_id' => $owner->id]);

    $expected = 'https://collectiva.example.test/participant-v2/registrations/'.$registration->id;
    expect((new RegistrationSubmittedNotification($registration->id))->toMail($owner)->actionUrl)->toBe($expected);
    expect((new RegistrationStatusChangedNotification($registration->id, RegistrationStatus::RevisionRequired))->toMail($owner)->actionUrl)->toBe($expected);

    $this->actingAs($owner)->get($expected)->assertOk();
    $this->actingAs($other)->get($expected)->assertNotFound();

    config(['app.env' => 'production']);
    expect((new RegistrationSubmittedNotification($registration->id))->toMail($owner)->actionUrl)
        ->toBe('https://collectiva.example.test/registrations/'.$registration->id);
    expect((new RegistrationStatusChangedNotification($registration->id, RegistrationStatus::Approved))->toMail($owner)->actionUrl)
        ->toBe('https://collectiva.example.test/registrations/'.$registration->id);
});
