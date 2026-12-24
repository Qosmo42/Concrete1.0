<?php

use App\Enums\RegistrationStatus;
use App\Filament\Participant\Resources\RegistrationResource\Pages\ListRegistrations;
use App\Filament\Participant\Widgets\MyRegistrations;
use App\Filament\Participant\Widgets\MyRegistrationStats;
use App\Models\AdminAudit;
use App\Models\Announcement;
use App\Models\Competition;
use App\Models\CompetitionRequirement;
use App\Models\Event;
use App\Models\LegalDocumentVersion;
use App\Models\Registration;
use App\Models\RegistrationMember;
use App\Models\Timeline;
use App\Models\User;
use Filament\Facades\Filament;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Livewire\Livewire;
use Tests\Support\LegalFixtures;

uses(DatabaseTransactions::class);

it('uses the existing Fortify login for both temporary panels', function (): void {
    $this->get('/admin-v2')->assertRedirect(route('login'));
    $this->get('/participant-v2')->assertRedirect(route('login'));
});

it('routes unverified panel users to Fortify email verification before other panel gates', function (): void {
    $admin = User::factory()->admin()->unverified()->create();
    $participant = User::factory()->unverified()->create();

    $this->actingAs($admin)->get('/admin-v2')->assertRedirect(route('verification.notice'));
    $this->actingAs($admin)->get(route('verification.notice'))->assertOk();
    $this->actingAs($admin)->get('/participant-v2')->assertForbidden();

    $this->actingAs($participant)->get('/participant-v2')->assertRedirect(route('verification.notice'));
    $this->actingAs($participant)->get(route('verification.notice'))->assertOk();
    $this->actingAs($participant)->get('/admin-v2')->assertForbidden();

    $admin->forceFill(['email_verified_at' => now()])->save();
    $this->actingAs($admin)->get('/admin-v2')->assertRedirect(route('security.edit'));
});

it('denies cross-panel roles and requires confirmed admin two-factor authentication', function (): void {
    $participant = User::factory()->create(['email_verified_at' => now()]);
    LegalFixtures::accept($participant);
    $unconfirmedAdmin = User::factory()->admin()->create(['email_verified_at' => now()]);
    $confirmedAdmin = User::factory()->admin()->withTwoFactor()->create(['email_verified_at' => now()]);

    $this->actingAs($participant)->get('/admin-v2')->assertForbidden();
    $this->actingAs($participant)->get('/participant-v2')->assertOk();
    $this->actingAs($unconfirmedAdmin)->get('/admin-v2')->assertRedirect(route('security.edit'));
    $this->actingAs($confirmedAdmin)->get('/participant-v2')->assertForbidden();
    $this->actingAs($confirmedAdmin)->get('/admin-v2')->assertOk();
});

it('redirects the original dashboard URLs to Filament', function (): void {
    $participant = User::factory()->create(['email_verified_at' => now()]);
    LegalFixtures::accept($participant);
    $admin = User::factory()->admin()->withTwoFactor()->create(['email_verified_at' => now()]);

    $this->actingAs($participant)->get('/dashboard')->assertRedirect('/participant-v2');
    $this->actingAs($admin)->get('/admin')->assertRedirect('/admin-v2');
});

it('requires current legal acceptance on the participant panel', function (): void {
    $admin = User::factory()->admin()->withTwoFactor()->create();
    foreach (['privacy', 'terms'] as $type) {
        $document = LegalDocumentVersion::query()->where('type', $type)->firstOrFail();
        $document->effective_date = now('Asia/Jakarta')->subDay()->toDateString();
        $document->save();
        $document->publish($admin);
    }
    $participant = User::factory()->create(['email_verified_at' => now()]);

    $this->actingAs($participant)->get('/participant-v2')->assertRedirect(route('legal.acceptance.show'));
});

it('protects the Filament competition selection route without creating a registration', function (): void {
    $participant = User::factory()->create(['email_verified_at' => now()]);
    LegalFixtures::accept($participant);
    $admin = User::factory()->admin()->withTwoFactor()->create(['email_verified_at' => now()]);

    $this->actingAs($participant)->get('/participant-v2/choose-competition')->assertOk();
    expect(Registration::query()->count())->toBe(0);
    $this->actingAs($admin)->get('/participant-v2/choose-competition')->assertForbidden();
});

