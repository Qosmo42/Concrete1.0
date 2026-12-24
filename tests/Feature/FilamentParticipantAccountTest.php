<?php

use App\Enums\UserRole;
use App\Filament\Participant\Pages\AccountSecurity;
use App\Filament\Participant\Pages\ProfilePage;
use App\Models\Competition;
use App\Models\CompetitionRequirement;
use App\Models\Event;
use App\Models\LegalDocumentVersion;
use App\Models\Registration;
use App\Models\RegistrationDocument;
use App\Models\RegistrationMember;
use App\Models\User;
use App\Services\RegistrationAvailability;
use App\Support\AuthenticatedDestination;
use Filament\Facades\Filament;
use Illuminate\Auth\Notifications\VerifyEmail;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Storage;
use Livewire\Livewire;
use PragmaRX\Google2FA\Google2FA;
use Tests\Support\LegalFixtures;

uses(DatabaseTransactions::class);

it('shows only the available leader photo on the participant profile', function (): void {
    $participant = User::factory()->create(['email_verified_at' => now()]);
    LegalFixtures::accept($participant);
    $event = Event::factory()->published()->create();
    $competition = Competition::factory()->create(['event_id' => $event->id]);
    $registration = Registration::factory()->create(['user_id' => $participant->id, 'competition_id' => $competition->id]);
    $leader = RegistrationMember::factory()->leader()->create(['registration_id' => $registration->id]);
    $requirement = CompetitionRequirement::factory()->create([
        'competition_id' => $competition->id, 'name' => 'Pas Foto Peserta', 'type' => 'document',
        'applies_to' => 'participant', 'allowed_mime_types' => ['image/png'], 'maximum_file_size_kb' => 2048,
    ]);
    $png = base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', true);
    $photo = RegistrationDocument::factory()->create([
        'registration_id' => $registration->id, 'registration_member_id' => $leader->id, 'competition_requirement_id' => $requirement->id,
        'original_filename' => 'pas-foto.png', 'mime_type' => 'image/png', 'file_size' => strlen($png),
    ]);
    Storage::fake('participant-private')->put($photo->file_path, $png);
    $url = route('participant.registrations.documents.preview', [$registration, $photo]);

    $member = RegistrationMember::factory()->create(['registration_id' => $registration->id]);
    $memberPhoto = RegistrationDocument::factory()->create(['registration_id' => $registration->id, 'registration_member_id' => $member->id, 'competition_requirement_id' => $requirement->id, 'mime_type' => 'image/jpeg']);
    $memberUrl = route('participant.registrations.documents.preview', [$registration, $memberPhoto]);

    $this->actingAs($participant)->get('/participant-v2/profile')->assertOk()
        ->assertSee('src="'.$url.'"', false)->assertDontSee($memberUrl, false);
    $this->get($url)->assertOk()->assertHeader('Content-Type', 'image/png');
    $other = User::factory()->create();
    LegalFixtures::accept($other);
    $this->actingAs($other)->get('/participant-v2/profile')->assertOk()->assertDontSee($url, false);

    $this->mock(RegistrationAvailability::class)->shouldReceive('forCompetition')->andReturn(['available' => true]);
    Filament::setCurrentPanel(Filament::getPanel('participant'));
    $editor = Livewire::actingAs($participant)->test(ProfilePage::class)->mountAction('editProfile')
        ->assertMountedActionModalSeeHtml(['data-member-id="'.$leader->id.'"', 'data-requirement-id="'.$requirement->id.'"', 'src="'.$url.'"'])
        ->assertMountedActionModalSee(['Ganti foto', 'Simpan perubahan', 'Maks. 2 MiB'])
        ->setActionData(['name' => 'Nama belum disimpan', 'email' => $participant->email]);

    $photo->update(['sha256' => hash('sha256', $png)]);
    $editor->call('forceRender')->assertActionDataSet(['name' => 'Nama belum disimpan'])
        ->assertSee('src="'.$url.'?v='.substr($photo->sha256, 0, 12).'"', false);

    $photo->update(['security_status' => 'pending']);
    $this->actingAs($participant)->get('/participant-v2/profile')->assertOk()
        ->assertDontSee($url, false)->assertDontSee($memberUrl, false);

    $registration->forceFill(['status' => 'submitted', 'submitted_at' => now()])->save();
    Livewire::actingAs($participant)->test(ProfilePage::class)->mountAction('editProfile')
        ->assertMountedActionModalDontSeeHtml('data-collectiva-upload')
        ->assertMountedActionModalSee('Simpan perubahan');
});

it('serves native participant account pages and denies other roles', function (): void {
    $participant = User::factory()->create(['email_verified_at' => now()]);
    LegalFixtures::accept($participant);
    $admin = User::factory()->admin()->withTwoFactor()->create(['email_verified_at' => now()]);

    $this->get('/participant-v2/profile')->assertRedirect(route('login'));
    foreach (['profile', 'account-settings', 'security'] as $slug) {
        $this->actingAs($participant)->get("/participant-v2/{$slug}")->assertOk();
        $this->actingAs($admin)->get("/participant-v2/{$slug}")->assertForbidden();
    }
});

