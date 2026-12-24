<?php

use App\Models\Competition;
use App\Models\LegalDocumentVersion;
use App\Models\OauthIdentity;
use App\Models\ParticipantConsent;
use App\Models\TermsAcceptance;
use App\Models\User;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Illuminate\Support\Facades\DB;
use Inertia\Testing\AssertableInertia as Assert;
use Laravel\Socialite\Facades\Socialite;
use Laravel\Socialite\Two\User as SocialiteUser;

uses(DatabaseTransactions::class);

beforeEach(function (): void {
    $this->withoutVite();
    $admin = User::factory()->admin()->withTwoFactor()->create();
    foreach (['privacy' => ['synthetic-test-v1', 'synthetic-privacy-policy.txt'], 'terms' => ['synthetic-terms-v1', 'synthetic-terms.txt']] as $type => [$version, $file]) {
        $document = LegalDocumentVersion::query()->where('type', $type)->firstOrFail();
        $document->forceFill(['version' => $version, 'content' => file_get_contents(base_path('tests/Fixtures/'.$file)), 'effective_date' => now('Asia/Jakarta')->toDateString()])->save();
        $document->publish($admin);
    }
});

function legalFields(bool $privacy = true, bool $terms = true): array
{
    return [
        ...($privacy ? [
            'privacy_acknowledged' => '1',
            'privacy_document_id' => LegalDocumentVersion::current('privacy')->id,
        ] : []),
        ...($terms ? [
            'terms_accepted' => '1',
            'terms_document_id' => LegalDocumentVersion::current('terms')->id,
        ] : []),
    ];
}

it('redirects participants with outdated records and protects direct mutations', function (): void {
    $user = User::factory()->create();
    ParticipantConsent::create(['user_id' => $user->id, 'privacy_policy_version' => 'old', 'accepted_at' => now()]);
    TermsAcceptance::create(['user_id' => $user->id, 'terms_version' => 'old', 'accepted_at' => now()]);
    $competition = Competition::factory()->create();

    $this->actingAs($user)->get('/dashboard')->assertRedirect('/legal/acceptance');
    $this->get('/settings/profile')->assertRedirect('/legal/acceptance');
    $this->get('/registrations')->assertRedirect('/legal/acceptance');
    $this->post('/competitions/'.$competition->id.'/registrations', [])->assertRedirect('/legal/acceptance');
    $this->get('/legal/acceptance')->assertOk()->assertInertia(fn (Assert $page) => $page
        ->component('participant/LegalAcceptance')
        ->where('missing.privacy', true)
        ->where('missing.terms', true)
        ->where('versions.privacy', 'synthetic-test-v1')
        ->where('versions.terms', 'synthetic-terms-v1'));
    $this->get('/privacy-policy')->assertOk();
    $this->get('/terms-of-service')->assertOk();
    $this->get('/contact')->assertOk();

    $this->post('/legal/acceptance', legalFields(terms: false))
        ->assertSessionHasErrors('terms_accepted');
    $this->assertDatabaseCount('participant_consents', 1);
    $this->assertDatabaseCount('terms_acceptances', 1);

    $this->post('/legal/acceptance', legalFields())->assertRedirect('/participant-v2');
    $this->get('/dashboard')->assertOk();
    $this->assertDatabaseCount('participant_consents', 2);
    $this->assertDatabaseCount('terms_acceptances', 2);
    $this->assertDatabaseHas('participant_consents', [
        'user_id' => $user->id,
        'privacy_policy_version' => 'synthetic-test-v1',
        'content_sha256' => hash_file('sha256', base_path('tests/Fixtures/synthetic-privacy-policy.txt')),
    ]);
    $this->assertDatabaseHas('terms_acceptances', [
        'user_id' => $user->id,
        'terms_version' => 'synthetic-terms-v1',
        'content_sha256' => hash_file('sha256', base_path('tests/Fixtures/synthetic-terms.txt')),
    ]);
    $this->get('/legal/acceptance')->assertRedirect('/participant-v2');
});

it('requires only a newly applicable document and never overwrites old evidence', function (): void {
    $user = User::factory()->create();
    ParticipantConsent::create(['user_id' => $user->id, 'privacy_policy_version' => 'synthetic-test-v1',
        'content_sha256' => hash_file('sha256', base_path('tests/Fixtures/synthetic-privacy-policy.txt')), 'accepted_at' => now()->subDay()]);

    $response = $this->actingAs($user)->get('/legal/acceptance');
    $response->assertInertia(fn (Assert $page) => $page
        ->where('missing.privacy', false)->where('missing.terms', true));
    $this->post('/legal/acceptance', legalFields())
        ->assertSessionHasErrors('privacy_acknowledged');
    $this->post('/legal/acceptance', legalFields(privacy: false))->assertRedirect('/participant-v2');
    $this->assertDatabaseCount('participant_consents', 1);
    $this->assertDatabaseCount('terms_acceptances', 1);
});

