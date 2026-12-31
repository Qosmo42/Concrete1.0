<?php

namespace App\Providers\Filament;

use App\Filament\Pages\AdminProfile;
use App\Filament\Widgets\LatestOnboardingSubmissions;
use App\Filament\Widgets\SuperAdminPlatformOverview;
use App\Filament\Widgets\SuperAdminStatsOverview;
use App\Http\Middleware\FilamentAuthenticate;
use Filament\Enums\ThemeMode;
use Filament\Http\Middleware\AuthenticateSession;
use Filament\Http\Middleware\DisableBladeIconComponents;
use Filament\Http\Middleware\DispatchServingFilamentEvent;
use Filament\Navigation\NavigationGroup;
use Filament\Navigation\NavigationItem;
use Filament\Pages\Dashboard;
use Filament\Panel;
use Filament\PanelProvider;
use Filament\Support\Colors\Color;
use Filament\Support\Enums\Width;
use Filament\View\PanelsRenderHook;
use Illuminate\Cookie\Middleware\AddQueuedCookiesToResponse;
use Illuminate\Cookie\Middleware\EncryptCookies;
use Illuminate\Foundation\Http\Middleware\VerifyCsrfToken;
use Illuminate\Routing\Middleware\SubstituteBindings;
use Illuminate\Session\Middleware\StartSession;
use Illuminate\View\Middleware\ShareErrorsFromSession;

class AdminPanelProvider extends PanelProvider
{
    public function panel(Panel $panel): Panel
    {
        return $panel
            ->default()
            ->id('admin')
            ->path('admin')
            ->profile(AdminProfile::class, isSimple: false)
            ->brandName('Bee2Bix')
            ->brandLogo(asset('images/bee2bix-logo.png'))
            ->brandLogoHeight('2.5rem')
            ->favicon(asset('favicon.ico'))
            ->font('Lexend')
            ->defaultThemeMode(ThemeMode::Light)
            ->sidebarCollapsibleOnDesktop()
            ->sidebarWidth('15.5rem')
            ->maxContentWidth(Width::Full)
            ->colors([
                'primary' => Color::hex('#142B3B'),
                'warning' => Color::hex('#F5B942'),
                'gray' => Color::Slate,
                'info' => Color::hex('#1E3F56'),
                'success' => Color::Emerald,
                'danger' => Color::Rose,
            ])
            ->navigationGroups([
                NavigationGroup::make()
                    ->label('Onboarding')
                    ->collapsible(true),
                NavigationGroup::make()
                    ->label('Distributor Management')
                    ->collapsible(true),
                NavigationGroup::make()
                    ->label('Shop Management')
                    ->collapsible(true),
                NavigationGroup::make()
                    ->label('Inventory & Supply')
                    ->collapsible(true),
                NavigationGroup::make()
                    ->label('Orders & Payments')
                    ->collapsible(true),
                NavigationGroup::make()
                    ->label('Analytics')
                    ->collapsible(true),
                NavigationGroup::make()
                    ->label('Developer')
                    ->collapsible(true),
            ])
            ->navigationItems([
                NavigationItem::make('API Documentation')
                    ->group('Developer')
                    ->icon('heroicon-o-code-bracket-square')
                    ->url(fn (): string => route('admin.developer.api-docs'))
                    ->sort(1),
            ])
            ->renderHook(
                PanelsRenderHook::HEAD_END,
                fn () => view('filament.bee2bix-styles'),
            )
            ->discoverResources(in: app_path('Filament/Resources'), for: 'App\\Filament\\Resources')
            ->discoverPages(in: app_path('Filament/Pages'), for: 'App\\Filament\\Pages')
            ->pages([
                Dashboard::class,
            ])
            ->discoverWidgets(in: app_path('Filament/Widgets'), for: 'App\\Filament\\Widgets')
            ->widgets([
                SuperAdminStatsOverview::class,
                SuperAdminPlatformOverview::class,
                LatestOnboardingSubmissions::class,
            ])
            ->middleware([
                DisableBladeIconComponents::class,
                EncryptCookies::class,
                AddQueuedCookiesToResponse::class,
                StartSession::class,
                ShareErrorsFromSession::class,
                VerifyCsrfToken::class,
                AuthenticateSession::class,
                SubstituteBindings::class,
                DispatchServingFilamentEvent::class,
            ])
            ->authMiddleware([
                FilamentAuthenticate::class,
            ]);
    }
}