it('updates only the signed-in participant profile through the native action', function (): void {
    $owner = User::factory()->create(['email_verified_at' => now()]);
    LegalFixtures::accept($owner);
    $other = User::factory()->create(['email_verified_at' => now()]);
    LegalFixtures::accept($other);
    Filament::setCurrentPanel(Filament::getPanel('participant'));

    Livewire::actingAs($owner)->test(ProfilePage::class)
        ->callAction('editProfile', [
            'name' => 'Nama Baru',
            'email' => $owner->email,
            'role' => 'admin',
            'password' => 'compromised',
        ])->assertHasNoActionErrors();

    expect($owner->fresh()->name)->toBe('Nama Baru')
        ->and($owner->fresh()->hasRole(UserRole::Participant))->toBeTrue()
        ->and($other->fresh()->name)->toBe($other->name)
        ->and(Hash::check('compromised', $owner->fresh()->password))->toBeFalse();
});

it('invalidates email verification when the native profile action changes email', function (): void {
    Notification::fake();
    $participant = User::factory()->create(['email_verified_at' => now()]);
    LegalFixtures::accept($participant);
    Filament::setCurrentPanel(Filament::getPanel('participant'));

    Livewire::actingAs($participant)->test(ProfilePage::class)
        ->callAction('editProfile', ['name' => $participant->name, 'email' => 'new-email@example.invalid'])
        ->assertHasNoActionErrors()
        ->assertRedirect(route('verification.notice'));

    expect($participant->fresh()->email)->toBe('new-email@example.invalid')
        ->and($participant->fresh()->email_verified_at)->toBeNull();
    Notification::assertSentTo($participant, VerifyEmail::class);
    $this->actingAs($participant)->get('/participant-v2/profile')->assertRedirect(route('verification.notice'));
    $this->actingAs($participant)->get(route('verification.notice'))->assertOk();
});

it('requires the current password and preserves hashing on native password change', function (): void {
    $participant = User::factory()->create(['email_verified_at' => now(), 'password' => 'old-secret']);
    LegalFixtures::accept($participant);
    Filament::setCurrentPanel(Filament::getPanel('participant'));

    Livewire::actingAs($participant)->test(AccountSecurity::class)
        ->callAction('changePassword', ['current_password' => 'wrong', 'password' => 'New-secret-123!', 'password_confirmation' => 'New-secret-123!'])
        ->assertHasErrors();
    expect(Hash::check('old-secret', $participant->fresh()->password))->toBeTrue();

    Livewire::actingAs($participant)->test(AccountSecurity::class)
        ->callAction('changePassword', ['current_password' => 'old-secret', 'password' => 'New-secret-123!', 'password_confirmation' => 'New-secret-123!'])
        ->assertHasNoActionErrors();
    expect(Hash::check('New-secret-123!', $participant->fresh()->password))->toBeTrue();
});

it('keeps legal enforcement and uses native account navigation without legacy destinations', function (): void {
    $participant = User::factory()->create(['email_verified_at' => now()]);
    $admin = User::factory()->admin()->withTwoFactor()->create();
    foreach (['privacy', 'terms'] as $type) {
        $document = LegalDocumentVersion::query()->where('type', $type)->firstOrFail();
        $document->effective_date = now('Asia/Jakarta')->subDay()->toDateString();
        $document->save();
        $document->publish($admin);
    }
    $this->actingAs($participant)->get('/participant-v2/profile')->assertRedirect(route('legal.acceptance.show'));

    LegalFixtures::accept($participant);
    $this->actingAs($participant)->get('/participant-v2/account-settings')
        ->assertOk()->assertSee('/participant-v2/profile', false)->assertSee('/participant-v2/security', false)
        ->assertDontSee('/settings/profile', false)->assertDontSee('/settings/security', false);

    Filament::setCurrentPanel(Filament::getPanel('participant'));
    $items = Filament::getPanel('participant')->getUserMenuItems();
    expect($items['profile']->getUrl())->toContain('/participant-v2/profile')
        ->and($items['logout']->getUrl())->toContain('/logout');
});

it('uses the Filament account destination in production', function (): void {
    expect(AuthenticatedDestination::participantAccountSettingsPath())->toBe('/participant-v2/account-settings');
    config(['app.env' => 'production']);
    expect(AuthenticatedDestination::participantAccountSettingsPath())->toBe('/participant-v2/account-settings');
});

it('manages participant two-factor enrollment through Fortify from the native page', function (): void {
    $participant = User::factory()->create(['email_verified_at' => now()]);
    LegalFixtures::accept($participant);
    $this->actingAs($participant)->get('/participant-v2/security')
        ->assertOk()->assertSee(route('two-factor.enable'), false)
        ->assertDontSee('Kode pemulihan');

    $this->withSession(['auth.password_confirmed_at' => time()])
        ->post(route('two-factor.enable'))->assertRedirect();
    $this->get('/participant-v2/security')->assertOk()->assertSee(route('two-factor.confirm'), false);

    $secret = $this->get(route('two-factor.secret-key'))->assertOk()->json('secretKey');
    $this->post(route('two-factor.confirm'), ['code' => app(Google2FA::class)->getCurrentOtp($secret)])->assertRedirect();
    expect($participant->fresh()->hasEnabledTwoFactorAuthentication())->toBeTrue();
    $this->get('/participant-v2/security')->assertOk()->assertSee('Lihat kode pemulihan');
});

it('logs out from the shared Fortify endpoint used by the native user menu', function (): void {
    $participant = User::factory()->create(['email_verified_at' => now()]);
    LegalFixtures::accept($participant);
    $this->actingAs($participant)->post(route('logout'))->assertRedirect(route('home'));
    $this->get('/participant-v2/profile')->assertRedirect(route('login'));
});