it('keeps participant Livewire dashboard data scoped to the signed-in user', function (): void {
    $participant = User::factory()->create(['email_verified_at' => now()]);
    LegalFixtures::accept($participant);
    $other = User::factory()->create(['email_verified_at' => now()]);
    LegalFixtures::accept($other);
    $ownRegistration = Registration::factory()->create(['user_id' => $participant->id, 'team_name' => 'Tim Sendiri']);
    $otherRegistration = Registration::factory()->create(['user_id' => $other->id, 'team_name' => 'Tim Orang Lain']);

    Filament::setCurrentPanel(Filament::getPanel('participant'));

    Livewire::actingAs($participant)
        ->test(MyRegistrations::class)
        ->assertSee($ownRegistration->registration_code)
        ->assertDontSee($otherRegistration->registration_code);

    Livewire::actingAs($participant)
        ->test(MyRegistrationStats::class)
        ->assertSee('Total')
        ->assertSee('1');
});

it('enforces panel access and ownership on the native registration lists', function (): void {
    $participant = User::factory()->create(['email_verified_at' => now()]);
    LegalFixtures::accept($participant);
    $other = User::factory()->create(['email_verified_at' => now()]);
    LegalFixtures::accept($other);
    $admin = User::factory()->admin()->withTwoFactor()->create(['email_verified_at' => now()]);
    $ownRegistration = Registration::factory()->create(['user_id' => $participant->id]);
    $otherRegistration = Registration::factory()->create(['user_id' => $other->id]);

    $this->actingAs($participant)->get('/admin-v2/registrations')->assertForbidden();
    $this->actingAs($participant)->get('/participant-v2/registrations')->assertOk();

    Filament::setCurrentPanel(Filament::getPanel('participant'));
    Livewire::actingAs($participant)
        ->test(ListRegistrations::class)
        ->assertSee($ownRegistration->registration_code)
        ->assertDontSee($otherRegistration->registration_code);

    $this->actingAs($admin)->get('/participant-v2/registrations')->assertForbidden();
    $this->actingAs($admin)->get('/admin-v2/registrations')->assertOk();
});

it('filters participant registrations by status without exposing another account', function (): void {
    $participant = User::factory()->create(['email_verified_at' => now()]);
    LegalFixtures::accept($participant);
    $other = User::factory()->create(['email_verified_at' => now()]);
    LegalFixtures::accept($other);
    $reviewer = User::factory()->admin()->create();
    $approved = Registration::factory()->create(['user_id' => $participant->id, 'status' => RegistrationStatus::Approved, 'submitted_at' => now(), 'reviewed_by' => $reviewer->id, 'reviewed_at' => now()]);
    $draft = Registration::factory()->create(['user_id' => $participant->id, 'status' => RegistrationStatus::Draft]);
    $otherApproved = Registration::factory()->create(['user_id' => $other->id, 'status' => RegistrationStatus::Approved, 'submitted_at' => now(), 'reviewed_by' => $reviewer->id, 'reviewed_at' => now()]);

    Filament::setCurrentPanel(Filament::getPanel('participant'));
    Livewire::actingAs($participant)->test(ListRegistrations::class)
        ->set('activeTab', 'diterima')
        ->assertSee($approved->registration_code)
        ->assertDontSee($draft->registration_code)
        ->assertDontSee($otherApproved->registration_code)
        ->set('activeTab', 'aktif')
        ->assertSee($draft->registration_code)
        ->assertDontSee($approved->registration_code);
});

it('protects every native admin management list with confirmed two-factor authentication', function (): void {
    $participant = User::factory()->create(['email_verified_at' => now()]);
    LegalFixtures::accept($participant);
    $adminWithoutTwoFactor = User::factory()->admin()->create(['email_verified_at' => now()]);
    $admin = User::factory()->admin()->withTwoFactor()->create(['email_verified_at' => now()]);

    foreach (['events', 'competitions', 'competition-requirements', 'timelines', 'announcements', 'event-partners', 'admin-audits', 'registration-readiness'] as $path) {
        $this->actingAs($participant)->get("/admin-v2/{$path}")->assertForbidden();
        $this->actingAs($adminWithoutTwoFactor)->get("/admin-v2/{$path}")->assertRedirect(route('security.edit'));
        $this->actingAs($admin)->get("/admin-v2/{$path}")->assertOk();
    }
});

it('enforces ownership on Filament registration detail routes', function (): void {
    $owner = User::factory()->create(['email_verified_at' => now()]);
    LegalFixtures::accept($owner);
    $other = User::factory()->create(['email_verified_at' => now()]);
    LegalFixtures::accept($other);
    $admin = User::factory()->admin()->withTwoFactor()->create(['email_verified_at' => now()]);
    $registration = Registration::factory()->create(['user_id' => $owner->id]);

    $this->actingAs($owner)
        ->get("/participant-v2/registrations/{$registration->id}")
        ->assertOk()
        ->assertSee($registration->registration_code);
    $this->actingAs($other)
        ->get("/participant-v2/registrations/{$registration->id}")
        ->assertNotFound();
    $this->actingAs($admin)
        ->get("/admin-v2/registrations/{$registration->id}")
        ->assertOk()
        ->assertSee($registration->registration_code);
});

