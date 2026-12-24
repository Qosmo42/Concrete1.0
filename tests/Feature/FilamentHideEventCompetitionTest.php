<?php

use App\Actions\Competitions\ManageCompetition;
use App\Actions\Events\ManageEvent;
use App\Enums\CompetitionStatus;
use App\Enums\EventStatus;
use App\Filament\Admin\Resources\CompetitionResource\Pages\ViewCompetition;
use App\Filament\Admin\Resources\EventResource\Pages\ViewEvent;
use App\Models\AdminAudit;
use App\Models\Competition;
use App\Models\Event;
use App\Models\Registration;
use App\Models\RegistrationDocument;
use App\Models\User;
use Filament\Facades\Filament;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Livewire\Livewire;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Tests\Support\LegalFixtures;

uses(RefreshDatabase::class);

it('hides a used competition while preserving registrations and documents', function (): void {
    $admin = User::factory()->admin()->withTwoFactor()->create(['email_verified_at' => now()]);
    $event = Event::factory()->published()->create();
    $competition = Competition::factory()->create(['event_id' => $event->id, 'status' => CompetitionStatus::Published, 'registration_enabled' => true]);
    $registration = Registration::factory()->create(['competition_id' => $competition->id]);
    LegalFixtures::accept($registration->user);
    $document = RegistrationDocument::factory()->create(['registration_id' => $registration->id, 'competition_id' => $competition->id]);
    Filament::setCurrentPanel(Filament::getPanel('admin'));

    Livewire::actingAs($admin)->test(ViewCompetition::class, ['record' => $competition->id])->callAction('hideCompetition');

    expect($competition->fresh()->status)->toBe(CompetitionStatus::Draft)
        ->and($competition->fresh()->registration_enabled)->toBeFalse()
        ->and(Competition::query()->publiclyVisible()->whereKey($competition->id)->exists())->toBeFalse()
        ->and(Registration::query()->whereKey($registration->id)->exists())->toBeTrue()
        ->and(RegistrationDocument::query()->whereKey($document->id)->exists())->toBeTrue()
        ->and(AdminAudit::query()->where('action', 'competition.hidden')->where('subject_id', $competition->id)->exists())->toBeTrue();
    Filament::setCurrentPanel(Filament::getPanel('participant'));
    $this->actingAs($registration->user)->get('/participant-v2/registrations/'.$registration->id)->assertOk();

    Filament::setCurrentPanel(Filament::getPanel('admin'));
    Livewire::actingAs($admin)->test(ViewCompetition::class, ['record' => $competition->id])->callAction('publishCompetition');
    expect($competition->fresh()->status)->toBe(CompetitionStatus::Published)
        ->and($competition->fresh()->registration_enabled)->toBeFalse();
});

it('archives a used event without removing records and restores it only as a draft', function (): void {
    $admin = User::factory()->admin()->withTwoFactor()->create(['email_verified_at' => now()]);
    $event = Event::factory()->published()->create();
    $competition = Competition::factory()->create(['event_id' => $event->id, 'status' => CompetitionStatus::Published, 'registration_enabled' => true]);
    $registration = Registration::factory()->create(['competition_id' => $competition->id]);
    LegalFixtures::accept($registration->user);
    $document = RegistrationDocument::factory()->create(['registration_id' => $registration->id, 'competition_id' => $competition->id]);
    Filament::setCurrentPanel(Filament::getPanel('admin'));

    Livewire::actingAs($admin)->test(ViewEvent::class, ['record' => $event->id])->callAction('hideEvent');
    expect($event->fresh()->status)->toBe(EventStatus::Archived)
        ->and(Event::query()->publiclyVisible()->whereKey($event->id)->exists())->toBeFalse()
        ->and($competition->fresh()->registration_enabled)->toBeFalse()
        ->and(Registration::query()->whereKey($registration->id)->exists())->toBeTrue()
        ->and(RegistrationDocument::query()->whereKey($document->id)->exists())->toBeTrue();
    Filament::setCurrentPanel(Filament::getPanel('participant'));
    $this->actingAs($registration->user)->get('/participant-v2/registrations/'.$registration->id)->assertOk();

    Filament::setCurrentPanel(Filament::getPanel('admin'));
    Livewire::actingAs($admin)->test(ViewEvent::class, ['record' => $event->id])->callAction('restoreEvent');
    expect($event->fresh()->status)->toBe(EventStatus::Draft)
        ->and($event->fresh()->published_at)->toBeNull()
        ->and($competition->fresh()->registration_enabled)->toBeFalse()
        ->and(AdminAudit::query()->where('action', 'event.hidden')->where('subject_id', $event->id)->exists())->toBeTrue();

    Livewire::actingAs($admin)->test(ViewEvent::class, ['record' => $event->id])->callAction('publishEvent');
    expect($event->fresh()->status)->toBe(EventStatus::Published)
        ->and($competition->fresh()->registration_enabled)->toBeFalse();
});

it('requires confirmed administrator two-factor authentication and protects official closures', function (): void {
    $unconfirmedAdmin = User::factory()->admin()->create(['email_verified_at' => now()]);
    $admin = User::factory()->admin()->withTwoFactor()->create(['email_verified_at' => now()]);
    $event = Event::factory()->published()->create();
    $competition = Competition::factory()->create(['event_id' => $event->id, 'status' => CompetitionStatus::Published]);

    expect(fn () => app(ManageEvent::class)->hide($unconfirmedAdmin, $event))->toThrow(AuthorizationException::class);
    expect(fn () => app(ManageCompetition::class)->hide($unconfirmedAdmin, $competition))->toThrow(AuthorizationException::class);
    $event->forceFill(['officially_closed_at' => now(), 'officially_closed_by' => $admin->id])->save();
    expect(fn () => app(ManageEvent::class)->hide($admin, $event))->toThrow(HttpException::class);
    expect(fn () => app(ManageCompetition::class)->hide($admin, $competition))->toThrow(HttpException::class);
    expect($event->fresh()->status)->toBe(EventStatus::Published)
        ->and($competition->fresh()->status)->toBe(CompetitionStatus::Published);
});