it('preserves old evidence and requires renewed acceptance when approved text changes within a version', function (): void {
    $user = User::factory()->create();
    ParticipantConsent::create(['user_id' => $user->id, 'privacy_policy_version' => 'synthetic-test-v1',
        'content_sha256' => str_repeat('a', 64), 'accepted_at' => now()->subDay()]);
    TermsAcceptance::create(['user_id' => $user->id, 'terms_version' => 'synthetic-terms-v1',
        'content_sha256' => str_repeat('b', 64), 'accepted_at' => now()->subDay()]);

    $this->actingAs($user)->get('/dashboard')->assertRedirect('/legal/acceptance');
    $this->post('/legal/acceptance', legalFields())->assertRedirect('/participant-v2');
    $this->assertDatabaseCount('participant_consents', 2);
    $this->assertDatabaseCount('terms_acceptances', 2);
    $this->assertDatabaseHas('participant_consents', ['user_id' => $user->id, 'content_sha256' => str_repeat('a', 64)]);
    $this->assertDatabaseHas('terms_acceptances', ['user_id' => $user->id, 'content_sha256' => str_repeat('b', 64)]);
});

it('rejects a stale or manipulated document ID before recording acceptance', function (): void {
    $user = User::factory()->create();
    $fields = legalFields();
    $fields['privacy_document_id'] = 999999;

    $this->actingAs($user)->post('/legal/acceptance', $fields)->assertSessionHasErrors('privacy_document_id');
    $this->assertDatabaseCount('participant_consents', 0);
    $this->assertDatabaseCount('terms_acceptances', 0);
});

it('blocks participant data processing and explains unavailable legal documents', function (): void {
    $this->travelTo(now()->subDay());
    $user = User::factory()->create();
    $this->actingAs($user)->get('/dashboard')->assertStatus(423)->assertSee('Dokumen legal belum tersedia');
    $this->get('/legal/acceptance')->assertStatus(423)->assertSee('Dokumen legal belum tersedia');
    $this->post('/legal/acceptance', [])->assertStatus(423);
    $this->get('/privacy-policy')->assertOk();
    $this->get('/terms-of-service')->assertOk();
    $this->get('/')->assertOk();
    $this->get('/settings/security')->assertOk();
    $this->post('/logout')->assertRedirect();
    $this->get('/login')->assertOk();
    $this->get('/forgot-password')->assertOk();
    $this->assertDatabaseCount('participant_consents', 0);
    $this->assertDatabaseCount('terms_acceptances', 0);
});

it('keeps logout available before a participant reaccepts', function (): void {
    $user = User::factory()->create();

    $this->actingAs($user)->post('/logout')->assertRedirect();
    $this->assertGuest();
});

it('prevents modification of published legal content', function (): void {
    $id = LegalDocumentVersion::current('privacy')->id;
    DB::statement('SAVEPOINT legal_immutability_check');
    try {
        DB::table('legal_document_versions')->where('id', $id)->update(['content' => 'changed']);
        $this->fail('Published content must be immutable.');
    } catch (QueryException) {
        DB::statement('ROLLBACK TO SAVEPOINT legal_immutability_check');
    }
    expect(LegalDocumentVersion::current('privacy')->content)->not->toBe('changed');
});

it('requires the same updated acceptance after an existing Google OAuth login', function (): void {
    $user = User::factory()->create();
    OauthIdentity::create(['user_id' => $user->id, 'provider' => 'google', 'provider_user_id' => 'returning-google-user']);
    config(['services.google' => [
        'client_id' => 'synthetic-id',
        'client_secret' => 'synthetic-secret',
        'redirect' => route('oauth.callback', ['provider' => 'google']),
    ]]);
    Socialite::fake('google', SocialiteUser::fake(['id' => 'returning-google-user', 'email_verified' => true]));

    $this->withSession(['oauth_intent' => 'login', 'oauth_provider' => 'google', 'oauth_user_id' => null])
        ->get(route('oauth.callback', ['provider' => 'google']))->assertRedirect(route('filament.participant.pages.participant-dashboard', absolute: false));
    $this->assertAuthenticatedAs($user);
    $this->get('/dashboard')->assertRedirect('/legal/acceptance');
});

it('cannot link a Google identity before updated documents are accepted', function (): void {
    $user = User::factory()->create();
    config(['services.google' => [
        'client_id' => 'synthetic-id',
        'client_secret' => 'synthetic-secret',
        'redirect' => route('oauth.callback', ['provider' => 'google']),
    ]]);
    Socialite::fake('google', SocialiteUser::fake(['id' => 'unlinked-google-user', 'email_verified' => true]));

    $this->actingAs($user)->withSession([
        'oauth_intent' => 'link', 'oauth_provider' => 'google', 'oauth_user_id' => $user->id,
    ])->get(route('oauth.callback', ['provider' => 'google']))->assertRedirect('/legal/acceptance');
    $this->assertDatabaseCount('oauth_identities', 0);
});
