<?php

use App\Actions\Registrations\SaveRegistrationIdentity;
use App\Actions\Registrations\SubmitRegistration;
use App\Enums\CompetitionStatus;
use App\Enums\RegistrationType;
use App\Filament\Participant\Resources\RegistrationResource\Pages\EditRegistration;
use App\Filament\Participant\Resources\RegistrationResource\RelationManagers\MembersRelationManager;
use App\Models\Competition;
use App\Models\CompetitionRequirement;
use App\Models\Event;
use App\Models\Registration;
use App\Models\RegistrationMember;
use App\Models\User;
use App\Services\RegistrationAvailability;
use Filament\Facades\Filament;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Livewire\Livewire;
use Tests\Support\LegalFixtures;

uses(DatabaseTransactions::class);

it('persists legacy draft identity through the Filament wizard using the shared action', function (): void {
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
    expect(app(RegistrationAvailability::class)->forCompetition($competition->load('event'))['available'])->toBeTrue();

    $participant = User::factory()->create(['email_verified_at' => now()]);
    $registration = Registration::factory()->create(['competition_id' => $competition->id, 'user_id' => $participant->id]);
    $leader = RegistrationMember::factory()->leader()->create(['registration_id' => $registration->id, 'full_name' => 'Ketua Lama']);

    Filament::setCurrentPanel(Filament::getPanel('participant'));
    $component = Livewire::actingAs($participant)
        ->test(EditRegistration::class, ['record' => $registration->id])
        ->set('data.teamName', 'Draf tim')
        ->call('saveIncompleteDraft')
        ->assertHasNoErrors();
    expect($registration->fresh()->team_name)->toBe('Draf tim');

    $component->fillForm([
        'teamName' => 'Tim Baru',
        'contactPhone' => '081234567890',
        'schoolName' => 'SMA Contoh',
        'province' => 'DIY',
        'regencyCity' => 'Sleman',
        'leader' => [
            'fullName' => 'Ketua Baru',
            'nisn' => '1234567890',
            'schoolName' => 'SMA Contoh',
            'schoolLevel' => 'sma',
            'gameId' => null,
            'gameServerId' => null,
            'instrumentRoles' => [],
        ],
    ])
        ->goToNextWizardStep()
        ->assertHasNoFormErrors();

    expect($registration->fresh()->contact_phone)->toBe('081234567890');
    expect($leader->fresh()->full_name)->toBe('Ketua Baru');

    $component->call('save')
        ->assertHasNoFormErrors();

    expect($registration->fresh()->contact_phone)->toBe('081234567890');
    expect($registration->fresh()->team_name)->toBe('Tim Baru');
    expect($leader->fresh()->full_name)->toBe('Ketua Baru');
});

it('places member management and private document uploads in the owned wizard', function (): void {
    $participant = User::factory()->create(['email_verified_at' => now()]);
    LegalFixtures::accept($participant);
    $event = Event::factory()->published()->create();
    $competition = Competition::factory()->create(['event_id' => $event->id]);
    $registration = Registration::factory()->create(['user_id' => $participant->id, 'competition_id' => $competition->id]);
    CompetitionRequirement::factory()->create(['competition_id' => $competition->id, 'name' => 'Dokumen uji wizard', 'type' => 'document']);
    $this->mock(RegistrationAvailability::class)->shouldReceive('forCompetition')->andReturn(['available' => true, 'status' => 'Dibuka', 'reason' => null]);

    $this->actingAs($participant)->get('/participant-v2/registrations/'.$registration->id.'/edit')
        ->assertOk()->assertSeeLivewire(MembersRelationManager::class)->assertSee('Dokumen uji wizard')
        ->assertSee('data-collectiva-upload', false)->assertSee('Tinjau dan kirim')->assertDontSee('Buka unggah dokumen aman');

    $other = User::factory()->create(['email_verified_at' => now()]);
    LegalFixtures::accept($other);
    Filament::setCurrentPanel(Filament::getPanel('participant'));
    Livewire::actingAs($other)->test(MembersRelationManager::class, ['ownerRecord' => $registration, 'pageClass' => EditRegistration::class])->assertForbidden();
});

it('forwards the wizard agreement to the authorized submission action', function (): void {
    $participant = User::factory()->create(['email_verified_at' => now()]);
    $event = Event::factory()->published()->create(['year' => 2027, 'slug' => 'plai-collectiva-2027']);
    $competition = Competition::factory()->create(['event_id' => $event->id, 'slug' => 'plai-flaghunt']);
    $registration = Registration::factory()->create(['user_id' => $participant->id, 'competition_id' => $competition->id, 'status' => 'draft']);
    $this->mock(RegistrationAvailability::class)->shouldReceive('forCompetition')->andReturn(['available' => true, 'status' => 'Dibuka', 'reason' => null]);
    $this->mock(SaveRegistrationIdentity::class)->shouldReceive('handle')->once()->andReturn($registration);
    $this->mock(SubmitRegistration::class)->shouldReceive('handle')->once()
        ->with(Mockery::on(fn (Registration $record): bool => $record->is($registration)), true)->andReturn($registration);
    Filament::setCurrentPanel(Filament::getPanel('participant'));
    Livewire::actingAs($participant)->test(EditRegistration::class, ['record' => $registration->id])
        ->mountAction('openSubmitReview')
        ->assertActionMounted('openSubmitReview')
        ->setActionData(['competitionAgreement' => true])
        ->callMountedAction()
        ->assertHasNoActionErrors()
        ->assertRedirect();
});

it('saves the 2027 regional selection and restores it when the draft is reopened', function (): void {
    $participant = User::factory()->create();
    $event = Event::factory()->published()->create(['year' => 2027]);
    $competition = Competition::factory()->create(['event_id' => $event->id, 'slug' => 'plai-flaghunt', 'registration_type' => RegistrationType::Team, 'eligible_school_levels' => ['sma']]);
    $registration = Registration::factory()->create(['user_id' => $participant->id, 'competition_id' => $competition->id]);
    RegistrationMember::factory()->leader()->create(['registration_id' => $registration->id]);
    $this->mock(RegistrationAvailability::class)->shouldReceive('forCompetition')->andReturn(['available' => true, 'status' => 'Dibuka', 'reason' => null]);
    Filament::setCurrentPanel(Filament::getPanel('participant'));
    Livewire::actingAs($participant)->test(EditRegistration::class, ['record' => $registration->id])
        ->fillForm(['teamName' => 'Tim Uji', 'contactPhone' => '081234567890', 'schoolName' => 'SMA Uji',
            'provinceCode' => '34', 'regencyCode' => '3471', 'schoolAddress' => 'Alamat uji',
            'leader' => ['fullName' => 'Ketua', 'nisn' => '1234567890', 'schoolName' => 'SMA Uji', 'schoolLevel' => 'sma']])
        ->goToNextWizardStep()->assertHasNoFormErrors();
    expect($registration->fresh()->province_code)->toBe('34')->and($registration->fresh()->regency_code)->toBe('3471');
    Livewire::actingAs($participant)->test(EditRegistration::class, ['record' => $registration->id])
        ->assertFormSet(['provinceCode' => '34', 'regencyCode' => '3471', 'schoolAddress' => 'Alamat uji']);
});
