<?php

namespace App\Http\Controllers\Auth;

use App\Enums\UserRole;
use App\Http\Requests\Auth\StartOauthRegistrationRequest;
use App\Models\AccountRegistrationSetting;
use App\Models\OauthIdentity;
use App\Models\ParticipantConsent;
use App\Models\TermsAcceptance;
use App\Models\User;
use App\Support\ApplicableLegalDocuments;
use App\Support\AuthenticatedDestination;
use Illuminate\Database\QueryException;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Inertia\Inertia;
use Laravel\Socialite\AbstractUser;
use Laravel\Socialite\Contracts\Provider;
use Laravel\Socialite\Facades\Socialite;
use Laravel\Socialite\Testing\FakeProvider;
use Laravel\Socialite\Two\AbstractProvider;
use Laravel\Socialite\Two\InvalidStateException;
use Symfony\Component\HttpFoundation\Response;
use Throwable;

class OauthController
{
    private const array PROVIDERS = ['google'];

    public function redirect(Request $request, string $provider): Response
    {
        abort_unless(in_array($provider, self::PROVIDERS, true), 404);
        $this->assertConfigured($request, $provider);
        abort_if($request->user() !== null, 403);
        $request->session()->put('oauth_intent', 'login');
        $request->session()->put('oauth_provider', $provider);
        $request->session()->put('oauth_user_id', null);

        return Inertia::location($this->driver($provider)->redirect()->getTargetUrl());
    }

    public function linkRedirect(Request $request, string $provider): Response
    {
        abort_unless(in_array($provider, self::PROVIDERS, true), 404);
        $this->assertConfigured($request, $provider);
        $request->session()->put('oauth_intent', 'link');
        $request->session()->put('oauth_provider', $provider);
        $request->session()->put('oauth_user_id', $request->user()->id);

        return Inertia::location($this->driver($provider)->redirect()->getTargetUrl());
    }

    public function registerRedirect(StartOauthRegistrationRequest $request, string $provider): Response
    {
        abort_unless(in_array($provider, self::PROVIDERS, true), 404);
        abort_unless($request->user() === null && AccountRegistrationSetting::isOpen(), 404);
        $this->assertConfigured($request, $provider);
        $request->session()->put('oauth_intent', 'register');
        $request->session()->put('oauth_provider', $provider);
        $request->session()->put('oauth_user_id', null);
        $request->session()->put('oauth_privacy_document_id', (int) $request->validated('privacy_document_id'));
        $request->session()->put('oauth_terms_document_id', (int) $request->validated('terms_document_id'));

        return Inertia::location($this->driver($provider)->redirect()->getTargetUrl());
    }

