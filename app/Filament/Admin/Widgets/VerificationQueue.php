<?php

namespace App\Filament\Admin\Widgets;

use App\Enums\RegistrationStatus;
use App\Filament\Admin\Resources\RegistrationResource;
use App\Models\Registration;
use App\Support\AdminEditionSelection;
use Filament\Tables\Columns\TextColumn;
use Filament\Tables\Table;
use Filament\Widgets\Concerns\InteractsWithPageFilters;
use Filament\Widgets\TableWidget;

class VerificationQueue extends TableWidget
{
    use InteractsWithPageFilters;

    protected int|string|array $columnSpan = 'full';

    public function table(Table $table): Table
    {
        $eventId = app(AdminEditionSelection::class)->eventId($this->pageFilters);

        return $table
            ->heading('Menunggu verifikasi')
            ->emptyStateHeading('Tidak ada pendaftaran yang menunggu verifikasi')
            ->query(Registration::query()
                ->where('status', RegistrationStatus::Submitted)
                ->whereHas('competition', fn ($query) => $query->where('event_id', $eventId))
                ->with('competition')
                ->orderBy('submitted_at'))
            ->columns([
                TextColumn::make('registration_code')->label('Nomor')->searchable(),
                TextColumn::make('team_name')->label('Tim')->searchable(),
                TextColumn::make('competition.name')->label('Kompetisi'),
                TextColumn::make('submitted_at')->label('Dikirim')->dateTime('d M Y H:i', 'Asia/Jakarta'),
            ])
            ->recordUrl(fn (Registration $record): string => RegistrationResource::getUrl('view', ['record' => $record]))
            ->defaultPaginationPageOption(10)
            ->paginated([10]);
    }
}
