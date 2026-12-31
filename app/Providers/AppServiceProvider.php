<?php

namespace App\Providers;

use App\Http\Responses\FilamentLogoutResponse;
use App\Support\CloudinaryFilesystemAdapter;
use Filament\Auth\Http\Responses\Contracts\LogoutResponse as LogoutResponseContract;
use Illuminate\Filesystem\FilesystemAdapter as LaravelFilesystemAdapter;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\URL;
use Illuminate\Support\ServiceProvider;
use League\Flysystem\Filesystem;

class AppServiceProvider extends ServiceProvider
{
    /**
     * Register any application services.
     */
    public function register(): void
    {
        $this->app->bind(LogoutResponseContract::class, FilamentLogoutResponse::class);
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        if ($this->app->environment('production')) {
            URL::forceScheme('https');
        }

        Storage::extend('cloudinary', function ($app, array $config): LaravelFilesystemAdapter {
            $adapter = new CloudinaryFilesystemAdapter(
                cloudName: trim((string) ($config['cloud_name'] ?? '')),
                apiKey: trim((string) ($config['api_key'] ?? '')),
                apiSecret: trim((string) ($config['api_secret'] ?? '')),
                folder: trim((string) ($config['folder'] ?? 'bee2bix')),
            );

            return new LaravelFilesystemAdapter(
                new Filesystem($adapter, $config),
                $adapter,
                $config,
            );
        });
    }
}
