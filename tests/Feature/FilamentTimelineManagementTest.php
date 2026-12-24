<?php

use App\Filament\Admin\Resources\TimelineResource\Pages\ListTimelines;
use App\Filament\Admin\Resources\TimelineResource\Pages\ViewTimeline;
use App\Models\AdminAudit;
use App\Models\Event;
use App\Models\Timeline;
use App\Models\User;
use Filament\Facades\Filament;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Livewire\Livewire;

uses(RefreshDatabase::class);

it('creates and updates a timeline entry through guarded Filament actions', function (): void {
    $admin = User::factory()->admin()->withTwoFactor()->create(['email_verified_at' => now()]);
    $event = Event::factory()->create();
    Filament::setCurrentPanel(Filament::getPanel('admin'));

    Livewire::actingAs($admin)->test(ListTimelines::class)
        ->callAction('createTimeline', ['event_id' => $event->id, 'title' => 'Pembukaan', 'sort_order' => 0])
        ->assertHasNoActionErrors();
    $timeline = Timeline::query()->where('event_id', $event->id)->where('title', 'Pembukaan')->firstOrFail();
    Livewire::actingAs($admin)->test(ViewTimeline::class, ['record' => $timeline->id])
        ->callAction('editTimeline', ['event_id' => $event->id, 'title' => 'Pembukaan acara', 'sort_order' => 0])
        ->assertHasNoActionErrors();
    expect($timeline->fresh()->title)->toBe('Pembukaan acara');
    expect(AdminAudit::query()->where('action', 'timeline.created')->where('subject_id', $timeline->id)->exists())->toBeTrue();
    expect(AdminAudit::query()->where('action', 'timeline.updated')->where('subject_id', $timeline->id)->exists())->toBeTrue();
});
