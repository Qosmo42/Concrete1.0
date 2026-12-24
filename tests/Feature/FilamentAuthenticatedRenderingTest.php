<?php

use App\Enums\CompetitionStatus;
use App\Enums\MemberRole;
use App\Enums\RegistrationStatus;
use App\Filament\Admin\Resources\EventPartnerResource\Pages\ListEventPartners;
use App\Filament\Admin\Resources\EventResource\Pages\ViewEvent;
use App\Filament\Admin\Resources\EventResource\RelationManagers\PartnershipCategoriesRelationManager;
use App\Filament\Admin\Resources\RegistrationResource\Pages\ListRegistrations as AdminListRegistrations;
use App\Filament\Admin\Resources\RegistrationResource\Pages\ViewRegistration as AdminViewRegistration;
use App\Filament\Admin\Resources\RegistrationResource\RelationManagers\DocumentsRelationManager;
use App\Filament\Admin\Widgets\AdminReadinessChecklist;
use App\Filament\Admin\Widgets\CompetitionReadiness;
use App\Filament\Admin\Widgets\CompetitionsSummary;
use App\Filament\Admin\Widgets\RecentRegistrations;
use App\Filament\Admin\Widgets\RegistrationStats;
use App\Filament\Admin\Widgets\VerificationQueue;
use App\Filament\Participant\Pages\ParticipantAnnouncements;
use App\Filament\Participant\Resources\RegistrationResource\Pages\ViewRegistration as ParticipantViewRegistration;
use App\Filament\Participant\Resources\RegistrationResource\RelationManagers\MembersRelationManager;
use App\Filament\Participant\Widgets\MyRegistrations;
use App\Filament\Participant\Widgets\RegistrationNextStep;
use App\Models\AdminAudit;
use App\Models\Announcement;
use App\Models\Competition;
use App\Models\CompetitionRequirement;
use App\Models\Event;
use App\Models\Registration;
use App\Models\RegistrationDocument;
use App\Models\RegistrationMember;
use App\Models\Timeline;
use App\Models\User;
use App\Support\AdminEditionSelection;
use Filament\Facades\Filament;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Livewire\Livewire;
use Tests\Support\LegalFixtures;

uses(RefreshDatabase::class);

it('shows a historical document submission for an accepted registration without hiding current missing requirements', function (): void {
    $participant = User::factory()->create(['email_verified_at' => now()]);
    LegalFixtures::accept($participant);
    $reviewer = User::factory()->admin()->create();
    $event = Event::factory()->published()->create();
    $competition = Competition::factory()->create(['event_id' => $event->id]);
    Registration::factory()->create(['user_id' => $participant->id, 'competition_id' => $competition->id,
        'status' => RegistrationStatus::Approved, 'submitted_at' => now()->subDay(), 'reviewed_at' => now(), 'reviewed_by' => $reviewer->id]);

    Filament::setCurrentPanel(Filament::getPanel('participant'));
    Livewire::actingAs($participant)->test(RegistrationNextStep::class)
        ->assertSee('Dokumen dikirim')->assertSee('Beberapa persyaratan saat ini belum lengkap')
        ->assertDontSee('Dokumen disetujui');
});

it('filters participant announcements without showing unpublished records', function (): void {
    $participant = User::factory()->create(['email_verified_at' => now()]);
    LegalFixtures::accept($participant);
    $event = Event::factory()->published()->create();
    Announcement::factory()->published()->create(['event_id' => $event->id, 'title' => 'Jadwal resmi unik', 'category' => 'schedule']);
    Announcement::factory()->published()->create(['event_id' => $event->id, 'title' => 'Kabar pendaftaran unik', 'category' => 'registration']);
    Announcement::factory()->create(['event_id' => $event->id, 'title' => 'Jadwal draf rahasia', 'category' => 'schedule']);

    Filament::setCurrentPanel(Filament::getPanel('participant'));
    Livewire::actingAs($participant)->test(ParticipantAnnouncements::class)
        ->set('search', 'jadwal')->set('category', 'schedule')
        ->assertSee('Jadwal resmi unik')->assertDontSee('Kabar pendaftaran unik')->assertDontSee('Jadwal draf rahasia');
});

it('only shows published competitions in the active participant edition', function (): void {
    $participant = User::factory()->create(['email_verified_at' => now()]);
    LegalFixtures::accept($participant);
    $event = Event::factory()->published()->create();
    $visible = Competition::factory()->create(['event_id' => $event->id, 'status' => CompetitionStatus::Published]);
    $draft = Competition::factory()->create(['event_id' => $event->id]);

    $this->actingAs($participant)->get('/participant-v2/competition/'.$visible->slug)->assertOk()->assertSee($visible->name);
    $this->get('/participant-v2/competition/'.$draft->slug)->assertNotFound();
});

