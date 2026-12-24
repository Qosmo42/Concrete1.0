<?php

use App\Actions\Registrations\StartRegistration;
use App\Models\Competition;
use App\Models\Event;
use App\Models\User;
use App\Services\RegistrationAvailability;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Validation\ValidationException;
use Tests\Support\LegalFixtures;

uses(RefreshDatabase::class);

it('keeps school consent at competition registration even when account creation has only legal acceptance', function (): void {
    $availability = Mockery::mock(RegistrationAvailability::class);
    $availability->shouldReceive('forCompetition')->andReturn(['available' => true, 'status' => 'Pendaftaran dibuka', 'reason' => null]);
    $start = new StartRegistration($availability);
    $user = User::factory()->create(['school_prerequisite_confirmed_at' => null, 'school_prerequisite_sop_sha256' => null]);
    LegalFixtures::accept($user);
    $competition = Competition::factory()->create();

    expect(fn () => $start->handle($user, $competition))->toThrow(ValidationException::class);
    expect($start->handle($user, $competition, true)->school_consent_declared_at)->not->toBeNull();
});

it('allows one registration per edition and keeps the same draft accessible', function (): void {
    $availability = Mockery::mock(RegistrationAvailability::class);
    $availability->shouldReceive('forCompetition')->andReturn([
        'available' => true,
        'status' => 'Pendaftaran dibuka',
        'reason' => null,
    ]);
    $start = new StartRegistration($availability);
    $user = User::factory()->create();
    LegalFixtures::accept($user);
    $event = Event::factory()->create();
    $firstCompetition = Competition::factory()->create([
        'event_id' => $event->id,
        'duplicate_registration_policy' => 'multiple_per_account_per_competition',
    ]);
    $secondCompetition = Competition::factory()->create([
        'event_id' => $event->id,
        'duplicate_registration_policy' => 'multiple_per_account_per_competition',
    ]);

    $registration = $start->handle($user, $firstCompetition, true);
    expect($start->handle($user, $firstCompetition, true)->id)->toBe($registration->id);

    expect(fn () => $start->handle($user, $secondCompetition, true))
        ->toThrow(ValidationException::class);

    $nextEdition = Event::factory()->create();
    $nextCompetition = Competition::factory()->create(['event_id' => $nextEdition->id]);
    expect($start->handle($user, $nextCompetition, true)->id)->not->toBe($registration->id);
});