    public function callback(Request $request, string $provider): Response
    {
        abort_unless(in_array($provider, self::PROVIDERS, true), 404);
        $this->assertConfigured($request, $provider);
        $intent = $request->session()->pull('oauth_intent');
        $startedProvider = $request->session()->pull('oauth_provider');
        $startedUserId = $request->session()->pull('oauth_user_id');
        $privacyId = $request->session()->pull('oauth_privacy_document_id');
        $termsId = $request->session()->pull('oauth_terms_document_id');
        if ($startedProvider !== $provider || ! in_array($intent, ['login', 'link', 'register'], true)
            || (in_array($intent, ['login', 'register'], true) && $request->user() !== null)
            || ($intent === 'link' && ($request->user() === null || $request->user()->id !== $startedUserId))) {
            return to_route('login')->withErrors(['oauth' => 'Sesi autentikasi tidak cocok. Silakan mulai lagi.']);
        }
        if ($request->has('error')) {
            $state = $request->session()->pull('state');
            if (! is_string($state) || ! hash_equals($state, (string) $request->input('state'))) {
                return to_route('login')->withErrors(['oauth' => 'Sesi autentikasi tidak cocok. Silakan mulai lagi.']);
            }

            return to_route('login')->withErrors(['oauth' => 'Autentikasi dibatalkan atau ditolak oleh penyedia.']);
        }

        try {
            // Socialite validates and consumes session state and the PKCE verifier.
            $profile = $this->driver($provider)->user();
        } catch (InvalidStateException) {
            return to_route('login')->withErrors(['oauth' => 'Sesi autentikasi kedaluwarsa. Silakan mulai lagi.']);
        } catch (Throwable) {
            return to_route('login')->withErrors(['oauth' => 'Autentikasi penyedia sedang gagal. Coba lagi nanti.']);
        }
        if (! $profile instanceof AbstractUser) {
            return to_route('login')->withErrors(['oauth' => 'Profil penyedia tidak valid.']);
        }

        $providerId = (string) $profile->getId();
        if ($providerId === '' || strlen($providerId) > 191) {
            return to_route('login')->withErrors(['oauth' => 'Identitas penyedia tidak valid.']);
        }
        $email = $profile->getEmail();
        $email = is_string($email) ? Str::lower(trim($email)) : null;
        $verifiedEmail = $email !== null && $profile->getRaw()['email_verified'] === true;
        try {
            if ($intent === 'link') {
                $user = $request->user();
                abort_unless($user?->hasRole(UserRole::Participant) && $user->hasVerifiedEmail(), 403);
                $missing = app(ApplicableLegalDocuments::class)->missing($user);
                if ($missing['privacy'] || $missing['terms']) {
                    return to_route('legal.acceptance.show');
                }
                DB::transaction(function () use ($provider, $providerId, $user): void {
                    if (OauthIdentity::query()->where('provider', $provider)->where('provider_user_id', $providerId)->exists()
                        || OauthIdentity::query()->where('provider', $provider)->where('user_id', $user->id)->exists()) {
                        abort(409);
                    }
                    OauthIdentity::create(['user_id' => $user->id, 'provider' => $provider, 'provider_user_id' => $providerId]);
                });

                $request->session()->flash('status', 'Akun penyedia berhasil dihubungkan.');

                return AuthenticatedDestination::navigate($request, AuthenticatedDestination::participantAccountSettingsPath());
            }

            $identity = OauthIdentity::query()->with('user')->where('provider', $provider)->where('provider_user_id', $providerId)->first();
            if ($identity !== null) {
                $user = $identity->user;
                abort_unless($user->hasRole(UserRole::Participant), 403);
            } else {
                if ($email === null || ! filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($email) > 255 || ! $verifiedEmail) {
                    return to_route('login')->withErrors(['oauth' => 'Penyedia tidak memberikan alamat email terverifikasi. Gunakan email biasa atau perbarui pengaturan penyedia.']);
                }
                $documents = app(ApplicableLegalDocuments::class)->current();
                if ($intent !== 'register' || ! AccountRegistrationSetting::isOpen()
                    || $documents['privacy'] === null || $documents['terms'] === null
                    || $privacyId !== $documents['privacy']->id || $termsId !== $documents['terms']->id) {
                    return to_route('login')->withErrors(['oauth' => 'Pembuatan akun belum dibuka atau dokumen telah berubah.']);
                }
                if (User::query()->where('email', $email)->exists()) {
                    return to_route('login')->withErrors(['oauth' => 'Alamat email sudah digunakan. Masuk ke akun tersebut, lalu hubungkan penyedia dari pengaturan akun.']);
                }
                $user = DB::transaction(function () use ($provider, $providerId, $profile, $email, $documents): User {
                    $created = User::create([
                        'name' => Str::limit(trim((string) ($profile->getName() ?: $profile->getNickname() ?: 'Peserta')), 255, ''),
                        'email' => $email,
                        'password' => Str::random(64),
                    ]);
                    $created->role = UserRole::Participant;
                    $created->email_verified_at = Carbon::now();
                    $created->save();
                    OauthIdentity::create(['user_id' => $created->id, 'provider' => $provider, 'provider_user_id' => $providerId]);
                    ParticipantConsent::create(['user_id' => $created->id, 'privacy_policy_version' => $documents['privacy']->version, 'legal_document_version_id' => $documents['privacy']->id, 'content_sha256' => hash('sha256', $documents['privacy']->content), 'accepted_at' => Carbon::now()]);
                    TermsAcceptance::create(['user_id' => $created->id, 'terms_version' => $documents['terms']->version, 'legal_document_version_id' => $documents['terms']->id, 'content_sha256' => hash('sha256', $documents['terms']->content), 'accepted_at' => Carbon::now()]);

                    return $created;
                });
            }
        } catch (QueryException) {
            return to_route('login')->withErrors(['oauth' => 'Akun berubah saat diproses. Silakan masuk kembali.']);
        }

        Auth::login($user);
        $request->session()->regenerate();

        return AuthenticatedDestination::redirect($request);
    }

    private function assertConfigured(Request $request, string $provider): void
    {
        $settings = config('services.'.$provider);
        abort_unless(is_array($settings) && filled($settings['client_id'] ?? null)
            && filled($settings['client_secret'] ?? null) && filled($settings['redirect'] ?? null), 503);
        $redirect = (string) $settings['redirect'];
        abort_unless($redirect === route('oauth.callback', ['provider' => $provider])
            && (! app()->environment('production') || str_starts_with($redirect, 'https://')), 503);
        if ($request->routeIs('oauth.callback')) {
            abort_unless($request->url() === $redirect, 503);
        }
    }

    private function driver(string $provider): Provider
    {
        $driver = Socialite::driver($provider);
        if ($driver instanceof FakeProvider) {
            $original = $driver->provider();
            abort_unless($original instanceof AbstractProvider, 503);
            $original->enablePKCE();

            return $driver;
        }
        abort_unless($driver instanceof AbstractProvider, 503);

        return $driver->enablePKCE();
    }
}