it('renders every admin page with populated synthetic records and native widgets', function (): void {
    $admin = User::factory()->admin()->withTwoFactor()->create(['email_verified_at' => now()]);
    $event = Event::factory()->published()->create(['name' => 'Edisi Sintetis 2027', 'year' => 2027]);
    $competition = Competition::factory()->create(['event_id' => $event->id, 'name' => 'Kompetisi Sintetis']);
    $requirement = CompetitionRequirement::factory()->create(['competition_id' => $competition->id, 'name' => 'Dokumen Sintetis']);
    $registration = Registration::factory()->create(['competition_id' => $competition->id]);
    $document = RegistrationDocument::factory()->create(['registration_id' => $registration->id, 'competition_id' => $competition->id, 'competition_requirement_id' => $requirement->id]);
    $timeline = Timeline::factory()->create(['event_id' => $event->id]);
    $announcement = Announcement::factory()->create(['event_id' => $event->id]);
    $category = $event->partnershipCategories()->create(['name' => 'Kategori Sintetis']);
    $partner = $event->partners()->create(['partnership_category_id' => $category->id, 'name' => 'Partner Sintetis', 'logo_path' => 'unused.png']);
    $audit = AdminAudit::create(['user_id' => $admin->id, 'action' => 'test.render', 'subject_type' => Event::class, 'subject_id' => $event->id]);

    $pages = [
        '/admin-v2', '/admin-v2/registration-readiness', '/admin-v2/profile', '/admin-v2/account-settings', '/admin-v2/security',
        '/admin-v2/events', "/admin-v2/events/{$event->id}",
        '/admin-v2/competitions', "/admin-v2/competitions/{$competition->id}",
        '/admin-v2/competition-requirements', "/admin-v2/competition-requirements/{$requirement->id}",
        '/admin-v2/registrations', "/admin-v2/registrations/{$registration->id}",
        '/admin-v2/timelines', "/admin-v2/timelines/{$timeline->id}",
        '/admin-v2/announcements', "/admin-v2/announcements/{$announcement->id}",
        '/admin-v2/event-partners', "/admin-v2/event-partners/{$partner->id}",
        '/admin-v2/admin-audits', "/admin-v2/admin-audits/{$audit->id}",
    ];

    foreach ($pages as $page) {
        $this->actingAs($admin)->get($page)->assertOk();
    }

    Filament::setCurrentPanel(Filament::getPanel('admin'));
    foreach ([RegistrationStats::class, CompetitionsSummary::class, RecentRegistrations::class, VerificationQueue::class, CompetitionReadiness::class, AdminReadinessChecklist::class] as $widget) {
        Livewire::actingAs($admin)->test($widget)->assertOk();
    }
    Livewire::actingAs($admin)->test(PartnershipCategoriesRelationManager::class, ['ownerRecord' => $event, 'pageClass' => ViewEvent::class])->assertOk()->assertSee('Kategori Sintetis');
    Livewire::actingAs($admin)->test(DocumentsRelationManager::class, ['ownerRecord' => $registration, 'pageClass' => AdminViewRegistration::class])->assertOk()->assertSee($document->original_filename);
});

it('scopes admin dashboard records to the selected actual edition', function (): void {
    $admin = User::factory()->admin()->withTwoFactor()->create(['email_verified_at' => now()]);
    $olderEvent = Event::factory()->published()->create(['name' => 'Edisi Lama', 'year' => 2026]);
    $currentEvent = Event::factory()->published()->create(['name' => 'Edisi Aktif', 'year' => 2027]);
    $olderCompetition = Competition::factory()->create(['event_id' => $olderEvent->id, 'name' => 'Kompetisi Lama']);
    $currentCompetition = Competition::factory()->create(['event_id' => $currentEvent->id, 'name' => 'Kompetisi Aktif']);
    $olderRegistration = Registration::factory()->create(['competition_id' => $olderCompetition->id]);
    $currentRegistration = Registration::factory()->create(['competition_id' => $currentCompetition->id]);

    expect(app(AdminEditionSelection::class)->eventId(null))->toBe($currentEvent->id)
        ->and(app(AdminEditionSelection::class)->eventId(['event_id' => $olderEvent->id]))->toBe($olderEvent->id);

    Filament::setCurrentPanel(Filament::getPanel('admin'));
    Livewire::actingAs($admin)->test(RecentRegistrations::class, ['pageFilters' => ['event_id' => $olderEvent->id]])
        ->assertSee($olderRegistration->registration_code)
        ->assertDontSee($currentRegistration->registration_code);
    Livewire::actingAs($admin)->test(CompetitionsSummary::class, ['pageFilters' => ['event_id' => $olderEvent->id]])
        ->assertSee('Kompetisi Lama')
        ->assertDontSee('Kompetisi Aktif');
});

