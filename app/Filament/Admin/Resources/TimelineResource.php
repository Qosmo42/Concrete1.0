<?php

namespace App\Filament\Admin\Resources;

use App\Filament\Admin\Resources\TimelineResource\Pages\ListTimelines;
use App\Filament\Admin\Resources\TimelineResource\Pages\ViewTimeline;
use App\Models\Competition;
use App\Models\Event;
use App\Models\Timeline;
use Filament\Forms\Components\DateTimePicker;
use Filament\Forms\Components\Select;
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

class TimelineResource extends AdminReadOnlyResource
{
    protected static ?string $model = Timeline::class;

    protected static ?string $navigationLabel = 'Timeline';

    protected static string|UnitEnum|null $navigationGroup = 'KONTEN';

    protected static ?int $navigationSort = 1;

    protected static string|\BackedEnum|null $navigationIcon = Heroicon::OutlinedClock;

    /** @return array<int, mixed> */
    public static function timelineFields(): array
    {
        return [
            Select::make('event_id')->label('Edisi')->options(fn (): array => Event::query()->orderByDesc('year')->pluck('name', 'id')->all())->required()->searchable(),
            Select::make('competition_id')->label('Kompetisi')->options(fn (): array => Competition::query()->orderBy('name')->pluck('name', 'id')->all())->searchable(),
            TextInput::make('title')->label('Judul')->required()->maxLength(200),
            Textarea::make('description')->label('Keterangan')->maxLength(10000),
            DateTimePicker::make('starts_at')->label('Mulai'),
            DateTimePicker::make('ends_at')->label('Selesai'),
            TextInput::make('location')->label('Lokasi')->maxLength(255),
            TextInput::make('sort_order')->label('Urutan')->numeric()->required()->default(0)->minValue(0)->maxValue(32767),
        ];
    }

    public static function infolist(Schema $schema): Schema
    {
        return $schema->components([
            Section::make('Detail')->schema([
                TextEntry::make('title')->label('Judul'),
                TextEntry::make('event.year')->label('Edisi'),
                TextEntry::make('competition.name')->label('Kompetisi'),
                TextEntry::make('starts_at')->label('Mulai')->dateTime('d M Y H:i', 'Asia/Jakarta'),
                TextEntry::make('ends_at')->label('Selesai')->dateTime('d M Y H:i', 'Asia/Jakarta'),
                TextEntry::make('location')->label('Lokasi'),
                TextEntry::make('description')->label('Keterangan'),
            ])->columns(2),
        ]);
    }

    public static function table(Table $table): Table
    {
        return $table
            ->columns([
                TextColumn::make('title')->label('Judul')->searchable(),
                TextColumn::make('event.year')->label('Edisi'),
                TextColumn::make('starts_at')->label('Mulai')->dateTime('d M Y H:i', 'Asia/Jakarta'),
                TextColumn::make('location')->label('Lokasi'),
            ])
            ->filters([SelectFilter::make('event_id')->label('Edisi')->relationship('event', 'name')])
            ->emptyStateHeading('Belum ada jadwal')
            ->recordUrl(fn (Timeline $record): string => static::getUrl('view', ['record' => $record]));
    }

    public static function getPages(): array
    {
        return [
            'index' => ListTimelines::route('/'),
            'view' => ViewTimeline::route('/{record}'),
        ];
    }
}
