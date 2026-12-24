<?php

namespace App\Filament\Admin\Pages;

use App\Actions\Account\UpdateProfile;
use App\Models\User;
use Filament\Actions\Action;
use Filament\Forms\Components\TextInput;
use Filament\Infolists\Components\TextEntry;
use Filament\Notifications\Notification;
use Filament\Pages\Page;
use Filament\Schemas\Components\Section;
use Filament\Schemas\Schema;
use Filament\Support\Components\Attributes\Unexposed;
use Filament\Support\Icons\Heroicon;
use UnitEnum;

class AdminProfile extends Page
{
    protected static ?string $slug = 'profile';

    protected static ?string $title = 'Profil Admin';

    protected static ?string $navigationLabel = 'Profil Saya';

    protected static string|UnitEnum|null $navigationGroup = 'AKUN SAYA';

    protected static ?int $navigationSort = 1;

    protected static string|\BackedEnum|null $navigationIcon = Heroicon::OutlinedUserCircle;

    protected string $view = 'filament.admin.pages.profile';

    public static function canAccess(): bool
    {
        return auth()->user()?->canAccessAdministration() === true;
    }

    /** @return array<Action> */
    protected function getHeaderActions(): array
    {
        return [
            Action::make('editProfile')
                ->label('Ubah profil')
                ->schema([
                    TextInput::make('name')->label('Nama lengkap')->required()->maxLength(255),
                    TextInput::make('email')->label('Alamat email')->email()->required()->maxLength(255),
                ])
                ->fillForm(fn (): array => $this->admin()->only(['name', 'email']))
                ->rateLimit(6)
                ->action(function (array $data): void {
                    $emailChanged = app(UpdateProfile::class)->handle($this->admin(), $data);
                    Notification::make()->title('Profil tersimpan')->success()->send();
                    if ($emailChanged) {
                        $this->redirect(route('verification.notice'));
                    }
                }),
        ];
    }

    public function profile(Schema $schema): Schema
    {
        return $schema->record($this->admin())->components([
            Section::make('Identitas administrator')->description('Informasi akun untuk mengelola acara.')->schema([
                TextEntry::make('name')->label('Nama lengkap'),
                TextEntry::make('email')->label('Alamat email')->copyable(),
                TextEntry::make('email_verified_at')->label('Verifikasi email')
                    ->state(fn (): string => $this->admin()->hasVerifiedEmail() ? 'Terverifikasi' : 'Belum terverifikasi')
                    ->badge()->color(fn (): string => $this->admin()->hasVerifiedEmail() ? 'success' : 'warning'),
                TextEntry::make('created_at')->label('Bergabung')->date('d F Y', 'Asia/Jakarta'),
            ])->columns(2),
        ]);
    }

    #[Unexposed]
    public function admin(): User
    {
        $user = auth()->user();
        abort_unless($user instanceof User && $user->canAccessAdministration(), 403);

        return $user;
    }
}
