<?php

namespace App\Filament\Participant\Pages;

use App\Filament\Participant\Widgets\RegistrationNextStep;
use BackedEnum;
use Filament\Pages\Dashboard;
use Filament\Support\Enums\Width;
use Filament\Support\Icons\Heroicon;
use UnitEnum;

class ParticipantDashboard extends Dashboard
{
    protected Width|string|null $maxContentWidth = Width::Full;

    protected static ?string $title = 'Dashboard Peserta';

    protected static ?string $navigationLabel = 'Dashboard';

    protected static string|BackedEnum|null $navigationIcon = Heroicon::OutlinedHome;

    protected static string|UnitEnum|null $navigationGroup = 'UTAMA';

    public function getHeading(): ?string
    {
        return null;
    }

    public function getWidgets(): array
    {
        return [RegistrationNextStep::class];
    }
}