it('allows a legacy draft to open in the Filament identity wizard but protects other records', function (): void {
    $owner = User::factory()->create(['email_verified_at' => now()]);
    LegalFixtures::accept($owner);
    $other = User::factory()->create(['email_verified_at' => now()]);
    LegalFixtures::accept($other);
    $registration = Registration::factory()->create(['user_id' => $owner->id]);
    RegistrationMember::factory()->leader()->create(['registration_id' => $registration->id, 'full_name' => 'Ketua Lama']);

    $this->actingAs($owner)
        ->get("/participant-v2/registrations/{$registration->id}/edit")
        ->assertOk()
        ->assertSee('Ketua Lama');
    $this->actingAs($other)
        ->get("/participant-v2/registrations/{$registration->id}/edit")
        ->assertNotFound();
});

it('opens the Filament wizard after submission only for a revision before its deadline', function (): void {
    $owner = User::factory()->create(['email_verified_at' => now()]);
    LegalFixtures::accept($owner);
    $competition = Competition::factory()->create(['revision_deadline_at' => now()->addHour()]);
    $registration = Registration::factory()->create([
        'user_id' => $owner->id,
        'competition_id' => $competition->id,
        'status' => RegistrationStatus::Submitted,
        'submitted_at' => now(),
    ]);

    $this->actingAs($owner)->get("/participant-v2/registrations/{$registration->id}/edit")->assertForbidden();

    $registration->forceFill([
        'status' => RegistrationStatus::RevisionRequired,
        'reviewed_by' => User::factory()->admin()->withTwoFactor()->create()->id,
        'reviewed_at' => now(),
        'review_notes' => 'Mohon perbaiki identitas peserta.',
    ])->save();
    $this->actingAs($owner)->get("/participant-v2/registrations/{$registration->id}/edit")->assertOk();

    $competition->revision_deadline_at = now()->subSecond();
    $competition->save();
    $this->actingAs($owner)->get("/participant-v2/registrations/{$registration->id}/edit")->assertForbidden();
});

it('does not expose internal rejection notes in the participant Filament detail', function (): void {
    $owner = User::factory()->create(['email_verified_at' => now()]);
    LegalFixtures::accept($owner);
    $admin = User::factory()->admin()->withTwoFactor()->create(['email_verified_at' => now()]);
    $registration = Registration::factory()->create([
        'user_id' => $owner->id,
        'status' => RegistrationStatus::Rejected,
        'submitted_at' => now(),
        'reviewed_at' => now(),
        'reviewed_by' => $admin->id,
        'review_notes' => 'Catatan internal panitia yang tidak untuk peserta',
    ]);

    $this->actingAs($owner)
        ->get("/participant-v2/registrations/{$registration->id}")
        ->assertOk()
        ->assertDontSee('Catatan internal panitia yang tidak untuk peserta');
});

it('renders native admin detail pages without exposing them to participants', function (): void {
    $admin = User::factory()->admin()->withTwoFactor()->create(['email_verified_at' => now()]);
    $participant = User::factory()->create(['email_verified_at' => now()]);
    LegalFixtures::accept($participant);
    $event = Event::factory()->create();
    $competition = Competition::factory()->create(['event_id' => $event->id]);
    $requirement = CompetitionRequirement::factory()->create(['competition_id' => $competition->id]);
    $timeline = Timeline::factory()->create(['event_id' => $event->id]);
    $announcement = Announcement::factory()->create(['event_id' => $event->id]);
    $category = $event->partnershipCategories()->create(['name' => 'Pendukung']);
    $partner = $event->partners()->create(['partnership_category_id' => $category->id, 'name' => 'Mitra', 'logo_path' => 'unused.png']);
    $audit = AdminAudit::create(['user_id' => $admin->id, 'action' => 'test.view', 'subject_type' => Event::class, 'subject_id' => $event->id]);

    foreach (['events' => $event, 'competitions' => $competition, 'competition-requirements' => $requirement, 'timelines' => $timeline, 'announcements' => $announcement, 'event-partners' => $partner, 'admin-audits' => $audit] as $path => $record) {
        $this->actingAs($participant)->get("/admin-v2/{$path}/{$record->id}")->assertForbidden();
        $this->actingAs($admin)->get("/admin-v2/{$path}/{$record->id}")->assertOk();
    }
});
