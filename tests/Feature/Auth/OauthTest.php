<?php

use App\Models\AccountRegistrationSetting;
use App\Models\LegalDocumentVersion;
use App\Models\OauthIdentity;
use App\Models\ParticipantConsent;
use App\Models\TermsAcceptance;
use App\Models\User;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Laravel\Socialite\Facades\Socialite;
use Laravel\Socialite\Two\User as SocialiteUser;

uses(DatabaseTransactions::class);

beforeEach(function (): void {
    $this->withoutVite();
    $this->legalAdmin = User::factory()->admin()->withTwoFactor()->create();
    foreach (['privacy' => ['synthetic-test-v1', 'synthetic-privacy-policy.txt'], 'terms' => ['synthetic-terms-v1', 'synthetic-terms.txt']] as $type => [$version, $file]) {
        $document = LegalDocumentVersion::query()->where('type', $type)->firstOrFail();
        $document->forceFill(['version' => $version, 'content' => file_get_contents(base_path('tests/Fixtures/'.$file)), 'effective_date' => now('Asia/Jakarta')->subDay()->toDateString()])->save();
        $document->publish($this->legalAdmin);
    }
    AccountRegistrationSetting::setOpen($this->legalAdmin, true);
    config(['services.google' => [
        'client_id' => 'synthetic-id',
        'client_secret' => 'synthetic-secret',
        'redirect' => route('oauth.callback', ['provider' => 'google']),
    ]]);
});

function oauthSession(string $provider, string $intent = 'register'): array
{
    return [
        'oauth_intent' => $intent,
        'oauth_provider' => $provider,
        'oauth_user_id' => null,
        'oauth_privacy_document_id' => LegalDocumentVersion::current('privacy')->id,
        'oauth_terms_document_id' => LegalDocumentVersion::current('terms')->id,
    ];
}

function oauthConsentFields(): array
{
    return [
        'privacy_consent' => '1',
        'terms_consent' => '1',
        'privacy_document_id' => LegalDocumentVersion::current('privacy')->id,
        'terms_document_id' => LegalDocumentVersion::current('terms')->id,
    ];
}

it('creates only a participant and consent from a verified Google account', function (): void {
    Socialite::fake('google', SocialiteUser::fake([
        'id' => 'google-123', 'email' => 'google@example.invalid', 'email_verified' => true,
    ]));

    $this->withSession(oauthSession('google'))
        ->get(route('oauth.callback', ['provider' => 'google']))
        ->assertRedirect(route('filament.participant.pages.participant-dashboard', absolute: false));

    $this->assertAuthenticated();
    $this->assertDatabaseHas('users', ['email' => 'google@example.invalid', 'role' => 'participant']);
    $this->assertDatabaseHas('users', ['email' => 'google@example.invalid', 'school_prerequisite_confirmed_at' => null, 'school_prerequisite_sop_sha256' => null]);
    $this->assertDatabaseHas('oauth_identities', ['provider' => 'google', 'provider_user_id' => 'google-123']);
    $this->assertDatabaseHas('participant_consents', ['privacy_policy_version' => 'synthetic-test-v1', 'content_sha256' => hash_file('sha256', base_path('tests/Fixtures/synthetic-privacy-policy.txt'))]);
    $this->assertDatabaseHas('terms_acceptances', ['terms_version' => 'synthetic-terms-v1', 'content_sha256' => hash_file('sha256', base_path('tests/Fixtures/synthetic-terms.txt'))]);
});

it('starts Google sign-up with the same two legal consents as email registration', function (): void {
    $this->post(route('oauth.register', ['provider' => 'google']), oauthConsentFields())
        ->assertRedirect();
    $this->assertDatabaseCount('users', 1);
});

it('disables GitHub initiation and callback', function (): void {
    $this->get('/auth/github/redirect')->assertNotFound();
    $this->get('/auth/github/callback')->assertNotFound();
    $this->post('/auth/github/register')->assertNotFound();
});

