<?php

use App\Models\Event;
use App\Models\EventPartner;
use App\Models\PartnershipCategory;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Inertia\Testing\AssertableInertia as Assert;

uses(RefreshDatabase::class);

function partnerCategory(Event $event, string $name, int $order = 0): PartnershipCategory
{
    return $event->partnershipCategories()->create(['name' => $name, 'display_order' => $order]);
}

function partnerFields(PartnershipCategory $category): array
{
    return ['name' => 'Fixture', 'partnership_category_id' => $category->id, 'display_order' => 0, 'is_published' => true, 'website_url' => 'https://example.org'];
}

function partnerLogoFixture(): UploadedFile
{
    return UploadedFile::fake()->createWithContent('logo.png', base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jq1sAAAAASUVORK5CYII='));
}

it('requires verified administration with confirmed two factor to manage partners', function () {
    $event = Event::factory()->create();
    $url = route('admin.partners.save', $event);
    $this->post($url)->assertRedirect(route('login'));
    $this->actingAs(User::factory()->create())->post($url)->assertForbidden();
    $this->actingAs(User::factory()->admin()->create())->post($url)->assertRedirect(route('security.edit'));
    $this->actingAs(User::factory()->admin()->withTwoFactor()->unverified()->create())->post($url)->assertRedirect(route('verification.notice'));
    $this->actingAs(User::factory()->admin()->withTwoFactor()->create())->get(route('admin.partners.index'))->assertOk();
});

it('omits empty, inactive, draft and other edition partnerships and orders the public projection', function () {
    $old = Event::factory()->published()->create(['year' => 2026]);
    $event = Event::factory()->published()->create(['year' => 2027]);
    $a = partnerCategory($event, 'Second', 2);
    $b = partnerCategory($event, 'First', 1);
    partnerCategory($event, 'Empty');
    $hidden = partnerCategory($event, 'Hidden');
    $hidden->update(['is_active' => false]);
    $this->get('/')->assertInertia(fn (Assert $page) => $page->where('partnerGroups', []));
    $logoPath = (string) Str::uuid().'.png';
    Storage::fake('partner-logos')->put($logoPath, partnerLogoFixture()->getContent());
    $make = fn (Event $edition, PartnershipCategory $category, string $name, int $order, bool $published = true) => $edition->partners()->create([...partnerFields($category), 'name' => $name, 'display_order' => $order, 'is_published' => $published, 'logo_path' => $logoPath]);
    $private = [$make($old, partnerCategory($old, 'Old'), 'Old', 0), $make($event, $b, 'Draft', 0, false), $make($event, $hidden, 'Hidden', 0)];
    $make($event, $a, 'Second group', 0);
    $make($event, $b, 'Last', 2);
    $make($event, $b, 'First logo', 1);
    $this->get('/')->assertInertia(fn (Assert $page) => $page->has('partnerGroups', 2)->where('partnerGroups.0.name', 'First')->has('partnerGroups.0.partners', 2)->where('partnerGroups.0.partners.0.name', 'First logo')->where('partnerGroups.1.name', 'Second')->missing('partnerGroups.0.partners.0.logo_path'));
    foreach ($private as $partner) {
        $this->get(route('partners.logo', $partner))->assertNotFound();
    }
});

it('validates the logo, website and category ownership before saving', function () {
    Storage::fake('partner-logos');
    $this->actingAs(User::factory()->admin()->withTwoFactor()->create());
    $event = Event::factory()->create();
    $category = partnerCategory($event, 'Category');
    $foreign = partnerCategory(Event::factory()->create(), 'Foreign');
    $url = route('admin.partners.save', $event);
    $this->post($url, [...partnerFields($foreign), 'website_url' => 'javascript:void(0)', 'logo' => UploadedFile::fake()->createWithContent('logo.png', '<svg/>')])->assertSessionHasErrors(['partnership_category_id', 'website_url', 'logo']);
    config(['collectiva.logo_max_kb' => 1]);
    $this->post($url, [...partnerFields($category), 'logo' => partnerLogoFixture()->size(3)])->assertSessionHasErrors('logo');
    config(['collectiva.logo_max_kb' => 2048, 'collectiva.logo_max_dimension' => 1]);
    $wide = UploadedFile::fake()->createWithContent('wide.png', file_get_contents(public_path('images/plai-logo.png')));
    $this->post($url, [...partnerFields($category), 'logo' => $wide])->assertSessionHasErrors('logo');
    $this->assertDatabaseCount('event_partners', 0);
    expect(Storage::disk('partner-logos')->allFiles())->toBe([]);
});

it('replaces and deletes branding files with audits and enforces public logo visibility', function () {
    $disk = Storage::fake('partner-logos');
    $this->actingAs(User::factory()->admin()->withTwoFactor()->create());
    $event = Event::factory()->published()->create();
    $category = partnerCategory($event, 'Media');
    $data = partnerFields($category);
    $this->post(route('admin.partners.save', $event), [...$data, 'logo' => partnerLogoFixture()])->assertSessionHasNoErrors();
    $partner = EventPartner::firstOrFail();
    $old = $partner->logo_path;
    $disk->assertExists($old);
    $this->get(route('partners.logo', $partner))->assertOk()->assertHeader('Content-Type', 'image/png');
    $other = Event::factory()->create();
    $this->delete(route('admin.partners.destroy', [$other, $partner]))->assertNotFound();
    $this->post(route('admin.partners.save', [$event, $partner]), [...$data, 'logo' => partnerLogoFixture(), 'is_published' => false])->assertSessionHasNoErrors();
    $disk->assertMissing($old);
    $disk->assertExists($partner->refresh()->logo_path);
    $this->get(route('partners.logo', $partner))->assertNotFound();
    $this->get(route('admin.partners.logo', [$event, $partner]))->assertOk();
    $this->delete(route('admin.partners.category.delete', [$event, $category]))->assertSessionHasErrors('category');
    $this->delete(route('admin.partners.destroy', [$event, $partner]))->assertRedirect();
    $disk->assertMissing($partner->logo_path);
    $this->assertDatabaseHas('admin_audits', ['action' => 'partner.deleted', 'subject_id' => $partner->id]);
});

it('manages categories and filters partner records within the selected edition', function () {
    $event = Event::factory()->create();
    $other = Event::factory()->create();
    $this->actingAs(User::factory()->admin()->withTwoFactor()->create());
    $settings = ['name' => 'Media Partner', 'visual_priority' => 2, 'display_order' => 3, 'is_active' => true];
    $this->post(route('admin.partners.category', $event), $settings)->assertSessionHasNoErrors();
    $category = $event->partnershipCategories()->firstOrFail();
    $this->post(route('admin.partners.category', [$other, $category]), $settings)->assertNotFound();
    $this->post(route('admin.partners.category', [$event, $category]), [...$settings, 'is_active' => false])->assertSessionHasNoErrors();
    $this->assertDatabaseHas('admin_audits', ['action' => 'partner_category.updated', 'subject_id' => $category->id]);
    $event->partners()->create([...partnerFields($category), 'logo_path' => 'fixture.png']);
    $event->partners()->create([...partnerFields($category), 'logo_path' => 'fixture.png', 'is_published' => false]);
    $other->partners()->create([...partnerFields(partnerCategory($other, 'Media')), 'logo_path' => 'fixture.png']);
    $this->get(route('admin.partners.index', ['event' => $event, 'q' => 'fiXt', 'visibility' => 'draft', 'category' => $category->id]))
        ->assertInertia(fn (Assert $page) => $page->has('partners.data', 1)->where('partners.data.0.is_published', false)->where('partners.data.0.event_id', $event->id));
    $empty = partnerCategory($event, 'Empty');
    $this->delete(route('admin.partners.category.delete', [$event, $empty]))->assertRedirect();
    $this->assertDatabaseMissing('partnership_categories', ['id' => $empty->id]);
});
