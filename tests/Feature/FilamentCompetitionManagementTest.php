<?php

use App\Actions\Competitions\ManageCompetition;
use App\Enums\CompetitionStatus;
use App\Enums\RegistrationType;
use App\Filament\Admin\Resources\CompetitionResource\Pages\ListCompetitions;
use App\Filament\Admin\Resources\CompetitionResource\Pages\ViewCompetition;
use App\Models\AdminAudit;
use App\Models\Competition;
use App\Models\Event;
use App\Models\Registration;
use App\Models\User;
use Filament\Facades\Filament;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Livewire\Livewire;
use Symfony\Component\HttpKernel\Exception\HttpException;

uses(RefreshDatabase::class);

it('creates and publishes competition information without activating registration', function (): void {
    $admin = User::factory()->admin()->withTwoFactor()->create(['email_verified_at' => now()]);
    $event = Event::factory()->create(['year' => 2030]);
    Filament::setCurrentPanel(Filament::getPanel('admin'));

    Livewire::actingAs($admin)->test(ListCompetitions::class)
        ->callAction('createCompetition', ['event_id' => $event->id, 'name' => 'Kompetisi Uji', 'sort_order' => 0])
        ->assertHasNoActionErrors();
    $competition = Competition::query()->where('event_id', $event->id)->where('name', 'Kompetisi Uji')->firstOrFail();
    expect($competition->status)->toBe(CompetitionStatus::Draft);
    expect($competition->registration_enabled)->toBeFalse();

    Livewire::actingAs($admin)->test(ViewCompetition::class, ['record' => $competition->id])
        ->callAction('publishCompetition');
    expect($competition->fresh()->status)->toBe(CompetitionStatus::Published);
    expect($competition->fresh()->registration_enabled)->toBeFalse();
    expect(AdminAudit::query()->where('action', 'competition.created')->where('subject_id', $competition->id)->exists())->toBeTrue();
    expect(AdminAudit::query()->where('action', 'competition.published')->where('subject_id', $competition->id)->exists())->toBeTrue();
});

it('keeps competition registration rules immutable after a participant draft exists', function (): void {
    $admin = User::factory()->admin()->withTwoFactor()->create(['email_verified_at' => now()]);
    $event = Event::factory()->create(['year' => 2027]);
    $competition = Competition::factory()->create([
        'event_id' => $event->id,
        'name' => 'Kompetisi Tetap',
        'registration_type' => RegistrationType::Team,
        'minimum_members' => 3,
        'maximum_members' => 5,
        'maximum_members_includes_leader' => true,
        'quota_policy' => 'unlimited',
        'quota' => null,
    ]);
    Registration::factory()->create(['competition_id' => $competition->id]);
    Filament::setCurrentPanel(Filament::getPanel('admin'));

    Livewire::actingAs($admin)->test(ViewCompetition::class, ['record' => $competition->id])
        ->callAction('editCompetition', ['event_id' => $event->id, 'name' => 'Kompetisi Tetap', 'slug' => $competition->slug])
        ->assertHasNoActionErrors();

    expect(fn () => app(ManageCompetition::class)->update($admin, $competition, [
        'event_id' => $event->id,
        'name' => $competition->name,
        'slug' => $competition->slug,
        'minimum_members' => 3,
        'maximum_members' => 6,
    ]))->toThrow(HttpException::class);
    expect($competition->fresh()->maximum_members)->toBe(5);
});

it('edits an unconfigured maximum roster without inventing a minimum', function (): void {
    $admin = User::factory()->admin()->withTwoFactor()->create(['email_verified_at' => now()]);
    $event = Event::factory()->create(['year' => 2031]);
    $competition = Competition::factory()->create(['event_id' => $event->id, 'maximum_members' => 5, 'minimum_members' => null]);
    Filament::setCurrentPanel(Filament::getPanel('admin'));

    Livewire::actingAs($admin)->test(ViewCompetition::class, ['record' => $competition->id])
        ->callAction('editCompetition', ['event_id' => $event->id, 'name' => 'Nama Diperbarui', 'slug' => $competition->slug])
        ->assertHasNoActionErrors();

    expect($competition->fresh()->name)->toBe('Nama Diperbarui');
    expect($competition->fresh()->minimum_members)->toBeNull();
});