it('shows review drafts publicly while keeping account creation closed without approval', function (): void {
    AccountRegistrationSetting::setOpen($this->legalAdmin, false);
    $this->get('/privacy-policy')->assertOk();
    $this->get('/terms-of-service')->assertOk();
    $this->get('/register')->assertNotFound();
});

it('requires the current terms acceptance at OAuth registration and callback', function (): void {
    $this->post(route('oauth.register', ['provider' => 'google']), ['privacy_consent' => '1'])
        ->assertSessionHasErrors('terms_consent');
    Socialite::fake('google', SocialiteUser::fake([
        'id' => 'wrong-terms', 'email' => 'wrong-terms@example.invalid', 'email_verified' => true,
    ]));
    $this->withSession([...oauthSession('google'), 'oauth_terms_document_id' => 999999])
        ->get(route('oauth.callback', ['provider' => 'google']))->assertSessionHasErrors('oauth');
    $this->assertDatabaseCount('users', 1);
});

it('rejects missing and unverified provider email', function (): void {
    Socialite::fake('google', SocialiteUser::fake(['id' => 'google-unverified', 'email_verified' => false]));
    $this->withSession(oauthSession('google'))->get(route('oauth.callback', ['provider' => 'google']))->assertSessionHasErrors('oauth');
    $this->assertDatabaseCount('users', 1);

    Socialite::fake('google', SocialiteUser::fake(['id' => 'google-missing', 'email' => null]));
    $this->withSession(oauthSession('google'))->get(route('oauth.callback', ['provider' => 'google']))->assertSessionHasErrors('oauth');
    $this->assertDatabaseCount('users', 1);
});

it('does not link a provider identity to an existing matching email', function (): void {
    User::factory()->create(['email' => 'existing@example.invalid']);
    Socialite::fake('google', SocialiteUser::fake(['id' => 'new-google-id', 'email' => 'existing@example.invalid', 'email_verified' => true]));
    $this->withSession(oauthSession('google'))->get(route('oauth.callback', ['provider' => 'google']))->assertSessionHasErrors('oauth');
    $this->assertDatabaseCount('oauth_identities', 0);
});

it('permits explicit linking only for the signed-in verified participant', function (): void {
    $user = User::factory()->create();
    $privacy = LegalDocumentVersion::current('privacy');
    $terms = LegalDocumentVersion::current('terms');
    ParticipantConsent::create(['user_id' => $user->id, 'privacy_policy_version' => $privacy->version, 'legal_document_version_id' => $privacy->id, 'accepted_at' => now()]);
    TermsAcceptance::create(['user_id' => $user->id, 'terms_version' => $terms->version, 'legal_document_version_id' => $terms->id, 'accepted_at' => now()]);
    Socialite::fake('google', SocialiteUser::fake(['id' => 'linked-id', 'email' => 'other@example.invalid', 'email_verified' => true]));
    $this->actingAs($user)->withSession([
        ...oauthSession('google', 'link'), 'oauth_user_id' => $user->id,
    ])->get(route('oauth.callback', ['provider' => 'google']))->assertRedirect(route('filament.participant.pages.account-settings'));
    $this->assertDatabaseHas('oauth_identities', ['user_id' => $user->id, 'provider_user_id' => 'linked-id']);
});

it('requires a verified participant and password confirmation to begin linking', function (): void {
    $this->get(route('oauth.link', ['provider' => 'google']))->assertRedirect(route('login'));
    $admin = User::factory()->admin()->create();
    $this->actingAs($admin)->get(route('oauth.link', ['provider' => 'google']))->assertForbidden();
    $participant = User::factory()->create();
    $privacy = LegalDocumentVersion::current('privacy');
    $terms = LegalDocumentVersion::current('terms');
    ParticipantConsent::create(['user_id' => $participant->id, 'privacy_policy_version' => $privacy->version, 'legal_document_version_id' => $privacy->id, 'accepted_at' => now()]);
    TermsAcceptance::create(['user_id' => $participant->id, 'terms_version' => $terms->version, 'legal_document_version_id' => $terms->id, 'accepted_at' => now()]);
    $this->actingAs($participant)->get(route('oauth.link', ['provider' => 'google']))
        ->assertRedirect(route('password.confirm'));
});

