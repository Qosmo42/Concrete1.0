<?php

use App\Actions\Competitions\ConfigureWizardDocuments;
use App\Actions\Competitions\ManageCompetition;
use App\Enums\RegistrationType;
use App\Models\Competition;
use App\Models\Event;
use App\Models\Registration;
use App\Models\RegistrationMember;
use App\Models\User;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;

uses(RefreshDatabase::class);

it('authorizes and audits the new roster without deleting incompatible registrations', function (): void {
    $event = Event::factory()->create(['year' => 2027, 'slug' => 'plai-collectiva-2027']);
    $competition = Competition::factory()->create(['event_id' => $event->id, 'slug' => 'plai-flaghunt',
        'registration_type' => RegistrationType::Team, 'minimum_members' => 2, 'maximum_members' => 3]);
    $registration = Registration::factory()->create(['competition_id' => $competition->id]);
    RegistrationMember::factory()->leader()->create(['registration_id' => $registration->id]);
    $admin = User::factory()->admin()->withTwoFactor()->create();
    $participant = User::factory()->create();
    expect(fn () => app(ManageCompetition::class)->applyWizardRoster2027($participant, $competition))->toThrow(AuthorizationException::class);
    $result = app(ManageCompetition::class)->applyWizardRoster2027($admin, $competition);
    expect($result['incompatible_registrations'])->toBe(1)
        ->and($competition->fresh()->minimum_members)->toBe(2)->and($competition->fresh()->maximum_members)->toBe(2)
        ->and($competition->fresh()->substitute_limit)->toBe(0)->and($registration->fresh())->not->toBeNull()
        ->and(DB::table('admin_audits')->where('id', $result['audit_id'])->value('action'))->toBe('competition.wizard_roster_revised');
});

it('prepares pending requirements with an authorized admin without overwriting existing rules', function (): void {
    $event = Event::factory()->create(['year' => 2027, 'slug' => 'plai-collectiva-2027']);
    $competition = Competition::factory()->create(['event_id' => $event->id, 'slug' => 'plai-sonic']);
    $admin = User::factory()->admin()->withTwoFactor()->create();
    $participant = User::factory()->create();
    $service = app(ConfigureWizardDocuments::class);
    expect(fn () => $service->handle($participant, $competition))->toThrow(AuthorizationException::class);
    expect($service->handle($admin, $competition))->toBe(2)->and($service->handle($admin, $competition))->toBe(0);
    $video = $competition->requirements()->where('name', 'Video Audisi Band')->firstOrFail();
    expect($video->maximum_file_size_kb)->toBe(204800)->and($video->allowed_mime_types)->toBe(['video/mp4'])
        ->and($video->is_required)->toBeFalse()->and($competition->fresh()->registration_requirements_confirmed)->toBeFalse();
});
