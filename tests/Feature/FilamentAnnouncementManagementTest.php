<?php

use App\Actions\Content\ManageAnnouncement;
use App\Filament\Admin\Resources\AnnouncementResource\Pages\ListAnnouncements;
use App\Filament\Admin\Resources\AnnouncementResource\Pages\ViewAnnouncement;
use App\Models\AdminAudit;
use App\Models\Announcement;
use App\Models\Competition;
use App\Models\Event;
use App\Models\User;
use Filament\Facades\Filament;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Validation\ValidationException;
use Livewire\Livewire;

uses(RefreshDatabase::class);

it('opens the announcement creation form for an administrator with confirmed two-factor authentication', function (): void {
    $admin = User::factory()->admin()->withTwoFactor()->create(['email_verified_at' => now()]);
    Event::factory()->create();
    Filament::setCurrentPanel(Filament::getPanel('admin'));

    $page = Livewire::actingAs($admin)->test(ListAnnouncements::class)
        ->mountAction('createAnnouncement')->assertActionMounted('createAnnouncement');
    expect($page->instance()->mountedActionShouldOpenModal())->toBeTrue();
});

it('rejects a competition from another edition as an announcement field error', function (): void {
    $admin = User::factory()->admin()->withTwoFactor()->create(['email_verified_at' => now()]);
    $event = Event::factory()->create();
    $otherCompetition = Competition::factory()->create();
    expect(fn () => app(ManageAnnouncement::class)->create($admin, [
        'event_id' => $event->id,
        'competition_id' => $otherCompetition->id,
        'title' => 'Pengumuman uji',
        'content' => 'Isi pengumuman uji.',
        'category' => 'general',
        'status' => 'draft',
    ]))->toThrow(ValidationException::class);

    expect(Announcement::query()->where('title', 'Pengumuman uji')->exists())->toBeFalse();
});

it('offers only competitions from the selected edition in the announcement form', function (): void {
    $admin = User::factory()->admin()->withTwoFactor()->create(['email_verified_at' => now()]);
    $event = Event::factory()->create();
    $competition = Competition::factory()->create(['event_id' => $event->id]);
    $other = Competition::factory()->create();
    Filament::setCurrentPanel(Filament::getPanel('admin'));

    Livewire::actingAs($admin)->test(ListAnnouncements::class)->mountAction('createAnnouncement')
        ->fillForm(['event_id' => $event->id])
        ->assertFormFieldExists('competition_id', fn ($field): bool => array_key_exists($competition->id, $field->getOptions()) && ! array_key_exists($other->id, $field->getOptions()));
});

it('creates and updates an announcement through the audited Filament workflow', function (): void {
    $admin = User::factory()->admin()->withTwoFactor()->create(['email_verified_at' => now()]);
    $event = Event::factory()->create();
    $competition = Competition::factory()->create(['event_id' => $event->id]);
    Filament::setCurrentPanel(Filament::getPanel('admin'));

    Livewire::actingAs($admin)->test(ListAnnouncements::class)
        ->callAction('createAnnouncement', [
            'event_id' => $event->id,
            'competition_id' => $competition->id,
            'title' => 'Jadwal baru',
            'content' => 'Jadwal kegiatan akan diumumkan.',
            'category' => 'schedule',
            'status' => 'draft',
        ])
        ->assertHasNoActionErrors();
    $announcement = Announcement::query()->where('event_id', $event->id)->where('title', 'Jadwal baru')->firstOrFail();
    Livewire::actingAs($admin)->test(ViewAnnouncement::class, ['record' => $announcement->id])
        ->callAction('editAnnouncement', [
            'event_id' => $event->id,
            'competition_id' => $competition->id,
            'title' => 'Jadwal diperbarui',
            'content' => 'Jadwal kegiatan telah diperbarui.',
            'category' => 'schedule',
            'status' => 'draft',
        ])
        ->assertHasNoActionErrors();
    expect($announcement->fresh()->title)->toBe('Jadwal diperbarui');
    expect(AdminAudit::query()->where('action', 'announcement.created')->where('subject_id', $announcement->id)->exists())->toBeTrue();
    expect(AdminAudit::query()->where('action', 'announcement.updated')->where('subject_id', $announcement->id)->exists())->toBeTrue();
});

it('publishes an announcement when the publication date is left empty', function (): void {
    $admin = User::factory()->admin()->withTwoFactor()->create(['email_verified_at' => now()]);
    $event = Event::factory()->published()->create();
    Filament::setCurrentPanel(Filament::getPanel('admin'));

    Livewire::actingAs($admin)->test(ListAnnouncements::class)
        ->callAction('createAnnouncement', ['event_id' => $event->id, 'title' => 'Pengumuman terbit', 'content' => 'Informasi untuk peserta.', 'category' => 'general', 'status' => 'published', 'published_at' => null])
        ->assertHasNoActionErrors();

    expect(Announcement::query()->publiclyVisible()->where('title', 'Pengumuman terbit')->exists())->toBeTrue();
});

it('reports a duplicate announcement slug without creating a second record', function (): void {
    $admin = User::factory()->admin()->withTwoFactor()->create(['email_verified_at' => now()]);
    $event = Event::factory()->create();
    Announcement::factory()->create(['event_id' => $event->id, 'slug' => 'jadwal-sama']);
    Filament::setCurrentPanel(Filament::getPanel('admin'));

    Livewire::actingAs($admin)->test(ListAnnouncements::class)
        ->callAction('createAnnouncement', ['event_id' => $event->id, 'title' => 'Jadwal sama', 'content' => 'Informasi.', 'category' => 'general', 'status' => 'draft'])
        ->assertHasErrors(['mountedActions.0.data.slug'])->assertNotified('Pengumuman belum disimpan');

    expect(Announcement::query()->where('event_id', $event->id)->count())->toBe(1);
});

it('keeps the edit form open with a field error for a duplicate slug', function (): void {
    $admin = User::factory()->admin()->withTwoFactor()->create(['email_verified_at' => now()]);
    $event = Event::factory()->create();
    $existing = Announcement::factory()->create(['event_id' => $event->id, 'slug' => 'sudah-ada']);
    $announcement = Announcement::factory()->create(['event_id' => $event->id, 'slug' => 'dapat-diubah']);
    Filament::setCurrentPanel(Filament::getPanel('admin'));

    Livewire::actingAs($admin)->test(ViewAnnouncement::class, ['record' => $announcement->id])
        ->callAction('editAnnouncement', ['event_id' => $event->id, 'slug' => $existing->slug, 'title' => 'Judul uji', 'content' => 'Isi uji.', 'category' => 'general', 'status' => 'draft'])
        ->assertHasErrors(['mountedActions.0.data.slug'])->assertNotified('Pengumuman belum disimpan');

    expect($announcement->fresh()->slug)->toBe('dapat-diubah');
});
