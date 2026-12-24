<?php

namespace App\Filament\Admin\Resources;

use App\Filament\Admin\Resources\EventResource\Pages\ListEvents;
use App\Filament\Admin\Resources\EventResource\Pages\ViewEvent;
use App\Filament\Admin\Resources\EventResource\RelationManagers\PartnershipCategoriesRelationManager;
use App\Models\Event;
use Filament\Forms\Components\DateTimePicker;
use Filament\Forms\Components\Textarea;
use Filament\Forms\Components\TextInput;
use Filament\Infolists\Components\TextEntry;
use Filament\Schemas\Components\Section;
use Filament\Schemas\Schema;
use Filament\Support\Icons\Heroicon;
use Filament\Tables\Columns\TextColumn;
use Filament\Tables\Filters\SelectFilter;
use Filament\Tables\Table;
use UnitEnum;

class EventResource extends AdminReadOnlyResource
{
    protected static ?string $model = Event::class;

    protected static ?string $navigationLabel = 'Edisi Acara';

    protected static string|UnitEnum|null $navigationGroup = 'MANAJEMEN ACARA';

    protected static ?int $navigationSort = 1;

    protected static string|\BackedEnum|null $navigationIcon = Heroicon::OutlinedCalendarDays;

    /** @return array<int, mixed> */
    public static function eventFields(): array
    {
        return [
            TextInput::make('name')->label('Nama edisi')->required()->maxLength(160),
            TextInput::make('slug')->label('Slug')->maxLength(180),
            TextInput::make('year')->label('Tahun')->numeric()->required()->minValue(1)->maxValue(9999),
            TextInput::make('organizer')->label('Penyelenggara')->maxLength(255),
            Textarea::make('description')->label('Deskripsi')->maxLength(20000),
            TextInput::make('venue')->label('Lokasi')->maxLength(255),
            DateTimePicker::make('start_at')->label('Mulai acara'),
            DateTimePicker::make('end_at')->label('Selesai acara'),
        ];
    }

    public static function infolist(Schema $schema): Schema
    {
        return $schema->components([
            Section::make('Detail')->schema([
                TextEntry::make('name')->label('Nama'),
                TextEntry::make('year')->label('Tahun'),
                TextEntry::make('status')->label('Status')->badge(),
                TextEntry::make('organizer')->label('Penyelenggara'),
                TextEntry::make('venue')->label('Lokasi'),
                TextEntry::make('start_at')->label('Mulai')->dateTime('d M Y H:i', 'Asia/Jakarta'),
                TextEntry::make('end_at')->label('Selesai')->dateTime('d M Y H:i', 'Asia/Jakarta'),
                TextEntry::make('officially_closed_at')->label('Penutupan resmi')->dateTime('d M Y H:i', 'Asia/Jakarta'),
            ])->columns(2),
        ]);
    }

    public static function table(Table $table): Table
    {
        return $table
            ->columns([
                TextColumn::make('name')->label('Nama')->searchable(),
                TextColumn::make('year')->label('Tahun'),
                TextColumn::make('status')->label('Status')->badge(),
                TextColumn::make('officially_closed_at')->label('Penutupan resmi')->dateTime('d M Y H:i', 'Asia/Jakarta'),
            ])
            ->filters([SelectFilter::make('status')->label('Status')->options([
                'draft' => 'Draf', 'published' => 'Terbit', 'completed' => 'Selesai', 'archived' => 'Arsip',
            ])])
            ->emptyStateHeading('Belum ada edisi acara')
            ->recordUrl(fn (Event $record): string => static::getUrl('view', ['record' => $record]));
    }

    public static function getPages(): array
    {
        return [
            'index' => ListEvents::route('/'),
            'view' => ViewEvent::route('/{record}'),
        ];
    }

    public static function getRelations(): array
    {
        return [PartnershipCategoriesRelationManager::class];
    }
}
