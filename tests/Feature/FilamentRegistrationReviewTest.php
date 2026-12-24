<?php

use App\Enums\RegistrationStatus;
use App\Filament\Admin\Resources\RegistrationResource\Pages\ViewRegistration;
use App\Models\AdminAudit;
use App\Models\Competition;
use App\Models\Registration;
use App\Models\RegistrationDocument;
use App\Models\RegistrationStatusHistory;
use App\Models\User;
use Filament\Facades\Filament;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Storage;
use Livewire\Livewire;

uses(RefreshDatabase::class);

it('uses the shared review workflow from the Filament revision action', function (): void {
    $admin = User::factory()->admin()->withTwoFactor()->create(['email_verified_at' => now()]);
    $competition = Competition::factory()->create([
        'quota_policy' => 'unlimited',
        'quota' => null,
        'revision_deadline_at' => now()->addDay(),
    ]);
    $registration = Registration::factory()->create([
        'competition_id' => $competition->id,
        'status' => RegistrationStatus::Submitted,
        'submitted_at' => now(),
    ]);

    Filament::setCurrentPanel(Filament::getPanel('admin'));
    Livewire::actingAs($admin)
        ->test(ViewRegistration::class, ['record' => $registration->id])
        ->callAction('requestRevision', ['instructions' => 'Mohon lengkapi dokumen delegasi sekolah.'])
        ->assertHasNoActionErrors();

    expect($registration->fresh()->status)->toBe(RegistrationStatus::RevisionRequired);
    expect(RegistrationStatusHistory::query()->where('registration_id', $registration->id)->where('to_status', RegistrationStatus::RevisionRequired->value)->exists())->toBeTrue();
    expect(AdminAudit::query()->where('subject_id', $registration->id)->where('action', 'registration.revision_requested')->exists())->toBeTrue();
});

it('approves a scanner-cleared synthetic registration through the Filament action', function (): void {
    Storage::fake('participant-private');
    $admin = User::factory()->admin()->withTwoFactor()->create(['email_verified_at' => now()]);
    $competition = Competition::factory()->create(['quota_policy' => 'unlimited', 'quota' => null]);
    $registration = Registration::factory()->create([
        'competition_id' => $competition->id,
        'status' => RegistrationStatus::Submitted,
        'submitted_at' => now(),
    ]);
    $document = RegistrationDocument::factory()->create(['registration_id' => $registration->id]);
    Storage::disk('participant-private')->put($document->file_path, '%PDF-1.4 synthetic test');

    Filament::setCurrentPanel(Filament::getPanel('admin'));
    Livewire::actingAs($admin)->test(ViewRegistration::class, ['record' => $registration->id])
        ->callAction('approve')->assertHasNoActionErrors();

    expect($registration->fresh()->status)->toBe(RegistrationStatus::Approved);
    expect(AdminAudit::query()->where('subject_id', $registration->id)->where('action', 'registration.approved')->exists())->toBeTrue();
});

it('rejects a submitted synthetic registration through the Filament action with a required reason', function (): void {
    $admin = User::factory()->admin()->withTwoFactor()->create(['email_verified_at' => now()]);
    $competition = Competition::factory()->create(['quota_policy' => 'unlimited', 'quota' => null]);
    $registration = Registration::factory()->create([
        'competition_id' => $competition->id,
        'status' => RegistrationStatus::Submitted,
        'submitted_at' => now(),
    ]);

    Filament::setCurrentPanel(Filament::getPanel('admin'));
    Livewire::actingAs($admin)->test(ViewRegistration::class, ['record' => $registration->id])
        ->callAction('reject', ['reason' => 'Data persyaratan belum sesuai ketentuan.'])
        ->assertHasNoActionErrors();

    expect($registration->fresh()->status)->toBe(RegistrationStatus::Rejected);
    expect(AdminAudit::query()->where('subject_id', $registration->id)->where('action', 'registration.rejected')->exists())->toBeTrue();
});
