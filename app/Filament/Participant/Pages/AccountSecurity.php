<?php

namespace App\Filament\Participant\Pages;

use App\Actions\Account\UpdatePassword;
use App\Enums\UserRole;
use App\Models\User;
use BackedEnum;
use Filament\Actions\Action;
use Filament\Forms\Components\TextInput;
use Filament\Notifications\Notification;
use Filament\Pages\Page;
use Filament\Support\Components\Attributes\Unexposed;
use Filament\Support\Icons\Heroicon;
use Laravel\Fortify\Features;
use UnitEnum;

class AccountSecurity extends Page
{
    public bool $showRecoveryCodes = false;

    protected static ?string $slug = 'security';

    protected static ?string $title = 'Keamanan Akun';

    protected static ?string $navigationLabel = 'Keamanan Akun';

    protected static string|BackedEnum|null $navigationIcon = Heroicon::OutlinedShieldCheck;

    protected static string|UnitEnum|null $navigationGroup = 'AKUN SAYA';

    protected static ?int $navigationSort = 3;

    protected string $view = 'filament.participant.pages.account-security';

    public static function canAccess(): bool
    {
        return auth()->user()?->hasRole(UserRole::Participant) === true;
    }

    public function changePasswordAction(): Action
    {
        return Action::make('changePassword')
            ->label('Ubah kata sandi')
            ->schema([
                TextInput::make('current_password')->label('Kata sandi saat ini')->password()->required(),
                TextInput::make('password')->label('Kata sandi baru')->password()->required(),
                TextInput::make('password_confirmation')->label('Konfirmasi kata sandi baru')->password()->required(),
            ])
            ->rateLimit(6)
            ->action(function (array $data): void {
                app(UpdatePassword::class)->handle($this->user(), $data);
                Notification::make()->title('Kata sandi tersimpan')->success()->send();
            });
    }

    #[Unexposed]
    public function user(): User
    {
        $user = auth()->user();
        abort_unless($user instanceof User && $user->hasRole(UserRole::Participant), 403);

        return $user;
    }

    #[Unexposed]
    public function canManageTwoFactor(): bool
    {
        return Features::canManageTwoFactorAuthentication();
    }

    #[Unexposed]
    public function hasFreshPasswordConfirmation(): bool
    {
        $confirmedAt = session('auth.password_confirmed_at');

        return is_int($confirmedAt) && (time() - $confirmedAt) < (int) config('auth.password_timeout', 10800);
    }

    #[Unexposed]
    public function twoFactorPending(): bool
    {
        return filled($this->user()->two_factor_secret) && ! $this->user()->hasEnabledTwoFactorAuthentication();
    }

    public function revealRecoveryCodes(): void
    {
        $this->user();
        abort_unless($this->hasFreshPasswordConfirmation(), 403);
        $this->showRecoveryCodes = true;
    }
}
