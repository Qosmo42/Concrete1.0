<?php

namespace App\Filament\Admin\Resources;

use App\Actions\Partnerships\ManagePartnership;
use App\Filament\Admin\Resources\EventPartnerResource\Pages\ListEventPartners;
use App\Filament\Admin\Resources\EventPartnerResource\Pages\ViewEventPartner;
use App\Models\Event;
use App\Models\EventPartner;
use App\Models\PartnershipCategory;
use Filament\Forms\Components\FileUpload;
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

class EventPartnerResource extends AdminReadOnlyResource
{
    protected static ?string $model = EventPartner::class;

    protected static ?string $navigationLabel = 'Partner';

    protected static string|UnitEnum|null $navigationGroup = 'KONTEN';

    protected static ?int $navigationSort = 3;

    protected static string|\BackedEnum|null $navigationIcon = Heroicon::OutlinedBuildingOffice2;

    /** @return array<int, mixed> */
    public static function partnerFields(bool $creating): array
    {
        return [
            Select::make('event_id')->label('Edisi')->options(fn (): array => Event::query()->orderByDesc('year')->pluck('name', 'id')->all())->required()->searchable()->disabled(! $creating)->live()
                ->afterStateUpdated(fn (Set $set) => $set('partnership_category_id', null)),
            Select::make('partnership_category_id')->label('Kategori')
                ->options(fn (Get $get): array => PartnershipCategory::query()->where('event_id', $get('event_id'))->orderBy('display_order')->pluck('name', 'id')->all())
                ->disabled(fn (Get $get): bool => blank($get('event_id')))
                ->helperText('Pilih edisi, lalu pilih kategori atau tambahkan Sponsorship dengan tombol tambah.')
                ->createOptionForm([
                    TextInput::make('name')->label('Nama kategori')->default('Sponsorship')->required()->maxLength(120),
                    TextInput::make('visual_priority')->label('Prioritas visual')->numeric()->required()->default(1)->minValue(1)->maxValue(3),
                    TextInput::make('display_order')->label('Urutan')->numeric()->required()->default(0)->minValue(0)->maxValue(9999),
                    Toggle::make('is_active')->label('Aktif')->default(true),
                ])
                ->createOptionUsing(function (array $data, Get $get): int {
                    $event = Event::query()->whereKey($get('event_id'))->firstOrFail();

                    return app(ManagePartnership::class)->saveCategory(auth()->user(), $event, null, $data)->id;
                })->required()->searchable(),
            TextInput::make('name')->label('Nama')->required()->maxLength(160),
            TextInput::make('website_url')->label('Situs')->url()->maxLength(2048),
            Textarea::make('description')->label('Keterangan')->maxLength(500),
            TextInput::make('display_order')->label('Urutan')->numeric()->required()->default(0)->minValue(0)->maxValue(9999),
            Toggle::make('is_published')->label('Tampilkan publik'),
            FileUpload::make('logo')->label('Logo')->acceptedFileTypes(['image/png', 'image/jpeg', 'image/webp'])
                ->maxSize((int) config('collectiva.logo_max_kb'))->storeFiles(false)->required($creating),
        ];
    }

    public static function infolist(Schema $schema): Schema
    {
        return $schema->components([
            Section::make('Detail')->schema([
                TextEntry::make('name')->label('Nama'),
                TextEntry::make('partnershipCategory.name')->label('Kategori'),
                TextEntry::make('website_url')->label('Situs'),
                TextEntry::make('description')->label('Keterangan'),
                TextEntry::make('display_order')->label('Urutan'),
                TextEntry::make('is_published')->label('Terbit')->formatStateUsing(fn (bool $state): string => $state ? 'Ya' : 'Tidak'),
            ])->columns(2),
        ]);
    }

    public static function table(Table $table): Table
    {
        return $table
            ->columns([
                TextColumn::make('name')->label('Nama')->searchable(),
                TextColumn::make('partnershipCategory.name')->label('Kategori'),
                TextColumn::make('is_published')->label('Terbit')->formatStateUsing(fn (bool $state): string => $state ? 'Ya' : 'Tidak'),
                TextColumn::make('display_order')->label('Urutan'),
            ])
            ->filters([SelectFilter::make('event_id')->label('Edisi')->options(fn (): array => Event::query()->orderByDesc('year')->pluck('name', 'id')->all())])
            ->emptyStateHeading('Belum ada partner')
            ->recordUrl(fn (EventPartner $record): string => static::getUrl('view', ['record' => $record]));
    }

    public static function getPages(): array
    {
        return [
            'index' => ListEventPartners::route('/'),
            'view' => ViewEventPartner::route('/{record}'),
        ];
    }
}
