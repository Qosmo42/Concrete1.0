<?php

use App\Enums\RegistrationStatus;
use App\Filament\Admin\Resources\CompetitionResource\Pages\ViewCompetition;
use App\Models\AdminAudit;
use App\Models\Competition;
use App\Models\Registration;
use App\Models\User;
use Filament\Facades\Filament;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Livewire\Livewire;

uses(RefreshDatabase::class);

it('confirms requirements with existing drafts but locks after submission', function (): void {
    $admin = User::factory()->admin()->withTwoFactor()->create(['email_verified_at' => now()]);
    $competition = Competition::factory()->create(['registration_requirements_confirmed' => false]);

    Filament::setCurrentPanel(Filament::getPanel('admin'));
    Livewire::actingAs($admin)
        ->test(ViewCompetition::class, ['record' => $competition->id])
        ->callAction('confirmRequirements');

    expect($competition->fresh()->registration_requirements_confirmed)->toBeTrue();
    expect(AdminAudit::query()->where('action', 'competition.updated')->where('subject_id', $competition->id)->exists())->toBeTrue();

    $other = Competition::factory()->create(['registration_requirements_confirmed' => false]);
    Registration::factory()->create(['competition_id' => $other->id]);
    Livewire::actingAs($admin)
        ->test(ViewCompetition::class, ['record' => $other->id])
        ->callAction('confirmRequirements');

    expect($other->fresh()->registration_requirements_confirmed)->toBeTrue();

    $submitted = Competition::factory()->create(['registration_requirements_confirmed' => false]);
    Registration::factory()->create(['competition_id' => $submitted->id, 'status' => RegistrationStatus::Submitted, 'submitted_at' => now()]);
    Livewire::actingAs($admin)
        ->test(ViewCompetition::class, ['record' => $submitted->id])
        ->callAction('confirmRequirements');

    expect($submitted->fresh()->registration_requirements_confirmed)->toBeFalse();
});
