<?php

namespace App\Filament\Admin\Pages;

use App\Filament\Admin\Widgets\AdminReadinessChecklist;
use App\Filament\Admin\Widgets\CompetitionReadiness;
use App\Models\Event;
use App\Support\AdminEditionSelection;
use Filament\Forms\Components\Select;
use Filament\Pages\Dashboard;
use Filament\Pages\Dashboard\Concerns\HasFiltersForm;
use Filament\Schemas\Schema;
use Filament\Support\Icons\Heroicon;
use UnitEnum;

class RegistrationReadiness extends Dashboard
{
    use HasFiltersForm;

    protected static string $routePath = '/registration-readiness';

    protected static ?string $title = 'Kesiapan Pendaftaran';

    protected static ?string $navigationLabel = 'Kesiapan Pendaftaran';

    protected static string|UnitEnum|null $navigationGroup = 'SISTEM';

    protected static ?int $navigationSort = 1;

    protected static string|\BackedEnum|null $navigationIcon = Heroicon::OutlinedCheckBadge;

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
        return [AdminReadinessChecklist::class, CompetitionReadiness::class];
    }
}
