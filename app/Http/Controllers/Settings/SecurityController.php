<?php

namespace App\Http\Controllers\Settings;

use App\Actions\Account\UpdatePassword;
use App\Enums\UserRole;
use App\Http\Controllers\Controller;
use App\Http\Requests\Settings\PasswordUpdateRequest;
use App\Http\Requests\Settings\TwoFactorAuthenticationRequest;
use App\Models\OauthIdentity;
use Illuminate\Http\RedirectResponse;
use Illuminate\Validation\Rules\Password;
use Inertia\Inertia;
use Inertia\Response;
use Laravel\Fortify\Features;

class SecurityController extends Controller
{
    /**
     * Show the user's security settings page.
     */
    public function edit(TwoFactorAuthenticationRequest $request): Response
    {
        $props = [
            'canManageTwoFactor' => Features::canManageTwoFactorAuthentication(),
            'passwordRules' => Password::defaults()->toPasswordRulesString(),
            'isAdministrator' => $request->user()->hasRole(UserRole::Admin),
            'twoFactorMandatory' => $request->user()->hasRole(UserRole::Admin),
            'oauthProviders' => $request->user()->hasRole(UserRole::Participant)
                ? array_filter(['google'], static fn (string $provider): bool => filled(config('services.'.$provider.'.client_id'))
                    && filled(config('services.'.$provider.'.client_secret'))
                    && config('services.'.$provider.'.redirect') === route('oauth.callback', ['provider' => $provider]))
                : [],
            'linkedOauthProviders' => OauthIdentity::query()->where('user_id', $request->user()->id)->pluck('provider')->all(),
        ];

        if (Features::canManageTwoFactorAuthentication()) {
            $request->ensureStateIsValid();

            $props['twoFactorEnabled'] = $request->user()->hasEnabledTwoFactorAuthentication();
            $props['requiresConfirmation'] = Features::optionEnabled(Features::twoFactorAuthentication(), 'confirm');
        }

        return Inertia::render('settings/Security', $props);
    }

    /**
     * Update the user's password.
     */
    public function update(PasswordUpdateRequest $request, UpdatePassword $updatePassword): RedirectResponse
    {
        $updatePassword->handle($request->user(), $request->only(['current_password', 'password', 'password_confirmation']));

        Inertia::flash('toast', ['type' => 'success', 'message' => __('Password updated.')]);

        return back();
    }
}
