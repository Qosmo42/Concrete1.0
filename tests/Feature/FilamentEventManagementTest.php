<?php

use App\Enums\EventStatus;
use App\Filament\Admin\Resources\EventResource\Pages\ListEvents;
use App\Filament\Admin\Resources\EventResource\Pages\ViewEvent;
use App\Models\AdminAudit;
use App\Models\Event;
use App\Models\User;
use Filament\Facades\Filament;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Livewire\Livewire;

uses(RefreshDatabase::class);

it('creates and publishes an event in Filament through the shared audited workflow', function (): void {
    $admin = User::factory()->admin()->withTwoFactor()->create(['email_verified_at' => now()]);
    Filament::setCurrentPanel(Filament::getPanel('admin'));

    Livewire::actingAs($admin)->test(ListEvents::class)
        ->callAction('createEvent', ['name' => 'PLAI COLLECTIVA 2030', 'year' => 2030])
        ->assertHasNoActionErrors();

    $event = Event::query()->where('year', 2030)->firstOrFail();
    expect($event->status)->toBe(EventStatus::Draft);
    Livewire::actingAs($admin)->test(ViewEvent::class, ['record' => $event->id])
        ->callAction('publishEvent');
    expect($event->fresh()->status)->toBe(EventStatus::Published);
    expect(AdminAudit::query()->where('action', 'event.created')->where('subject_id', $event->id)->exists())->toBeTrue();
    expect(AdminAudit::query()->where('action', 'event.published')->where('subject_id', $event->id)->exists())->toBeTrue();
});
