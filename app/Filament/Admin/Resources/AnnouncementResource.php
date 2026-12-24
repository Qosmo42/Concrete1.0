<?php

namespace App\Filament\Admin\Resources;

use App\Enums\AnnouncementCategory;
use App\Enums\AnnouncementStatus;
use App\Filament\Admin\Resources\AnnouncementResource\Pages\ListAnnouncements;
use App\Filament\Admin\Resources\AnnouncementResource\Pages\ViewAnnouncement;
use App\Models\Announcement;
use App\Models\Competition;
use App\Models\Event;
use Filament\Forms\Components\DateTimePicker;
use Filament\Forms\Components\Select;
use Filament\Forms\Components\Textarea;
use Filament\Forms\Components\TextInput;
use Filament\Forms\Components\Toggle;
use Filament\Infolists\Components\TextEntry;
use Filament\Schemas\Components\Section;
use Filament\Schemas\Components\Utilities\Get;
use Filament\Schemas\Components\Utilities\Set;
use Filament\Schemas\Schema;
use Filament\Support\Icons\Heroicon;
use Filament\Tables\Columns\TextColumn;
use Filament\Tables\Filters\SelectFilter;
use Filament\Tables\Table;
use UnitEnum;

class AnnouncementResource extends AdminReadOnlyResource
{
    protected static ?string $model = Announcement::class;

    protected static ?string $navigationLabel = 'Pengumuman';

    protected static string|UnitEnum|null $navigationGroup = 'KONTEN';

    protected static ?int $navigationSort = 2;

    protected static string|\BackedEnum|null $navigationIcon = Heroicon::OutlinedMegaphone;

    /** @return array<int, mixed> */
    public static function announcementFields(): array
    {
        return [
            Select::make('event_id')->label('Edisi')->options(fn (): array => Event::query()->orderByDesc('year')->pluck('name', 'id')->all())->required()->searchable()->live()
                ->afterStateUpdated(fn (Set $set) => $set('competition_id', null)),
            Select::make('competition_id')->label('Kompetisi')->options(fn (Get $get): array => Competition::query()->where('event_id', $get('event_id'))->orderBy('name')->pluck('name', 'id')->all())
                ->helperText('Opsional. Pilih edisi terlebih dahulu untuk melihat kompetisinya.')->searchable(),
            TextInput::make('title')->label('Judul')->required()->maxLength(200),
            TextInput::make('slug')->label('Slug')->helperText('Kosongkan untuk membuat alamat otomatis dari judul.')->maxLength(180),
            Textarea::make('summary')->label('Ringkasan')->maxLength(300),
            Textarea::make('content')->label('Isi pengumuman')->required()->maxLength(50000),
            Select::make('category')->label('Kategori')->options(collect(AnnouncementCategory::cases())->mapWithKeys(fn (AnnouncementCategory $category): array => [$category->value => $category->definition()['label']])->all())->required(),
            Select::make('status')->label('Status')->options([AnnouncementStatus::Draft->value => 'Draf', AnnouncementStatus::Published->value => 'Terbit', AnnouncementStatus::Archived->value => 'Arsip'])->default('draft')->required(),
            Toggle::make('is_important')->label('Penting'),
            Toggle::make('is_pinned')->label('Sematkan'),
            DateTimePicker::make('published_at')->label('Terbit pada'),
        ];
    }

    public static function infolist(Schema $schema): Schema
    {
        return $schema->components([
            Section::make('Detail')->schema([
                TextEntry::make('title')->label('Judul'),
                TextEntry::make('event.year')->label('Edisi'),
                TextEntry::make('competition.name')->label('Kompetisi'),
                TextEntry::make('category')->label('Kategori'),
                TextEntry::make('status')->label('Status')->badge(),
                TextEntry::make('published_at')->label('Terbit')->dateTime('d M Y H:i', 'Asia/Jakarta'),
                TextEntry::make('summary')->label('Ringkasan'),
            ])->columns(2),
        ]);
    }

    public static function table(Table $table): Table
    {
        return $table
            ->columns([
                TextColumn::make('title')->label('Judul')->searchable(),
                TextColumn::make('event.year')->label('Edisi'),
                TextColumn::make('status')->label('Status')->badge(),
                TextColumn::make('published_at')->label('Terbit')->dateTime('d M Y H:i', 'Asia/Jakarta'),
            ])
            ->filters([
                SelectFilter::make('event_id')->label('Edisi')->relationship('event', 'name'),
                SelectFilter::make('status')->label('Status')->options([
                    'draft' => 'Draf', 'published' => 'Terbit', 'archived' => 'Arsip',
                ]),
            ])
            ->emptyStateHeading('Belum ada pengumuman')
            ->recordUrl(fn (Announcement $record): string => static::getUrl('view', ['record' => $record]));
    }

    public static function getPages(): array
    {
        return [
            'index' => ListAnnouncements::route('/'),
            'view' => ViewAnnouncement::route('/{record}'),
        ];
    }
}
