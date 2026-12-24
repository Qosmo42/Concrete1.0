<?php

namespace App\Providers\Filament;

use App\Filament\Admin\Pages\AdminDashboard;
use App\Filament\Admin\Pages\AdminProfile;
use App\Filament\Admin\Pages\RegistrationReadiness;
use App\Http\Middleware\AuthenticateFilamentPanel;
use App\Http\Middleware\EnsureAdminHasConfirmedTwoFactor;
use Filament\Actions\Action;
use Filament\Enums\ThemeMode;
use Filament\Http\Middleware\AuthenticateSession;
use Filament\Http\Middleware\DisableBladeIconComponents;
use Filament\Http\Middleware\DispatchServingFilamentEvent;
use Filament\Navigation\NavigationGroup;
use Filament\Navigation\NavigationItem;
use Filament\Panel;
use Filament\PanelProvider;
use Filament\Support\Colors\Color;
use Filament\Support\Icons\Heroicon;
use Filament\View\PanelsRenderHook;
use Illuminate\Cookie\Middleware\AddQueuedCookiesToResponse;
use Illuminate\Cookie\Middleware\EncryptCookies;
use Illuminate\Foundation\Http\Middleware\PreventRequestForgery;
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
            ->path('admin-v2')
            ->authGuard('web')
            ->brandName('PLAI COLLECTIVA')
            ->brandLogo(asset('images/plai-logo.png'))
            ->brandLogoHeight('2.75rem')
            ->font('Plus Jakarta Sans', url: asset('fonts/collectiva/filament.css'))
            ->defaultThemeMode(ThemeMode::Light)
            ->themeSwitcher()
            ->renderHook(PanelsRenderHook::HEAD_START, fn (): string => view('filament.participant.appearance-bridge')->render())
            ->renderHook(PanelsRenderHook::HEAD_END, fn (): string => view('components.favicon')->render())
            ->renderHook(PanelsRenderHook::STYLES_AFTER, fn (): string => view('filament.panel-theme')->render())
            ->colors(['primary' => Color::hex('#5B4B9A')])
            ->navigationGroups([
                NavigationGroup::make('WORKSPACE'),
                NavigationGroup::make('MANAJEMEN ACARA'),
                NavigationGroup::make('KONTEN'),
                NavigationGroup::make('SISTEM'),
                NavigationGroup::make('AKUN SAYA'),
                NavigationGroup::make('LAINNYA'),
            ])
            ->navigationItems([
                NavigationItem::make('Kembali ke Website')->group('LAINNYA')->icon(Heroicon::OutlinedHome)->url(fn (): string => route('home')),
            ])
            ->userMenuItems([
                'profile' => fn (Action $action): Action => $action->label('Profil Saya')->url(AdminProfile::getUrl()),
                'logout' => fn (Action $action): Action => $action->label('Keluar')->url(route('logout'))->postToUrl(),
            ])
            ->discoverResources(in: app_path('Filament/Admin/Resources'), for: 'App\\Filament\\Admin\\Resources')
            ->discoverPages(in: app_path('Filament/Admin/Pages'), for: 'App\\Filament\\Admin\\Pages')
            ->pages([AdminDashboard::class, RegistrationReadiness::class])
            ->discoverWidgets(in: app_path('Filament/Admin/Widgets'), for: 'App\\Filament\\Admin\\Widgets')
            ->middleware([
                DisableBladeIconComponents::class,
                EncryptCookies::class,
                AddQueuedCookiesToResponse::class,
                StartSession::class,
                ShareErrorsFromSession::class,
                PreventRequestForgery::class,
                AuthenticateSession::class,
                SubstituteBindings::class,
                DispatchServingFilamentEvent::class,
            ])
            ->authMiddleware([
                AuthenticateFilamentPanel::class,
                'verified',
                EnsureAdminHasConfirmedTwoFactor::class,
            ], isPersistent: true);
    }
}
