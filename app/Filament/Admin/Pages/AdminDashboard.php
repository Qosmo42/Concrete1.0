<?php

namespace App\Filament\Admin\Pages;

use App\Filament\Admin\Widgets\CompetitionReadiness;
use App\Filament\Admin\Widgets\CompetitionsSummary;
use App\Filament\Admin\Widgets\RecentRegistrations;
use App\Filament\Admin\Widgets\RegistrationStats;
use App\Filament\Admin\Widgets\VerificationQueue;
use App\Models\Event;
use App\Support\AdminEditionSelection;
use Filament\Forms\Components\Select;
use Filament\Pages\Dashboard;
use Filament\Pages\Dashboard\Concerns\HasFiltersForm;
use Filament\Schemas\Schema;
use UnitEnum;

class AdminDashboard extends Dashboard
{
    use HasFiltersForm;

    protected static ?string $title = 'Dashboard Admin';

    protected static ?string $navigationLabel = 'Dashboard';

    protected static string|UnitEnum|null $navigationGroup = 'WORKSPACE';

    public function filtersForm(Schema $schema): Schema
    {
        return $schema->components([
            Select::make('event_id')->label('Edisi acara')
                ->options(fn (): array => Event::query()->orderByDesc('year')->pluck('name', 'id')->all())
                ->default(fn (): ?int => app(AdminEditionSelection::class)->eventId(null))
                ->searchable()->live(),
        ]);
    }

    public function getWidgets(): array
    {
        return [RegistrationStats::class, CompetitionsSummary::class, RecentRegistrations::class, VerificationQueue::class, CompetitionReadiness::class];
    }
}
