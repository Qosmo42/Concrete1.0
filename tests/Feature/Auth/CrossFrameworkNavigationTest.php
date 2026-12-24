<?php

use App\Models\AccountRegistrationSetting;
use App\Models\LegalDocumentVersion;
use App\Models\User;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Illuminate\Support\Facades\URL;
use Inertia\Inertia;
use PragmaRX\Google2FA\Google2FA;

uses(DatabaseTransactions::class);

function navigationLegalDocuments(): void
{
    $admin = User::factory()->admin()->withTwoFactor()->create();
    foreach (['privacy', 'terms'] as $type) {
        $document = LegalDocumentVersion::query()->where('type', $type)->firstOrFail();
        $document->effective_date = now('Asia/Jakarta')->subDay()->toDateString();
        $document->save();
        $document->publish($admin);
    }
    AccountRegistrationSetting::setOpen($admin, true);
}

function inertiaHeaders(): array
{
    return [
        'X-Inertia' => 'true',
        'X-Requested-With' => 'XMLHttpRequest',
        'X-Inertia-Version' => Inertia::getVersion(),
        'Accept' => 'text/html, application/xhtml+xml',
    ];
}

it('returns a full-page Inertia location after participant login', function (): void {
    $participant = User::factory()->create();

    $this->withHeaders(inertiaHeaders())->post(route('login.store'), [
        'email' => $participant->email,
        'password' => 'password',
    ])->assertStatus(409)->assertHeader('X-Inertia-Location', '/participant-v2');

    $this->assertAuthenticatedAs($participant);
});

it('returns a full-page Inertia location after admin two-factor completion', function (): void {
    $secret = 'JBSWY3DPEHPK3PXP';
    $admin = User::factory()->admin()->withTwoFactor()->create(['two_factor_secret' => encrypt($secret)]);

    $this->withHeaders(inertiaHeaders())->post(route('login.store'), [
        'email' => $admin->email,
        'password' => 'password',
    ])->assertRedirect(route('two-factor.login'));

    $this->withHeaders(inertiaHeaders())->post(route('two-factor.login.store'), [
        'code' => app(Google2FA::class)->getCurrentOtp($secret),
    ])->assertStatus(409)->assertHeader('X-Inertia-Location', '/admin-v2');

    $this->assertAuthenticatedAs($admin);
});

it('keeps normal browser authentication on standard redirects', function (): void {
    $participant = User::factory()->create();

    $response = $this->post(route('login.store'), [
        'email' => $participant->email,
        'password' => 'password',
    ])->assertRedirect('/participant-v2');

    expect($response->headers->has('X-Inertia-Location'))->toBeFalse();
});

it('keeps a safe intended Filament URL and rejects cross-panel or external intent', function (): void {
    $participant = User::factory()->create();
    $credentials = ['email' => $participant->email, 'password' => 'password'];

    $this->withSession(['url.intended' => '/participant-v2/choose-competition?competition=7'])
        ->withHeaders(inertiaHeaders())->post(route('login.store'), $credentials)
        ->assertStatus(409)
        ->assertHeader('X-Inertia-Location', '/participant-v2/choose-competition?competition=7');

    auth()->logout();
    $this->withSession(['url.intended' => '/admin-v2'])
        ->withHeaders(inertiaHeaders())->post(route('login.store'), $credentials)
        ->assertStatus(409)->assertHeader('X-Inertia-Location', '/participant-v2');

    auth()->logout();
    $this->withSession(['url.intended' => 'https://attacker.example.invalid/admin-v2'])
        ->withHeaders(inertiaHeaders())->post(route('login.store'), $credentials)
        ->assertStatus(409)->assertHeader('X-Inertia-Location', '/participant-v2');
});

it('converts legacy intended dashboard URLs to full-page Filament navigation', function (): void {
    $participant = User::factory()->create();

    $this->withSession(['url.intended' => '/dashboard'])
        ->withHeaders(inertiaHeaders())->post(route('login.store'), [
            'email' => $participant->email,
            'password' => 'password',
        ])->assertStatus(409)->assertHeader('X-Inertia-Location', '/participant-v2');
});

it('uses Filament full-page navigation in production', function (): void {
    config(['app.env' => 'production']);
    $participant = User::factory()->create();

    $response = $this->withHeaders(inertiaHeaders())->post(route('login.store'), [
        'email' => $participant->email,
        'password' => 'password',
    ])->assertStatus(409);

    expect($response->headers->get('X-Inertia-Location'))->toBe('/participant-v2');
});

it('returns a full-page location for an authenticated Inertia guest-page request', function (): void {
    $admin = User::factory()->admin()->withTwoFactor()->create();

    $this->actingAs($admin)->get(route('home'))->assertOk();
    $this->actingAs($admin)->withHeaders(inertiaHeaders())->get(route('login'))
        ->assertStatus(409)->assertHeader('X-Inertia-Location', '/admin-v2');
});

it('returns a full-page location after Inertia account registration', function (): void {
    navigationLegalDocuments();
    $this->withHeaders(inertiaHeaders())->post(route('register.store'), [
        'name' => 'Synthetic Participant',
        'email' => 'synthetic-nav@example.invalid',
        'password' => 'password',
        'password_confirmation' => 'password',
        'privacy_consent' => '1',
        'terms_consent' => '1',
        'privacy_document_id' => LegalDocumentVersion::current('privacy')->id,
        'terms_document_id' => LegalDocumentVersion::current('terms')->id,
    ])->assertStatus(409)->assertHeader('X-Inertia-Location', '/participant-v2');

    $this->assertAuthenticated();
});

it('returns a full-page location after Inertia legal acceptance', function (): void {
    navigationLegalDocuments();
    $participant = User::factory()->create();

    $this->actingAs($participant)->withHeaders(inertiaHeaders())->post(route('legal.acceptance.store'), [
        'privacy_acknowledged' => '1',
        'privacy_document_id' => LegalDocumentVersion::current('privacy')->id,
        'terms_accepted' => '1',
        'terms_document_id' => LegalDocumentVersion::current('terms')->id,
    ])->assertStatus(409)->assertHeader('X-Inertia-Location', '/participant-v2');
});

it('returns a full-page location after Inertia email verification', function (): void {
    $participant = User::factory()->unverified()->create();
    $url = URL::temporarySignedRoute('verification.verify', now()->addHour(), [
        'id' => $participant->id,
        'hash' => sha1($participant->email),
    ]);

    $this->actingAs($participant)->get(route('verification.notice'))->assertOk();
    $this->actingAs($participant)->withHeaders(inertiaHeaders())->get($url)
        ->assertStatus(409)->assertHeader('X-Inertia-Location', '/participant-v2?verified=1');
});

it('keeps logout directed to the Inertia homepage and invalidates the session', function (): void {
    $participant = User::factory()->create();

    $response = $this->actingAs($participant)->withHeaders(inertiaHeaders())->post(route('logout'))
        ->assertRedirect(route('home'));

    expect($response->headers->has('X-Inertia-Location'))->toBeFalse();
    $this->assertGuest();
});
