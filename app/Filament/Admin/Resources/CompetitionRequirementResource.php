<?php

namespace App\Filament\Admin\Resources;

use App\Enums\RequirementScope;
use App\Enums\RequirementType;
use App\Filament\Admin\Resources\CompetitionRequirementResource\Pages\ListCompetitionRequirements;
use App\Filament\Admin\Resources\CompetitionRequirementResource\Pages\ViewCompetitionRequirement;
use App\Models\Competition;
use App\Models\CompetitionRequirement;
use Filament\Forms\Components\Select;
use Filament\Forms\Components\Textarea;
use Filament\Forms\Components\TextInput;
use Filament\Forms\Components\Toggle;
use Filament\Infolists\Components\TextEntry;
use Filament\Schemas\Components\Section;
use Filament\Schemas\Schema;
use Filament\Support\Icons\Heroicon;
use Filament\Tables\Columns\TextColumn;
use Filament\Tables\Filters\SelectFilter;
use Filament\Tables\Table;
use UnitEnum;

class CompetitionRequirementResource extends AdminReadOnlyResource
{
    protected static ?string $model = CompetitionRequirement::class;

    protected static ?string $navigationLabel = 'Persyaratan';

    protected static string|UnitEnum|null $navigationGroup = 'MANAJEMEN ACARA';

    protected static ?int $navigationSort = 3;

    protected static string|\BackedEnum|null $navigationIcon = Heroicon::OutlinedDocumentCheck;

    /** @return array<int, mixed> */
    public static function requirementFields(bool $creating): array
    {
        $fields = [
            TextInput::make('name')->label('Nama')->required()->maxLength(160),
            Textarea::make('description')->label('Keterangan')->maxLength(5000),
            Select::make('type')->label('Jenis')->options(collect(RequirementType::cases())->mapWithKeys(fn (RequirementType $type): array => [$type->value => $type->value])->all())->required(),
            Select::make('applies_to')->label('Cakupan')->options(collect(RequirementScope::cases())->mapWithKeys(fn (RequirementScope $scope): array => [$scope->value => $scope->value])->all())->required(),
            Toggle::make('is_required')->label('Wajib')->default(false),
            Select::make('allowed_mime_types')->label('Format berkas')->multiple()->options([
                'application/pdf' => 'PDF', 'image/jpeg' => 'JPEG', 'image/png' => 'PNG', 'video/mp4' => 'MP4', 'video/quicktime' => 'MOV',
            ]),
            TextInput::make('maximum_file_size_kb')->label('Maksimum (KiB)')->numeric()->minValue(1)->maxValue(512000),
            TextInput::make('group_key')->label('Kunci grup')->maxLength(80),
            Select::make('group_option')->label('Opsi grup')->options(['combined' => 'Gabungan', 'separate' => 'Terpisah']),
            Select::make('group_part')->label('Bagian grup')->options(['combined' => 'Gabungan', 'pact' => 'Pakta integritas', 'ai_usage_log' => 'AI Usage Log']),
            TextInput::make('sort_order')->label('Urutan')->numeric()->required()->default(0)->minValue(0)->maxValue(32767),
        ];
        if ($creating) {
            array_unshift($fields, Select::make('competition_id')->label('Kompetisi')->options(fn (): array => Competition::query()->orderBy('name')->pluck('name', 'id')->all())->required()->searchable());
        }

        return $fields;
    }

    public static function infolist(Schema $schema): Schema
    {
        return $schema->components([
            Section::make('Detail')->schema([
                TextEntry::make('name')->label('Nama'),
                TextEntry::make('competition.name')->label('Kompetisi'),
                TextEntry::make('type')->label('Jenis')->badge(),
                TextEntry::make('applies_to')->label('Cakupan'),
                TextEntry::make('is_required')->label('Wajib')->formatStateUsing(fn (bool $state): string => $state ? 'Ya' : 'Tidak'),
                TextEntry::make('maximum_file_size_kb')->label('Batas ukuran (KiB)'),
                TextEntry::make('description')->label('Keterangan'),
            ])->columns(2),
        ]);
    }

    public static function table(Table $table): Table
    {
        return $table
            ->columns([
                TextColumn::make('name')->label('Nama')->searchable(),
                TextColumn::make('competition.name')->label('Kompetisi'),
                TextColumn::make('type')->label('Jenis')->badge(),
                TextColumn::make('is_required')->label('Wajib')->formatStateUsing(fn (bool $state): string => $state ? 'Ya' : 'Tidak'),
            ])
            ->filters([SelectFilter::make('competition_id')->label('Kompetisi')->relationship('competition', 'name')])
            ->emptyStateHeading('Belum ada persyaratan')
            ->recordUrl(fn (CompetitionRequirement $record): string => static::getUrl('view', ['record' => $record]));
    }

    public static function getPages(): array
    {
        return [
            'index' => ListCompetitionRequirements::route('/'),
            'view' => ViewCompetitionRequirement::route('/{record}'),
        ];
    }
}
