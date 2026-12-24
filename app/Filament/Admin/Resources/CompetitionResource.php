<?php

namespace App\Filament\Admin\Resources;

use App\Filament\Admin\Resources\CompetitionResource\Pages\ListCompetitions;
use App\Filament\Admin\Resources\CompetitionResource\Pages\ViewCompetition;
use App\Models\Competition;
use App\Models\Event;
use Filament\Forms\Components\DateTimePicker;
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

class CompetitionResource extends AdminReadOnlyResource
{
    protected static ?string $model = Competition::class;

    protected static ?string $navigationLabel = 'Kompetisi';

    protected static string|UnitEnum|null $navigationGroup = 'MANAJEMEN ACARA';

    protected static ?int $navigationSort = 2;

    protected static string|\BackedEnum|null $navigationIcon = Heroicon::OutlinedTrophy;

    /** @return array<int, mixed> */
    public static function competitionFields(): array
    {
        return [
            Select::make('event_id')->label('Edisi')->options(fn (): array => Event::query()->orderByDesc('year')->pluck('name', 'id')->all())->required()->searchable(),
            TextInput::make('name')->label('Nama')->required()->maxLength(160),
            TextInput::make('slug')->label('Slug')->maxLength(120),
            Textarea::make('short_description')->label('Ringkasan')->maxLength(1000),
            Textarea::make('description')->label('Deskripsi')->maxLength(20000),
            Select::make('registration_type')->label('Format')->options(['individual' => 'Individu', 'team' => 'Tim']),
            Select::make('quota_policy')->label('Kebijakan kapasitas')->options(['unconfigured' => 'Belum dikonfirmasi', 'unlimited' => 'Tidak terbatas', 'finite' => 'Terbatas'])->default('unconfigured'),
            TextInput::make('quota')->label('Kuota')->numeric()->minValue(1),
            Toggle::make('team_size_configured')->label('Ukuran tim dikonfirmasi'),
            Toggle::make('minimum_members_configured')->label('Minimum anggota dikonfirmasi'),
            TextInput::make('minimum_members')->label('Minimum anggota')->numeric()->minValue(1)->maxValue(100),
            TextInput::make('maximum_members')->label('Maksimum anggota')->numeric()->minValue(1)->maxValue(100),
            Select::make('maximum_members_includes_leader')->label('Batas mencakup ketua')->options(['1' => 'Ya', '0' => 'Tidak']),
            Toggle::make('eligibility_configured')->label('Kelayakan sekolah dikonfirmasi'),
            Select::make('eligible_school_levels')->label('Jenjang sekolah')->multiple()->options(['sma' => 'SMA', 'smk' => 'SMK', 'ma' => 'MA', 'sederajat' => 'Sederajat']),
            Select::make('duplicate_registration_policy')->label('Kebijakan pendaftaran akun')->options(['unconfigured' => 'Belum dikonfirmasi', 'one_per_account_per_competition' => 'Satu per akun', 'multiple_per_account_per_competition' => 'Beberapa per akun'])->default('unconfigured'),
            TextInput::make('substitute_limit')->label('Maksimum cadangan')->numeric()->minValue(0)->maxValue(99),
            Select::make('substitutes_required')->label('Cadangan wajib')->options(['1' => 'Ya', '0' => 'Tidak']),
            Select::make('substitute_documents_required')->label('Dokumen cadangan wajib')->options(['1' => 'Ya', '0' => 'Tidak']),
            Toggle::make('teacher_advisor_required')->label('Guru pendamping wajib'),
            Toggle::make('game_id_required')->label('User ID game wajib'),
            Select::make('server_zone_id_required')->label('Zone ID wajib')->options(['1' => 'Ya', '0' => 'Tidak']),
            Toggle::make('instrument_roles_required')->label('Peran instrumen wajib'),
            TextInput::make('finalist_limit')->label('Batas finalis')->numeric()->minValue(1)->maxValue(10),
            DateTimePicker::make('registration_opens_at')->label('Pendaftaran dibuka'),
            DateTimePicker::make('registration_closes_at')->label('Pendaftaran ditutup'),
            DateTimePicker::make('competition_starts_at')->label('Kompetisi dimulai'),
            DateTimePicker::make('competition_ends_at')->label('Kompetisi selesai'),
            TextInput::make('sort_order')->label('Urutan')->numeric()->default(0)->minValue(0)->maxValue(32767),
        ];
    }

    /** @param array<string, mixed> $data
     * @return array<string, mixed>
     */
    public static function normalizedCompetitionData(array $data): array
    {
        if (($data['eligible_school_levels'] ?? []) === [] && ! ($data['eligibility_configured'] ?? false)) {
            unset($data['eligible_school_levels']);
        }

        return $data;
    }

    public static function infolist(Schema $schema): Schema
    {
        return $schema->components([
            Section::make('Detail')->schema([
                TextEntry::make('name')->label('Nama'),
                TextEntry::make('event.year')->label('Edisi'),
                TextEntry::make('status')->label('Status')->badge(),
                TextEntry::make('registration_type')->label('Format'),
                TextEntry::make('quota_policy')->label('Kebijakan kapasitas'),
                TextEntry::make('minimum_members')->label('Minimum peserta'),
                TextEntry::make('maximum_members')->label('Maksimum peserta'),
                TextEntry::make('registration_opens_at')->label('Pendaftaran dibuka')->dateTime('d M Y H:i', 'Asia/Jakarta'),
                TextEntry::make('registration_closes_at')->label('Pendaftaran ditutup')->dateTime('d M Y H:i', 'Asia/Jakarta'),
                TextEntry::make('revision_deadline_at')->label('Batas revisi')->dateTime('d M Y H:i', 'Asia/Jakarta'),
                TextEntry::make('registration_enabled')->label('Pendaftaran aktif')->formatStateUsing(fn (bool $state): string => $state ? 'Ya' : 'Tidak'),
            ])->columns(2),
        ]);
    }

    public static function table(Table $table): Table
    {
        return $table
            ->columns([
                TextColumn::make('name')->label('Nama')->searchable(),
                TextColumn::make('event.year')->label('Edisi'),
                TextColumn::make('status')->label('Status')->badge(),
                TextColumn::make('registration_enabled')->label('Pendaftaran aktif')->formatStateUsing(fn (bool $state): string => $state ? 'Ya' : 'Tidak'),
            ])
            ->filters([
                SelectFilter::make('event_id')->label('Edisi')->relationship('event', 'name'),
                SelectFilter::make('status')->label('Status')->options([
                    'draft' => 'Draf', 'published' => 'Terbit', 'closed' => 'Ditutup', 'cancelled' => 'Dibatalkan',
                ]),
            ])
            ->emptyStateHeading('Belum ada kompetisi')
            ->recordUrl(fn (Competition $record): string => static::getUrl('view', ['record' => $record]));
    }

    public static function getPages(): array
    {
        return [
            'index' => ListCompetitions::route('/'),
            'view' => ViewCompetition::route('/{record}'),
        ];
    }
}
