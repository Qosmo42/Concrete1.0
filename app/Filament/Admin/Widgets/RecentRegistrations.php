<?php

namespace App\Filament\Admin\Widgets;

use App\Filament\Admin\Resources\RegistrationResource;
use App\Models\Registration;
use App\Support\AdminEditionSelection;
use Filament\Tables\Columns\TextColumn;
use Filament\Tables\Table;
use Filament\Widgets\Concerns\InteractsWithPageFilters;
use Filament\Widgets\TableWidget;

class RecentRegistrations extends TableWidget
{
    use InteractsWithPageFilters;

    protected int|string|array $columnSpan = 'full';

    public function table(Table $table): Table
    {
        $eventId = app(AdminEditionSelection::class)->eventId($this->pageFilters);

        return $table
            ->heading('Pendaftaran terbaru')
            ->query(Registration::query()->whereHas('competition', fn ($query) => $query->where('event_id', $eventId))->with('competition')->latest('updated_at'))
            ->columns([
                TextColumn::make('registration_code')->label('Nomor')->searchable(),
                TextColumn::make('team_name')->label('Tim')->searchable(),
                TextColumn::make('competition.name')->label('Kompetisi'),
                TextColumn::make('status')->label('Status')->badge(),
                TextColumn::make('updated_at')->label('Diperbarui')->dateTime('d M Y H:i', 'Asia/Jakarta'),
            ])
            ->recordUrl(fn (Registration $record): string => RegistrationResource::getUrl('view', ['record' => $record]))
            ->defaultPaginationPageOption(10)
            ->paginated([10]);
    }
}