it('filters populated admin tables by registration status and partner edition', function (): void {
    $admin = User::factory()->admin()->withTwoFactor()->create(['email_verified_at' => now()]);
    $firstEvent = Event::factory()->create();
    $secondEvent = Event::factory()->create();
    $firstCompetition = Competition::factory()->create(['event_id' => $firstEvent->id]);
    $secondCompetition = Competition::factory()->create(['event_id' => $secondEvent->id]);
    $draft = Registration::factory()->create(['competition_id' => $firstCompetition->id, 'school_name' => 'Sekolah A']);
    $submitted = Registration::factory()->create(['competition_id' => $firstCompetition->id, 'school_name' => 'Sekolah A', 'status' => RegistrationStatus::Submitted, 'submitted_at' => now()]);
    $otherEdition = Registration::factory()->create(['competition_id' => $secondCompetition->id, 'school_name' => 'Sekolah B']);
    $firstCategory = $firstEvent->partnershipCategories()->create(['name' => 'Kategori Pertama']);
    $secondCategory = $secondEvent->partnershipCategories()->create(['name' => 'Kategori Kedua']);
    $firstPartner = $firstEvent->partners()->create(['partnership_category_id' => $firstCategory->id, 'name' => 'Partner Pertama', 'logo_path' => 'unused.png']);
    $secondPartner = $secondEvent->partners()->create(['partnership_category_id' => $secondCategory->id, 'name' => 'Partner Kedua', 'logo_path' => 'unused.png']);

    Filament::setCurrentPanel(Filament::getPanel('admin'));
    Livewire::actingAs($admin)->test(AdminListRegistrations::class)
        ->filterTable('status', RegistrationStatus::Submitted->value)
        ->assertCanSeeTableRecords([$submitted])
        ->assertCanNotSeeTableRecords([$draft]);
    Livewire::actingAs($admin)->test(AdminListRegistrations::class)
        ->filterTable('edition', $firstEvent->id)
        ->filterTable('school_name', 'Sekolah A')
        ->assertCanSeeTableRecords([$draft, $submitted])
        ->assertCanNotSeeTableRecords([$otherEdition]);
    Livewire::actingAs($admin)->test(ListEventPartners::class)
        ->filterTable('event_id', $firstEvent->id)
        ->assertCanSeeTableRecords([$firstPartner])
        ->assertCanNotSeeTableRecords([$secondPartner]);
});

it('renders every participant page with an owned synthetic draft and native widgets', function (): void {
    $participant = User::factory()->create(['email_verified_at' => now()]);
    LegalFixtures::accept($participant);
    $event = Event::factory()->published()->create(['name' => 'Edisi Sintetis 2027', 'year' => 2027]);
    $competition = Competition::factory()->create(['event_id' => $event->id, 'name' => 'Kompetisi Sintetis']);
    $registration = Registration::factory()->create(['competition_id' => $competition->id, 'user_id' => $participant->id]);
    RegistrationMember::factory()->leader()->create(['registration_id' => $registration->id, 'full_name' => 'Ketua Sintetis']);
    $announcement = Announcement::factory()->published()->create(['event_id' => $event->id, 'title' => 'Agenda resmi peserta', 'slug' => 'agenda-resmi-peserta']);

    $pages = [
        '/participant-v2', '/participant-v2/choose-competition', '/participant-v2/registrations',
        "/participant-v2/registrations/{$registration->id}", "/participant-v2/registrations/{$registration->id}/edit",
        "/participant-v2/registrations/{$registration->id}/documents", '/participant-v2/profile',
        '/participant-v2/account-settings', '/participant-v2/security',
        '/participant-v2/schedule', '/participant-v2/announcements',
        "/participant-v2/announcements/{$announcement->slug}", '/participant-v2/competition-guide',
        '/participant-v2/help', '/participant-v2/legal-documents',
    ];
    foreach ($pages as $page) {
        $this->actingAs($participant)->get($page)->assertOk();
    }

    Filament::setCurrentPanel(Filament::getPanel('participant'));
    Livewire::actingAs($participant)->test(RegistrationNextStep::class)->assertOk()->assertSee('Kompetisi Sintetis');
    Livewire::actingAs($participant)->test(MyRegistrations::class)->assertOk()->assertSee($registration->registration_code);
    Livewire::actingAs($participant)->test(MembersRelationManager::class, ['ownerRecord' => $registration, 'pageClass' => ParticipantViewRegistration::class])->assertOk()->assertSee('Ketua Sintetis');
});

