<?php

use App\Actions\Registrations\ManageWithdrawal;
use App\Enums\RegistrationStatus;
use App\Filament\Participant\Resources\RegistrationResource\Pages\ViewRegistration;
use App\Models\Registration;
use App\Models\User;
use Filament\Facades\Filament;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Livewire\Livewire;

uses(RefreshDatabase::class);

it('accepts one request from the owner and requires an authorized admin decision', function (): void {
    $participant = User::factory()->create();
    $admin = User::factory()->admin()->withTwoFactor()->create();
    $registration = Registration::factory()->create([
        'user_id' => $participant->id, 'status' => RegistrationStatus::Approved, 'submitted_at' => now(),
        'reviewed_by' => $admin->id, 'reviewed_at' => now(),
    ]);
    $service = app(ManageWithdrawal::class);
    $service->requestTeamWithdrawal($participant, $registration);
    expect($registration->fresh()->status)->toBe(RegistrationStatus::Approved)
        ->and(DB::table('participant_withdrawal_requests')->where('registration_id', $registration->id)->whereNull('completed_at')->count())->toBe(1);
    expect(fn () => $service->requestTeamWithdrawal($participant, $registration))->toThrow(ValidationException::class);
    expect(fn () => $service->withdrawTeam($participant, $registration, []))->toThrow(AuthorizationException::class);
    $service->withdrawTeam($admin, $registration, [
        'channel_reference' => 'portal', 'requested_at' => now()->subMinute(), 'identity_verified' => true,
        'through_teacher_confirmed' => true, 'roster_impact_reviewed' => true,
        'decision_reference' => 'decision', 'response_reference' => 'response',
    ]);
    expect($registration->fresh()->status)->toBe(RegistrationStatus::Withdrawn)
        ->and(DB::table('participant_withdrawal_requests')->where('registration_id', $registration->id)->whereNotNull('completed_at')->count())->toBe(1);
});

it('rejects requests by another user or for a draft', function (): void {
    $owner = User::factory()->create();
    $other = User::factory()->create();
    $admin = User::factory()->admin()->withTwoFactor()->create();
    $approved = Registration::factory()->create(['user_id' => $owner->id, 'status' => RegistrationStatus::Approved, 'submitted_at' => now(), 'reviewed_by' => $admin->id, 'reviewed_at' => now()]);
    $draft = Registration::factory()->create(['user_id' => $owner->id]);
    $service = app(ManageWithdrawal::class);
    expect(fn () => $service->requestTeamWithdrawal($other, $approved))->toThrow(AuthorizationException::class);
    expect(fn () => $service->requestTeamWithdrawal($owner, $draft))->toThrow(AuthorizationException::class);
    expect(DB::table('participant_withdrawal_requests')->count())->toBe(0);
});

it('allows the owner to request withdrawal through the participant panel', function (): void {
    $owner = User::factory()->create();
    $admin = User::factory()->admin()->withTwoFactor()->create();
    $registration = Registration::factory()->create([
        'user_id' => $owner->id, 'status' => RegistrationStatus::Approved, 'submitted_at' => now(),
        'reviewed_by' => $admin->id, 'reviewed_at' => now(),
    ]);
    Filament::setCurrentPanel(Filament::getPanel('participant'));
    $this->actingAs($owner);
    Livewire::test(ViewRegistration::class, ['record' => $registration->id])->callAction('requestWithdrawal')->assertHasNoActionErrors();
    expect(DB::table('participant_withdrawal_requests')->where('registration_id', $registration->id)->exists())->toBeTrue();
});
