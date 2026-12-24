<?php

use App\Enums\UserRole;
use App\Http\Middleware\AddSecurityHeaders;
use App\Http\Middleware\EnsureAdminHasConfirmedTwoFactor;
use App\Http\Middleware\EnsureCurrentLegalAcceptance;
use App\Http\Middleware\EnsureUserHasRole;
use App\Http\Middleware\HandleAppearance;
use App\Http\Middleware\HandleInertiaRequests;
use App\Http\Middleware\ProtectAdminTwoFactorDisable;
use App\Http\Middleware\RedirectAuthenticatedGuests;
use App\Http\Middleware\RequireFreshSessionLogin;
use App\Http\Middleware\ThrottlePasswordResetRequests;
use App\Http\Middleware\ThrottleSensitiveForms;
use App\Support\AuthenticatedDestination;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\Middleware\AddLinkHeadersForPreloadedAssets;
use Illuminate\Http\Request;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
    )
    ->withMiddleware(function (Middleware $middleware): void {
        $middleware->encryptCookies(except: ['appearance', 'sidebar_state']);
        $middleware->redirectUsersTo(function (Request $request): string {
            $user = $request->user();

            abort_unless($user?->hasRole(UserRole::Admin) || $user?->hasRole(UserRole::Participant), 403);

            return AuthenticatedDestination::pathFor($user);
        });

        $middleware->alias([
            'guest' => RedirectAuthenticatedGuests::class,
            'role' => EnsureUserHasRole::class,
            'admin.2fa' => EnsureAdminHasConfirmedTwoFactor::class,
            'legal.current' => EnsureCurrentLegalAcceptance::class,
        ]);

        $middleware->web(append: [
            RequireFreshSessionLogin::class,
            AddSecurityHeaders::class,
            ProtectAdminTwoFactorDisable::class,
            ThrottlePasswordResetRequests::class,
            ThrottleSensitiveForms::class,
            HandleAppearance::class,
            HandleInertiaRequests::class,
            AddLinkHeadersForPreloadedAssets::class,
        ]);
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        $exceptions->shouldRenderJsonWhen(
            fn (Request $request) => $request->is('api/*') || $request->expectsJson(),
        );
    })->create();