it('shows the owned registration summary with participant and advisor sections', function (): void {
    $participant = User::factory()->create(['email_verified_at' => now()]);
    LegalFixtures::accept($participant);
    $event = Event::factory()->published()->create();
    $competition = Competition::factory()->create(['event_id' => $event->id]);
    $registration = Registration::factory()->create(['user_id' => $participant->id, 'competition_id' => $competition->id]);
    RegistrationMember::factory()->leader()->create(['registration_id' => $registration->id, 'full_name' => 'Ketua Contoh']);
    RegistrationMember::factory()->create(['registration_id' => $registration->id, 'member_role' => MemberRole::Advisor, 'full_name' => 'Guru Contoh']);

    $this->actingAs($participant)->get('/participant-v2/registrations/'.$registration->id)
        ->assertOk()->assertSee('Perjalanan pendaftaran')->assertSee('Ketua Contoh')->assertSee('Guru Contoh')
        ->assertSee('Dokumen tim')->assertSee('Dokumen individual peserta');
    $other = User::factory()->create(['email_verified_at' => now()]);
    LegalFixtures::accept($other);
    $this->actingAs($other)->get('/participant-v2/registrations/'.$registration->id)->assertNotFound();
});

it('offers private document links only after the security inspection succeeds', function (): void {
    $participant = User::factory()->create(['email_verified_at' => now()]);
    LegalFixtures::accept($participant);
    $event = Event::factory()->published()->create();
    $competition = Competition::factory()->create(['event_id' => $event->id]);
    $registration = Registration::factory()->create(['user_id' => $participant->id, 'competition_id' => $competition->id]);
    $document = RegistrationDocument::factory()->create(['registration_id' => $registration->id, 'competition_id' => $competition->id]);
    $preview = route('participant.registrations.documents.preview', [$registration, $document]);
    $download = route('participant.registrations.documents.download', [$registration, $document]);

    $this->actingAs($participant)->get('/participant-v2/registrations/'.$registration->id)
        ->assertOk()->assertSee($preview, false)->assertSee($download, false);
    $document->update(['security_status' => 'pending']);
    $this->get('/participant-v2/registrations/'.$registration->id)
        ->assertOk()->assertDontSee($preview, false)->assertDontSee($download, false);
});

it('keeps unpublished and other-edition announcements out of the participant panel', function (): void {
    $participant = User::factory()->create(['email_verified_at' => now()]);
    LegalFixtures::accept($participant);
    $current = Event::factory()->published()->create(['year' => 2027]);
    $older = Event::factory()->published()->create(['year' => 2026]);
    $draft = Announcement::factory()->create(['event_id' => $current->id, 'slug' => 'draft-only']);
    $other = Announcement::factory()->published()->create(['event_id' => $older->id, 'slug' => 'older-edition']);

    $this->actingAs($participant)->get('/participant-v2/announcements')->assertOk()
        ->assertDontSee($draft->title)->assertDontSee($other->title);
    $this->actingAs($participant)->get('/participant-v2/announcements/draft-only')->assertNotFound();
    $this->actingAs($participant)->get('/participant-v2/announcements/older-edition')->assertNotFound();
});

it('shows dashboard cards using the participant current-edition records', function (): void {
    $participant = User::factory()->create(['email_verified_at' => now()]);
    LegalFixtures::accept($participant);
    $event = Event::factory()->published()->create(['name' => 'PLAI COLLECTIVA 2027', 'year' => 2027]);
    $competition = Competition::factory()->create(['event_id' => $event->id, 'name' => 'PLAI FLAGHUNT', 'slug' => 'plai-flaghunt']);
    $reviewer = User::factory()->admin()->create();
    $registration = Registration::factory()->create([
        'competition_id' => $competition->id, 'user_id' => $participant->id,
        'status' => RegistrationStatus::Approved, 'submitted_at' => now()->subDay(), 'reviewed_at' => now(),
        'reviewed_by' => $reviewer->id,
    ]);
    Timeline::factory()->create(['event_id' => $event->id, 'title' => 'Technical Meeting', 'starts_at' => now()->addDays(3)]);
    Announcement::factory()->published()->create(['event_id' => $event->id, 'title' => 'Informasi peserta', 'slug' => 'informasi-peserta']);

    Filament::setCurrentPanel(Filament::getPanel('participant'));
    Livewire::actingAs($participant)->test(RegistrationNextStep::class)
        ->assertSee('Pendaftaran Saya')->assertSee('PLAI FLAGHUNT')->assertSee($registration->registration_code)
        ->assertSee('Agenda Berikutnya')->assertSee('Technical Meeting')
        ->assertSee('Perjalanan Pendaftaran')->assertSee('Pengumuman Terbaru')->assertSee('Informasi peserta')
        ->assertSee('Akses Cepat')->assertDontSee('Lanjutkan Pendaftaran');

    $this->actingAs($participant)->get('/participant-v2')->assertOk()
        ->assertSee('.collectiva-dashboard-hero', false);
});
