<?php

namespace App\Providers;

use App\Http\Responses\RoleAwareEmailVerificationNotificationSentResponse;
use App\Http\Responses\RoleAwareLoginResponse;
use App\Http\Responses\RoleAwarePasswordConfirmedResponse;
use App\Http\Responses\RoleAwareRedirectAsIntended;
use App\Http\Responses\RoleAwareRegisterResponse;
use App\Http\Responses\RoleAwareTwoFactorLoginResponse;
use App\Http\Responses\RoleAwareVerifyEmailResponse;
use App\Http\Responses\SafePasswordResetLinkRequestResponse;
use App\Services\Documents\ClamAvDocumentScanner;
use App\Services\Documents\DocumentScanner;
use App\Services\Documents\UnavailableDocumentScanner;
use App\Support\ProductionVite;
use Carbon\CarbonImmutable;
use Illuminate\Console\Events\CommandFinished;
use Illuminate\Console\Events\CommandStarting;
use Illuminate\Foundation\DevCommands;
use Illuminate\Foundation\Vite;
use Illuminate\Http\Middleware\TrustProxies;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Date;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\URL;
use Illuminate\Support\ServiceProvider;
use Illuminate\Validation\Rules\Password;
use Laravel\Fortify\Contracts\EmailVerificationNotificationSentResponse;
use Laravel\Fortify\Contracts\FailedPasswordResetLinkRequestResponse;
use Laravel\Fortify\Contracts\LoginResponse;
use Laravel\Fortify\Contracts\PasswordConfirmedResponse;
use Laravel\Fortify\Contracts\RegisterResponse;
use Laravel\Fortify\Contracts\SuccessfulPasswordResetLinkRequestResponse;
use Laravel\Fortify\Contracts\TwoFactorLoginResponse;
use Laravel\Fortify\Contracts\VerifyEmailResponse;
use Laravel\Fortify\Http\Responses\RedirectAsIntended;

class AppServiceProvider extends ServiceProvider
{
    /**
     * Register any application services.
     */
    public function register(): void
    {
        if ($this->app->isProduction()) {
            $this->app->singleton(Vite::class, ProductionVite::class);
        }
        $this->app->singleton(LoginResponse::class, RoleAwareLoginResponse::class);
        $this->app->singleton(RegisterResponse::class, RoleAwareRegisterResponse::class);
        $this->app->singleton(PasswordConfirmedResponse::class, RoleAwarePasswordConfirmedResponse::class);
        $this->app->singleton(EmailVerificationNotificationSentResponse::class, RoleAwareEmailVerificationNotificationSentResponse::class);
        $this->app->singleton(TwoFactorLoginResponse::class, RoleAwareTwoFactorLoginResponse::class);
        $this->app->singleton(VerifyEmailResponse::class, RoleAwareVerifyEmailResponse::class);
        $this->app->bind(RedirectAsIntended::class, RoleAwareRedirectAsIntended::class);
        $this->app->bind(FailedPasswordResetLinkRequestResponse::class, SafePasswordResetLinkRequestResponse::class);
        $this->app->bind(SuccessfulPasswordResetLinkRequestResponse::class, SafePasswordResetLinkRequestResponse::class);
        $this->app->singleton(DocumentScanner::class, function (): DocumentScanner {
            if (config('document_uploads.scanner') !== 'clamd') {
                return new UnavailableDocumentScanner;
            }

            return new ClamAvDocumentScanner(
                (string) config('document_uploads.clamav_host'),
                (int) config('document_uploads.clamav_port'),
                (float) config('document_uploads.clamav_connect_timeout_seconds'),
                (int) config('document_uploads.clamav_timeout_seconds'),
                (int) config('document_uploads.clamav_maximum_stream_bytes'),
                (int) config('document_uploads.clamav_signature_max_age_seconds'),
                (string) config('document_uploads.clamav_signature_timezone'),
            );
        });
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        if ($this->app->isLocal() && $this->app->runningInConsole()
            && (! extension_loaded('intl') || (config('database.redis.client') === 'phpredis' && ! extension_loaded('redis')))) {
            $localPhp = 'PHP_INI_SCAN_DIR='.escapeshellarg(':'.base_path('infra/dev/php')).' php artisan ';
            DevCommands::register($localPhp.'serve', 'server');
            DevCommands::register($localPhp.'queue:listen --tries=1 --timeout=0', 'queue');
        }

        if ($this->app->isProduction()) {
            URL::forceRootUrl(config('app.url'));
            URL::forceScheme('https');

            // Wayfinder otherwise embeds the build environment's forced root in every route.
            Event::listen(CommandStarting::class, function (CommandStarting $event): void {
                if ($event->command === 'wayfinder:generate') {
                    URL::forceRootUrl(null);
                }
            });
            Event::listen(CommandFinished::class, function (CommandFinished $event): void {
                if ($event->command === 'wayfinder:generate') {
                    URL::forceRootUrl(config('app.url'));
                }
            });
        }

        $trustedProxies = config('app.trusted_proxies', []);

        if (is_array($trustedProxies) && $trustedProxies !== []) {
            TrustProxies::at($trustedProxies);
            TrustProxies::withHeaders(
                Request::HEADER_X_FORWARDED_FOR
                    | Request::HEADER_X_FORWARDED_PROTO
                    | Request::HEADER_X_FORWARDED_PORT,
            );
        }

        $this->configureDefaults();
    }

    /**
     * Configure default behaviors for production-ready applications.
     */
    protected function configureDefaults(): void
    {
        Date::use(CarbonImmutable::class);

        DB::prohibitDestructiveCommands(
            app()->isProduction(),
        );

        Password::defaults(fn (): ?Password => app()->isProduction()
            ? Password::min(12)
                ->mixedCase()
                ->letters()
                ->numbers()
                ->symbols()
                ->uncompromised()
            : null,
        );
    }
}
