<?php

namespace App\Providers\Filament;

use App\Filament\Participant\Pages\ChooseCompetition;
use App\Filament\Participant\Pages\ParticipantDashboard;
use App\Filament\Participant\Pages\ProfilePage;
use App\Http\Middleware\AuthenticateFilamentPanel;
use App\Http\Middleware\EnsureCurrentLegalAcceptance;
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

class ParticipantPanelProvider extends PanelProvider
{
    public function panel(Panel $panel): Panel
    {
        return $panel
            ->id('participant')
            ->path('participant-v2')
            ->authGuard('web')
            ->brandName('COLLECTIVA · Portal Peserta')
            ->brandLogo(asset('images/plai-logo.png'))
            ->brandLogoHeight('3.5rem')
            ->font('Plus Jakarta Sans', url: asset('fonts/collectiva/filament.css'))
            ->defaultThemeMode(ThemeMode::Light)
            ->themeSwitcher()
            ->renderHook(PanelsRenderHook::SIDEBAR_LOGO_AFTER, fn (): string => '<span class="collectiva-portal-name">Portal Peserta</span>')
            ->renderHook(PanelsRenderHook::TOPBAR_LOGO_AFTER, fn (): string => '<span class="collectiva-portal-name">Portal Peserta</span>')
            ->renderHook(PanelsRenderHook::HEAD_START, fn (): string => view('filament.participant.appearance-bridge')->render())
            ->renderHook(PanelsRenderHook::HEAD_END, fn (): string => view('components.favicon')->render())
            ->renderHook(PanelsRenderHook::STYLES_AFTER, fn (): string => view('filament.panel-theme')->render())
            ->unsavedChangesAlerts()
            ->colors(['primary' => Color::hex('#5B4B9A')])
            ->navigationGroups([
                NavigationGroup::make('UTAMA'),
                NavigationGroup::make('KOMPETISI'),
                NavigationGroup::make('INFORMASI'),
                NavigationGroup::make('AKUN SAYA'),
                NavigationGroup::make('LAINNYA'),
            ])
            ->navigationItems([
                NavigationItem::make('Kembali ke Website')->icon(Heroicon::OutlinedHome)->url(fn (): string => route('home'))->group('LAINNYA'),
            ])
            ->userMenuItems([
                'profile' => fn (Action $action): Action => $action->label('Profil Saya')->url(ProfilePage::getUrl()),
                'logout' => fn (Action $action): Action => $action->label('Keluar')->url(route('logout'))->postToUrl(),
            ])
            ->discoverResources(in: app_path('Filament/Participant/Resources'), for: 'App\\Filament\\Participant\\Resources')
            ->discoverPages(in: app_path('Filament/Participant/Pages'), for: 'App\\Filament\\Participant\\Pages')
            ->pages([ParticipantDashboard::class, ChooseCompetition::class])
            ->discoverWidgets(in: app_path('Filament/Participant/Widgets'), for: 'App\\Filament\\Participant\\Widgets')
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
                EnsureCurrentLegalAcceptance::class,
            ], isPersistent: true);
    }
}
