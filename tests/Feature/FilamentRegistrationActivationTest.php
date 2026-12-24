<?php

use App\Enums\CompetitionStatus;
use App\Enums\RegistrationType;
use App\Enums\RequirementScope;
use App\Enums\RequirementType;
use App\Filament\Admin\Resources\CompetitionResource\Pages\ViewCompetition;
use App\Models\Competition;
use App\Models\CompetitionRequirement;
use App\Models\Event;
use App\Models\User;
use App\Services\Documents\DocumentScanner;
use Filament\Facades\Filament;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Livewire\Livewire;

uses(RefreshDatabase::class);

it('confirms requirements then activates registration through Filament actions', function (): void {
    $scanner = Mockery::mock(DocumentScanner::class);
    $scanner->shouldReceive('isAvailable')->andReturn(true);
    app()->instance(DocumentScanner::class, $scanner);

    $admin = User::factory()->admin()->withTwoFactor()->create(['email_verified_at' => now()]);
    $event = Event::factory()->published()->create(['year' => 2027, 'registration_privacy_approved' => false]);
    $competition = Competition::factory()->create([
        'event_id' => $event->id,
        'name' => 'PLAI FLAGHUNT',
        'slug' => 'plai-flaghunt',
        'status' => CompetitionStatus::Published,
        'registration_type' => RegistrationType::Team,
        'minimum_members' => 3,
        'maximum_members' => 3,
        'maximum_members_includes_leader' => true,
        'team_size_configured' => true,
        'minimum_members_configured' => true,
        'eligibility_configured' => true,
        'eligible_school_levels' => ['sma', 'smk', 'ma', 'sederajat'],
        'duplicate_registration_policy' => 'one_per_account_per_competition',
        'quota_policy' => 'unlimited',
        'quota' => null,
        'registration_fee_idr' => 0,
        'registration_opens_at' => now()->subDay(),
        'registration_closes_at' => now()->addDay(),
        'registration_enabled' => false,
        'registration_requirements_confirmed' => false,
    ]);
    CompetitionRequirement::factory()->create([
        'competition_id' => $competition->id,
        'name' => 'Surat Delegasi Sekolah',
        'type' => RequirementType::Document,
        'applies_to' => RequirementScope::Registration,
        'is_required' => true,
        'allowed_mime_types' => ['application/pdf'],
        'maximum_file_size_kb' => 20480,
    ]);

    Filament::setCurrentPanel(Filament::getPanel('admin'));
    Livewire::actingAs($admin)->test(ViewCompetition::class, ['record' => $competition->id])
        ->callAction('activateRegistration')->assertHasNoActionErrors();
    expect($competition->fresh()->registration_enabled)->toBeFalse();

    Livewire::actingAs($admin)->test(ViewCompetition::class, ['record' => $competition->id])
        ->callAction('confirmRequirements')->assertHasNoActionErrors();
    Livewire::actingAs($admin)->test(ViewCompetition::class, ['record' => $competition->id])
        ->callAction('activateRegistration')->assertHasNoActionErrors();

    expect($event->fresh()->registration_privacy_approved)->toBeFalse()
        ->and($competition->fresh()->registration_requirements_confirmed)->toBeTrue()
        ->and($competition->fresh()->registration_enabled)->toBeTrue();
});
