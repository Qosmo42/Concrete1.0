<?php

namespace App\Filament\Admin\Pages;

use Filament\Pages\Page;
use Filament\Support\Icons\Heroicon;
use UnitEnum;

class AdminAccountSettings extends Page
{
    protected static ?string $slug = 'account-settings';

    protected static ?string $title = 'Pengaturan Akun';

    protected static ?string $navigationLabel = 'Pengaturan Akun';

    protected static string|UnitEnum|null $navigationGroup = 'AKUN SAYA';

    protected static ?int $navigationSort = 2;

    protected static string|\BackedEnum|null $navigationIcon = Heroicon::OutlinedCog6Tooth;

    protected string $view = 'filament.admin.pages.account-settings';

    public static function canAccess(): bool
    {
        return auth()->user()?->canAccessAdministration() === true;
    }
}
