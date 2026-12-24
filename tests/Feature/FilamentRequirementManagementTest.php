<?php

use App\Filament\Admin\Resources\CompetitionRequirementResource\Pages\ListCompetitionRequirements;
use App\Filament\Admin\Resources\CompetitionRequirementResource\Pages\ViewCompetitionRequirement;
use App\Models\AdminAudit;
use App\Models\Competition;
use App\Models\CompetitionRequirement;
use App\Models\User;
use Filament\Facades\Filament;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Livewire\Livewire;

uses(RefreshDatabase::class);

it('creates and updates a document requirement through the guarded Filament actions', function (): void {
    $admin = User::factory()->admin()->withTwoFactor()->create(['email_verified_at' => now()]);
    $competition = Competition::factory()->create();
    Filament::setCurrentPanel(Filament::getPanel('admin'));

    Livewire::actingAs($admin)->test(ListCompetitionRequirements::class)
        ->callAction('createRequirement', [
            'competition_id' => $competition->id,
            'name' => 'Surat Delegasi Sekolah',
            'type' => 'document',
            'applies_to' => 'registration',
            'is_required' => true,
            'allowed_mime_types' => ['application/pdf'],
            'maximum_file_size_kb' => 20480,
            'sort_order' => 0,
        ])->assertHasNoActionErrors();

    $requirement = CompetitionRequirement::query()->where('competition_id', $competition->id)->where('name', 'Surat Delegasi Sekolah')->firstOrFail();
    Livewire::actingAs($admin)->test(ViewCompetitionRequirement::class, ['record' => $requirement->id])
        ->callAction('editRequirement', [
            'name' => 'Surat Delegasi Sekolah Resmi',
            'type' => 'document',
            'applies_to' => 'registration',
            'is_required' => true,
            'allowed_mime_types' => ['application/pdf'],
            'maximum_file_size_kb' => 20480,
            'sort_order' => 0,
        ])->assertHasNoActionErrors();

    expect($requirement->fresh()->name)->toBe('Surat Delegasi Sekolah Resmi');
    expect(AdminAudit::query()->where('action', 'requirement.created')->where('subject_id', $requirement->id)->exists())->toBeTrue();
    expect(AdminAudit::query()->where('action', 'requirement.updated')->where('subject_id', $requirement->id)->exists())->toBeTrue();
});
