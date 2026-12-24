<?php

namespace App\Filament\Participant\Pages;

use App\Enums\UserRole;
use App\Models\AccountRegistrationSetting;
use BackedEnum;
use Filament\Pages\Page;
use Filament\Support\Icons\Heroicon;
use UnitEnum;

class HelpCenter extends Page
{
    protected static ?string $slug = 'help';

    protected static ?string $title = 'Pusat Bantuan';

    protected static ?string $navigationLabel = 'Pusat Bantuan';

    protected static string|BackedEnum|null $navigationIcon = Heroicon::OutlinedQuestionMarkCircle;

    protected static string|UnitEnum|null $navigationGroup = 'INFORMASI';

    protected static ?int $navigationSort = 4;

    protected string $view = 'filament.participant.pages.help-center';

    public static function canAccess(): bool
    {
        return auth()->user()?->hasRole(UserRole::Participant) === true;
    }

    protected function getViewData(): array
    {
        return ['contactPersons' => AccountRegistrationSetting::contactsPublished()
            ? config('collectiva.contact_persons', []) : []];
    }
}
