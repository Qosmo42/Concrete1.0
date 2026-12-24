<?php

use App\Actions\Partnerships\ManagePartnership;
use App\Filament\Admin\Resources\EventPartnerResource\Pages\ListEventPartners;
use App\Filament\Admin\Resources\EventPartnerResource\Pages\ViewEventPartner;
use App\Models\AdminAudit;
use App\Models\Event;
use App\Models\EventPartner;
use App\Models\User;
use Filament\Actions\Testing\TestAction;
use Filament\Facades\Filament;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Livewire\Livewire;

uses(RefreshDatabase::class);

it('requires confirmed administrator two-factor authentication to create sponsorship categories', function (): void {
    $admin = User::factory()->admin()->create(['email_verified_at' => now()]);
    $event = Event::factory()->create();

    expect(fn () => app(ManagePartnership::class)->saveCategory($admin, $event, null, [
        'name' => 'Sponsorship', 'visual_priority' => 1, 'display_order' => 0, 'is_active' => true,
    ]))->toThrow(AuthorizationException::class);
    expect($event->partnershipCategories()->where('name', 'Sponsorship')->exists())->toBeFalse();
});

it('creates a sponsorship category for the selected edition from the partner form', function (): void {
    Storage::fake('partner-logos');
    $admin = User::factory()->admin()->withTwoFactor()->create(['email_verified_at' => now()]);
    $event = Event::factory()->create();
    $otherEvent = Event::factory()->create();
    $otherCategory = $otherEvent->partnershipCategories()->create(['name' => 'Mitra lain', 'visual_priority' => 1, 'display_order' => 0, 'is_active' => true]);
    Filament::setCurrentPanel(Filament::getPanel('admin'));

    $page = Livewire::actingAs($admin)->test(ListEventPartners::class)
        ->mountAction('createPartner')->fillForm(['event_id' => $event->id])
        ->assertFormFieldExists('partnership_category_id', fn ($field): bool => ! array_key_exists($otherCategory->id, $field->getOptions()));
    $page->callAction(TestAction::make('createOption')->schemaComponent('partnership_category_id', 'mountedActionSchema0'), [
        'name' => 'Sponsorship', 'visual_priority' => 1, 'display_order' => 0, 'is_active' => true,
    ])->assertHasNoActionErrors();

    $category = $event->partnershipCategories()->where('name', 'Sponsorship')->firstOrFail();
    $page->assertSchemaStateSet(['partnership_category_id' => $category->id]);
    expect(AdminAudit::query()->where('action', 'partner_category.created')->where('subject_id', $category->id)->exists())->toBeTrue();
    expect($otherEvent->partnershipCategories()->where('name', 'Sponsorship')->exists())->toBeFalse();

    $logo = UploadedFile::fake()->createWithContent('logo.png', base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jq1sAAAAASUVORK5CYII='));
    $page->fillForm(['name' => 'Sponsor Uji', 'display_order' => 0, 'is_published' => false, 'logo' => $logo])->callMountedAction()->assertHasNoActionErrors();
    expect(EventPartner::query()->where('event_id', $event->id)->where('partnership_category_id', $category->id)->where('name', 'Sponsor Uji')->exists())->toBeTrue();
});

it('creates and updates a partner with the existing validated logo pipeline', function (): void {
    Storage::fake('partner-logos');
    $admin = User::factory()->admin()->withTwoFactor()->create(['email_verified_at' => now()]);
    $event = Event::factory()->create();
    $category = $event->partnershipCategories()->create(['name' => 'Mitra', 'visual_priority' => 1, 'display_order' => 0, 'is_active' => true]);
    $logo = UploadedFile::fake()->createWithContent('logo.png', base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jq1sAAAAASUVORK5CYII='));
    Filament::setCurrentPanel(Filament::getPanel('admin'));

    Livewire::actingAs($admin)->test(ListEventPartners::class)
        ->callAction('createPartner', ['event_id' => $event->id, 'partnership_category_id' => $category->id, 'name' => 'Partner Uji', 'display_order' => 0, 'is_published' => false, 'logo' => $logo])
        ->assertHasNoActionErrors();
    $partner = EventPartner::query()->where('event_id', $event->id)->where('name', 'Partner Uji')->firstOrFail();
    Storage::disk('partner-logos')->assertExists($partner->logo_path);

    Livewire::actingAs($admin)->test(ViewEventPartner::class, ['record' => $partner->id])
        ->callAction('editPartner', ['event_id' => $event->id, 'partnership_category_id' => $category->id, 'name' => 'Partner Baru', 'display_order' => 0, 'is_published' => false])
        ->assertHasNoActionErrors();
    expect($partner->fresh()->name)->toBe('Partner Baru');
    expect(AdminAudit::query()->where('action', 'partner.created')->where('subject_id', $partner->id)->exists())->toBeTrue();
    expect(AdminAudit::query()->where('action', 'partner.updated')->where('subject_id', $partner->id)->exists())->toBeTrue();

    Livewire::actingAs($admin)->test(ViewEventPartner::class, ['record' => $partner->id])
        ->callAction('deletePartner')->assertHasNoActionErrors();
    expect($partner->fresh())->toBeNull();
    Storage::disk('partner-logos')->assertMissing($partner->logo_path);
    expect(AdminAudit::query()->where('action', 'partner.deleted')->where('subject_id', $partner->id)->exists())->toBeTrue();
});
