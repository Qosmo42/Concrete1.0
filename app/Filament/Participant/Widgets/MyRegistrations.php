<?php

namespace App\Filament\Participant\Widgets;

use App\Filament\Participant\Resources\RegistrationResource;
use App\Models\Registration;
use Filament\Tables\Columns\TextColumn;
use Filament\Tables\Table;
use Filament\Widgets\TableWidget;

class MyRegistrations extends TableWidget
{
    protected int|string|array $columnSpan = 'full';

    public function table(Table $table): Table
    {
        return $table
            ->heading('Riwayat pendaftaran saya')
            ->query(Registration::query()->where('user_id', auth()->id())->retentionAccessible()->with('competition')->latest('updated_at'))
            ->columns([
                TextColumn::make('registration_code')->label('Nomor'),
                TextColumn::make('team_name')->label('Tim'),
                TextColumn::make('competition.name')->label('Kompetisi'),
                TextColumn::make('status')->label('Status')->badge(),
                TextColumn::make('updated_at')->label('Diperbarui')->dateTime('d M Y H:i', 'Asia/Jakarta'),
            ])
            ->recordUrl(fn (Registration $record): string => RegistrationResource::getUrl('view', ['record' => $record]))
            ->defaultPaginationPageOption(10)
            ->paginated([10]);
    }
}
