<?php

namespace App\Providers\Filament;

use App\Filament\Distributor\Pages\DistributorProfile;
use App\Filament\Distributor\Widgets\DistributorPerformanceOverview;
use App\Filament\Distributor\Widgets\DistributorStatsOverview;
use App\Filament\Distributor\Widgets\RecentDistributorOrders;
use App\Http\Middleware\FilamentAuthenticate;
use App\Support\DistributorContext;
use Filament\Enums\ThemeMode;
use Filament\Http\Middleware\AuthenticateSession;
use Filament\Http\Middleware\DisableBladeIconComponents;
use Filament\Http\Middleware\DispatchServingFilamentEvent;
use Filament\Navigation\NavigationGroup;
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
use Illuminate\Support\Facades\Storage;
use Illuminate\View\Middleware\ShareErrorsFromSession;

class DistributorPanelProvider extends PanelProvider
{
    public function panel(Panel $panel): Panel
    {
        return $panel
            ->id('distributor')
            ->path('distributor')
            ->profile(DistributorProfile::class, isSimple: false)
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
                NavigationGroup::make()->label('Product Management')->collapsible(true),
                NavigationGroup::make()->label('Stock Management')->collapsible(true),
                NavigationGroup::make()->label('Orders & Payments')->collapsible(true),
                NavigationGroup::make()->label('Returns')->collapsible(true),
                NavigationGroup::make()->label('Users')->collapsible(true),
                NavigationGroup::make()->label('Analytics')->collapsible(true),
                NavigationGroup::make()->label('Hardware & Devices')->collapsible(true),
            ])
            ->renderHook(
                PanelsRenderHook::HEAD_END,
                fn () => view('filament.bee2bix-styles'),
            )
            ->renderHook(
                PanelsRenderHook::TOPBAR_START,
                fn () => view('filament.distributor.topbar-center'),
            )
            ->renderHook(
                PanelsRenderHook::BODY_END,
                fn () => view('filament.distributor.order-sound-alert'),
            )
            ->renderHook(
                PanelsRenderHook::BODY_END,
                fn () => view('filament.distributor.device-runtime'),
            )
            ->discoverResources(in: app_path('Filament/Distributor/Resources'), for: 'App\\Filament\\Distributor\\Resources')
            ->discoverPages(in: app_path('Filament/Distributor/Pages'), for: 'App\\Filament\\Distributor\\Pages')
            ->pages([
                Dashboard::class,
            ])
            ->discoverWidgets(in: app_path('Filament/Distributor/Widgets'), for: 'App\\Filament\\Distributor\\Widgets')
            ->widgets([
                DistributorStatsOverview::class,
                DistributorPerformanceOverview::class,
                RecentDistributorOrders::class,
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
