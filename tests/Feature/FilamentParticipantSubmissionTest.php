<?php

use App\Enums\RegistrationStatus;
use App\Filament\Participant\Resources\RegistrationResource\Pages\ViewRegistration;
use App\Models\Registration;
use App\Models\User;
use Filament\Facades\Filament;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Livewire\Livewire;

uses(RefreshDatabase::class);

it('keeps a draft unchanged when the Filament submission action encounters a closed registration gate', function (): void {
    $participant = User::factory()->create(['email_verified_at' => now()]);
    $registration = Registration::factory()->create(['user_id' => $participant->id]);

    Filament::setCurrentPanel(Filament::getPanel('participant'));
    Livewire::actingAs($participant)
        ->test(ViewRegistration::class, ['record' => $registration->id])
        ->callAction('submit')->assertHasNoActionErrors();

    expect($registration->fresh()->status)->toBe(RegistrationStatus::Draft);
});
