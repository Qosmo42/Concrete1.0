<?php

use App\Filament\Admin\Resources\EventResource\Pages\ViewEvent;
use App\Filament\Admin\Resources\EventResource\RelationManagers\PartnershipCategoriesRelationManager;
use App\Models\AdminAudit;
use App\Models\Event;
use App\Models\User;
use Filament\Facades\Filament;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Livewire\Livewire;

uses(RefreshDatabase::class);

it('manages partner categories within their event through native Filament actions', function (): void {
    $admin = User::factory()->admin()->withTwoFactor()->create(['email_verified_at' => now()]);
    $event = Event::factory()->create();
    Filament::setCurrentPanel(Filament::getPanel('admin'));

    $component = Livewire::actingAs($admin)
        ->test(PartnershipCategoriesRelationManager::class, ['ownerRecord' => $event, 'pageClass' => ViewEvent::class])
        ->callTableAction('createCategory', data: ['name' => 'Mitra Media', 'visual_priority' => 1, 'display_order' => 0, 'is_active' => true])
        ->assertHasNoTableActionErrors();
    $category = $event->partnershipCategories()->where('name', 'Mitra Media')->firstOrFail();
    $component->callTableAction('editCategory', $category, ['name' => 'Mitra Resmi', 'visual_priority' => 2, 'display_order' => 0, 'is_active' => true])
        ->assertHasNoTableActionErrors();
    expect($category->fresh()->name)->toBe('Mitra Resmi');
    expect(AdminAudit::query()->where('action', 'partner_category.created')->where('subject_id', $category->id)->exists())->toBeTrue();
    expect(AdminAudit::query()->where('action', 'partner_category.updated')->where('subject_id', $category->id)->exists())->toBeTrue();

    $component->callTableAction('deleteCategory', $category)->assertHasNoTableActionErrors();
    expect($category->fresh())->toBeNull();
    expect(AdminAudit::query()->where('action', 'partner_category.deleted')->where('subject_id', $category->id)->exists())->toBeTrue();
});
