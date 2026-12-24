<?php

namespace App\Filament\Admin\Pages;

use App\Actions\Account\UpdatePassword;
use App\Models\User;
use Filament\Actions\Action;
use Filament\Forms\Components\TextInput;
use Filament\Notifications\Notification;
use Filament\Pages\Page;
use Filament\Support\Components\Attributes\Unexposed;
use Filament\Support\Icons\Heroicon;
use UnitEnum;

class AdminAccountSecurity extends Page
{
    public bool $showRecoveryCodes = false;

    protected static ?string $slug = 'security';

    protected static ?string $title = 'Keamanan Akun';

    protected static ?string $navigationLabel = 'Keamanan Akun';

    protected static string|UnitEnum|null $navigationGroup = 'AKUN SAYA';

    protected static ?int $navigationSort = 3;

    protected static string|\BackedEnum|null $navigationIcon = Heroicon::OutlinedShieldCheck;

    protected string $view = 'filament.admin.pages.security';

    public static function canAccess(): bool
    {
        return auth()->user()?->canAccessAdministration() === true;
    }

    /** @return array<Action> */
    protected function getHeaderActions(): array
    {
        return [
            Action::make('changePassword')
                ->label('Ubah kata sandi')
                ->schema([
                    TextInput::make('current_password')->label('Kata sandi saat ini')->password()->required(),
                    TextInput::make('password')->label('Kata sandi baru')->password()->required(),
                    TextInput::make('password_confirmation')->label('Konfirmasi kata sandi baru')->password()->required(),
                ])
                ->rateLimit(6)
                ->action(function (array $data): void {
                    app(UpdatePassword::class)->handle($this->admin(), $data);
                    Notification::make()->title('Kata sandi tersimpan')->success()->send();
                }),
        ];
    }

    #[Unexposed]
    public function admin(): User
    {
        $user = auth()->user();
        abort_unless($user instanceof User && $user->canAccessAdministration(), 403);

        return $user;
    }

    #[Unexposed]
    public function hasFreshPasswordConfirmation(): bool
    {
        $confirmedAt = session('auth.password_confirmed_at');

        return is_int($confirmedAt) && (time() - $confirmedAt) < (int) config('auth.password_timeout', 10800);
    }

    public function revealRecoveryCodes(): void
    {
        $this->admin();
        abort_unless($this->hasFreshPasswordConfirmation(), 403);
        $this->showRecoveryCodes = true;
    }
}
