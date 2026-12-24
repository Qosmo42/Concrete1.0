<?php

namespace App\Filament\Admin\Widgets;

use App\Models\Competition;
use App\Support\AdminEditionSelection;
use Filament\Tables\Columns\TextColumn;
use Filament\Tables\Table;
use Filament\Widgets\Concerns\InteractsWithPageFilters;
use Filament\Widgets\TableWidget;

class CompetitionsSummary extends TableWidget
{
    use InteractsWithPageFilters;

    protected int|string|array $columnSpan = 'full';

    public function table(Table $table): Table
    {
        $eventId = app(AdminEditionSelection::class)->eventId($this->pageFilters);

        return $table
            ->heading('Pendaftaran per kompetisi')
            ->query(Competition::query()->where('event_id', $eventId)->with('event')->withCount('registrations')->orderBy('sort_order'))
            ->columns([
                TextColumn::make('event.year')->label('Edisi'),
                TextColumn::make('name')->label('Kompetisi'),
                TextColumn::make('registrations_count')->label('Total pendaftaran'),
            ])
            ->recordUrl(null);
    }
}