it('denies new OAuth accounts when registration or policy approval is disabled', function (): void {
    AccountRegistrationSetting::setOpen($this->legalAdmin, false);
    Socialite::fake('google', SocialiteUser::fake(['id' => 'blocked-id', 'email_verified' => true]));
    $this->withSession(oauthSession('google'))->get(route('oauth.callback', ['provider' => 'google']))->assertSessionHasErrors('oauth');
    $this->assertDatabaseCount('users', 1);
});

it('rejects a mismatched state before calling the real Google provider', function (): void {
    $this->withSession([...oauthSession('google', 'login'), 'state' => 'expected-state'])
        ->get(route('oauth.callback', ['provider' => 'google', 'state' => 'wrong-state', 'code' => 'synthetic']))
        ->assertSessionHasErrors('oauth');
});

it('logs in an already linked participant while registration is disabled', function (): void {
    $user = User::factory()->create();
    OauthIdentity::create(['user_id' => $user->id, 'provider' => 'google', 'provider_user_id' => 'existing-id']);
    AccountRegistrationSetting::setOpen($this->legalAdmin, false);
    Socialite::fake('google', SocialiteUser::fake(['id' => 'existing-id', 'email_verified' => true]));
    $this->withSession(oauthSession('google', 'login'))->get(route('oauth.callback', ['provider' => 'google']))
        ->assertRedirect(route('filament.participant.pages.participant-dashboard', absolute: false));
    $this->assertAuthenticatedAs($user);
});

it('requires explicit consent before starting OAuth account creation', function (): void {
    $this->post(route('oauth.register', ['provider' => 'google']), [])
        ->assertSessionHasErrors('privacy_consent');
    $response = $this->post(route('oauth.register', ['provider' => 'google']), oauthConsentFields());
    $response->assertRedirect();
    expect(session('oauth_intent'))->toBe('register');
    expect(session('oauth_privacy_document_id'))->toBe(oauthConsentFields()['privacy_document_id']);
    expect(session('oauth_terms_document_id'))->toBe(oauthConsentFields()['terms_document_id']);
});

it('rejects stale legal text at OAuth initiation and callback', function (): void {
    $fields = oauthConsentFields();
    $fields['privacy_document_id'] = 999999;
    $this->post(route('oauth.register', ['provider' => 'google']), $fields)
        ->assertSessionHasErrors('privacy_document_id');

    Socialite::fake('google', SocialiteUser::fake([
        'id' => 'stale-legal', 'email' => 'stale-legal@example.invalid', 'email_verified' => true,
    ]));
    $this->withSession([...oauthSession('google'), 'oauth_terms_document_id' => 999999])
        ->get(route('oauth.callback', ['provider' => 'google']))->assertSessionHasErrors('oauth');
    $this->assertDatabaseCount('users', 1);
});

it('keeps account creation closed when organizer policy approval is absent', function (): void {
    AccountRegistrationSetting::setOpen($this->legalAdmin, false);
    $this->get('/register')->assertNotFound();
    $this->post('/register', ['privacy_consent' => '1'])->assertNotFound();
    $this->post(route('oauth.register', ['provider' => 'google']), ['privacy_consent' => '1', 'terms_consent' => '1'])->assertNotFound();
});

it('rate limits OAuth initiation and account registration', function (): void {
    Socialite::fake('google', SocialiteUser::fake());
    for ($attempt = 0; $attempt < 10; $attempt++) {
        $this->get(route('oauth.redirect', ['provider' => 'google']))->assertRedirect();
    }
    $this->get(route('oauth.redirect', ['provider' => 'google']))->assertTooManyRequests();

    for ($attempt = 0; $attempt < 5; $attempt++) {
        $this->post('/register', [])->assertSessionHasErrors();
    }
    $this->post('/register', [])->assertTooManyRequests()->assertHeader('Retry-After');
});
