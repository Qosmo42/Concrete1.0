<?php

namespace App\Filament\Participant\Resources;

use App\Enums\MemberRole;
use App\Enums\RegistrationStatus;
use App\Enums\RegistrationType;
use App\Filament\Participant\Pages\ChooseCompetition;
use App\Filament\Participant\Resources\RegistrationResource\Pages\EditRegistration;
use App\Filament\Participant\Resources\RegistrationResource\Pages\ListRegistrations;
use App\Filament\Participant\Resources\RegistrationResource\Pages\ManageDocuments;
use App\Filament\Participant\Resources\RegistrationResource\Pages\ViewRegistration;
use App\Filament\Participant\Resources\RegistrationResource\RelationManagers\MembersRelationManager;
use App\Models\Registration;
use App\Support\DocumentStatusLabel;
use App\Support\IndonesianRegions;
use BackedEnum;
use Filament\Actions\Action;
use Filament\Forms\Components\Hidden;
use Filament\Forms\Components\Select;
use Filament\Forms\Components\TagsInput;
use Filament\Forms\Components\TextInput;
use Filament\Infolists\Components\ImageEntry;
use Filament\Infolists\Components\RepeatableEntry;
use Filament\Infolists\Components\TextEntry;
use Filament\Resources\Resource;
use Filament\Schemas\Components\Livewire;
use Filament\Schemas\Components\Section;
use Filament\Schemas\Components\Tabs;
use Filament\Schemas\Components\Tabs\Tab;
use Filament\Schemas\Components\Utilities\Get;
use Filament\Schemas\Components\Utilities\Set;
use Filament\Schemas\Components\View;
use Filament\Schemas\Components\Wizard;
use Filament\Schemas\Components\Wizard\Step;
use Filament\Schemas\Schema;
use Filament\Support\Icons\Heroicon;
use Filament\Tables\Columns\TextColumn;
use Filament\Tables\Table;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\Blade;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\HtmlString;
use UnitEnum;

class RegistrationResource extends Resource
{
    protected static ?string $model = Registration::class;

    protected static ?string $navigationLabel = 'Pendaftaran Saya';

    protected static string|BackedEnum|null $navigationIcon = Heroicon::OutlinedClipboardDocumentList;

    protected static string|UnitEnum|null $navigationGroup = 'KOMPETISI';

    protected static ?int $navigationSort = 2;

    protected static ?string $modelLabel = 'Pendaftaran';

    protected static ?string $pluralModelLabel = 'Pendaftaran';

    public static function getEloquentQuery(): Builder
    {
        return parent::getEloquentQuery()->where('user_id', auth()->id())->whereNull('processing_restricted_at')
            ->whereHas('competition.event', fn (Builder $event): Builder => $event->whereNull('officially_closed_at'));
    }

    public static function form(Schema $schema): Schema
    {
        return $schema->components([
            Wizard::make([
                Step::make('Identitas')
                    ->key('identitas')
                    ->afterValidation(fn (EditRegistration $livewire) => $livewire->persistIdentityDraft())
                    ->schema([
                        Hidden::make('province')->visible(fn (Registration $record): bool => $record->competition->event?->year === 2027),
                        Hidden::make('regencyCity')->visible(fn (Registration $record): bool => $record->competition->event?->year === 2027),
                        Section::make('Identitas tim dan sekolah')
                            ->description('Lengkapi informasi tim, kontak WhatsApp aktif, dan asal sekolah.')
                            ->schema([
                                TextInput::make('teamName')
                                    ->label('Nama tim')
                                    ->maxLength(160)
                                    ->visible(fn (Registration $record): bool => $record->competition->registration_type === RegistrationType::Team),
                                TextInput::make('contactPhone')
                                    ->label('Nomor WhatsApp')
                                    ->required()
                                    ->maxLength(32),
                                TextInput::make('schoolName')
                                    ->label('Sekolah')
                                    ->required()
                                    ->maxLength(255)
                                    ->columnSpanFull(),
                                TextInput::make('province')
                                    ->label('Provinsi')
                                    ->required()
                                    ->maxLength(120)
                                    ->visible(fn (Registration $record): bool => $record->competition->event?->year !== 2027),
                                TextInput::make('regencyCity')
                                    ->label('Kabupaten atau kota')
                                    ->required()
                                    ->maxLength(120)
                                    ->visible(fn (Registration $record): bool => $record->competition->event?->year !== 2027),
                                Select::make('provinceCode')
                                    ->label('Provinsi')
                                    ->searchable()
                                    ->live()
                                    ->visible(fn (Registration $record): bool => $record->competition->event?->year === 2027)
                                    ->options(fn (): array => app(IndonesianRegions::class)->provinces())
                                    ->afterStateUpdated(function (Set $set, ?string $state): void {
                                        $set('province', app(IndonesianRegions::class)->provinces()[$state] ?? null);
                                        $set('regencyCode', null);
                                        $set('regencyCity', null);
                                    }),
                                Select::make('regencyCode')
                                    ->label('Kabupaten atau kota')
                                    ->searchable()
                                    ->visible(fn (Registration $record): bool => $record->competition->event?->year === 2027)
                                    ->options(fn (Get $get): array => app(IndonesianRegions::class)->regencies((string) $get('provinceCode')))
                                    ->afterStateUpdated(fn (Set $set, Get $get, ?string $state) => $set('regencyCity', app(IndonesianRegions::class)->regencies((string) $get('provinceCode'))[$state] ?? null)),
                                TextInput::make('schoolAddress')
                                    ->label('Alamat lengkap sekolah')
                                    ->maxLength(2000)
                                    ->columnSpanFull()
                                    ->visible(fn (Registration $record): bool => $record->competition->event?->year === 2027),
                            ])
                            ->columns(['default' => 1, 'md' => 2])
                            ->columnSpanFull(),
                        Section::make('Identitas ketua tim')
                            ->description('Isi data ketua sesuai identitas resmi sekolah dan unggah dokumen individu ketua.')
                            ->schema([
                                TextInput::make('leader.fullName')
                                    ->label('Nama ketua')
                                    ->required()
                                    ->maxLength(160),
                                TextInput::make('leader.nisn')
                                    ->label('NISN ketua')
                                    ->required()
                                    ->maxLength(64),
                                TextInput::make('leader.schoolName')
                                    ->label('Sekolah ketua')
                                    ->required()
                                    ->maxLength(255),
                                Select::make('leader.schoolLevel')
                                    ->label('Jenjang sekolah')
                                    ->required()
                                    ->options(fn (Registration $record): array => self::schoolLevelOptions($record)),
                                TextInput::make('leader.gameId')
                                    ->label('User ID game')
                                    ->maxLength(100)
                                    ->visible(fn (Registration $record): bool => $record->competition->game_id_required),
                                TextInput::make('leader.gameServerId')
                                    ->label('Zone ID game')
                                    ->maxLength(100)
                                    ->visible(fn (Registration $record): bool => $record->competition->server_zone_id_required === true),
                                TextInput::make('leader.gameNickname')
                                    ->label('Nickname Mobile Legends')
                                    ->maxLength(100)
                                    ->columnSpanFull()
                                    ->visible(fn (Registration $record): bool => $record->competition->slug === 'plai-clash'),
                                TagsInput::make('leader.instrumentRoles')
                                    ->label('Instrumen atau peran')
                                    ->columnSpanFull()
                                    ->visible(fn (Registration $record): bool => $record->competition->instrument_roles_required),
                                View::make('filament.participant.resources.registration-resource.pages.wizard-leader-documents')
                                    ->columnSpanFull(),
                            ])
                            ->columns(['default' => 1, 'md' => 2])
                            ->columnSpanFull(),
                    ]),
                Step::make('Anggota')
                    ->key('anggota')
                    ->schema([
                        View::make('filament.participant.resources.registration-resource.pages.wizard-step-members-header')
                            ->columnSpanFull(),
                        Livewire::make(MembersRelationManager::class, fn (Registration $record): array => [
                            'ownerRecord' => $record,
                            'pageClass' => EditRegistration::class,
                            'scope' => 'participants',
                        ])->key('wizard-members'),
                    ]),
                Step::make('Pendamping')
                    ->key('pendamping')
                    ->schema([
                        Livewire::make(MembersRelationManager::class, fn (Registration $record): array => [
                            'ownerRecord' => $record,
                            'pageClass' => EditRegistration::class,
                            'scope' => 'advisor',
                        ])->key('wizard-advisor'),
                    ]),
                Step::make('Finalisasi')
                    ->key('finalisasi')
                    ->schema([
                        View::make('filament.participant.resources.registration-resource.pages.wizard-documents'),
                        Section::make('Video Audisi Band')
                            ->description('Pilih salah satu metode pengiriman video audisi tim.')
                            ->visible(fn (Registration $record): bool => $record->competition->event?->year === 2027 && $record->competition->slug === 'plai-sonic')
                            ->extraAlpineAttributes(fn (Registration $record): array => [
                                'x-data' => "{ sonicMethod: '".(filled($record->audition_drive_url) && ! $record->documents()->whereHas('requirement', fn (Builder $q): Builder => $q->where('name', 'Video Audisi Band'))->where('upload_status', 'uploaded')->exists() ? 'drive' : 'upload')."' }",
                            ])
                            ->schema([
                                View::make('filament.participant.resources.registration-resource.pages.sonic-method-switcher'),
                                TextInput::make('auditionDriveUrl')
                                    ->label('Tautan video audisi Google Drive')
                                    ->placeholder('https://drive.google.com/file/d/...')
                                    ->url()
                                    ->maxLength(2048)
                                    ->helperText('Berikan akses kepada panitia yang berwenang. Tautan akan diperiksa secara manual.')
                                    ->extraFieldWrapperAttributes([
                                        'x-show' => "sonicMethod === 'drive'",
                                        'x-cloak' => true,
                                    ]),
                            ])
                            ->columnSpanFull(),
                        View::make('filament.participant.resources.registration-resource.pages.wizard-finalization'),
                    ]),
            ])
                ->persistStepInQueryString()
                ->previousAction(fn (Action $action): Action => $action->label('Sebelumnya')->color('gray')->outlined())
                ->nextAction(fn (Action $action): Action => $action->label('Berikutnya')->color('primary'))
                ->cancelAction(new HtmlString(Blade::render('<x-filament::button type="button" color="gray" outlined="true" wire:click="cancelWizard">Kembali</x-filament::button>')))
                ->submitAction(new HtmlString(Blade::render('<x-filament::button type="button" color="primary" wire:click="mountAction(\'openSubmitReview\')" wire:loading.attr="disabled">Tinjau dan kirim</x-filament::button>')))
                ->columnSpanFull(),
        ]);
    }

    public static function infolist(Schema $schema): Schema
    {
        return $schema->components([
            Tabs::make('Detail pendaftaran')->tabs([
                Tab::make('Ringkasan')->schema([
                    TextEntry::make('withdrawal_request')->label('Permintaan pengunduran diri')
                        ->state('Menunggu pemeriksaan panitia')
                        ->visible(fn (Registration $record): bool => DB::table('participant_withdrawal_requests')
                            ->where('registration_id', $record->id)->whereNull('completed_at')->exists()),
                    TextEntry::make('registration_code')->label('Nomor registrasi')->copyable(),
                    TextEntry::make('school_name')->label('Sekolah'),
                    TextEntry::make('participant_count')->label('Jumlah peserta')->state(fn (Registration $record): int => $record->members->filter(fn ($member) => $member->member_role !== MemberRole::Advisor)->count()),
                    TextEntry::make('advisor_name')->label('Guru pendamping')->state(fn (Registration $record): ?string => $record->members->firstWhere('member_role', MemberRole::Advisor)?->full_name)->placeholder('Belum diisi'),
                    TextEntry::make('review_notes')->label('Arahan revisi')
                        ->visible(fn (Registration $record): bool => $record->status === RegistrationStatus::RevisionRequired),
                ])->columns(2),
                Tab::make('Anggota Tim')->schema([
                    RepeatableEntry::make('participants')->label('Ketua, anggota, dan cadangan')->state(fn (Registration $record) => $record->members->filter(fn ($member) => $member->member_role !== MemberRole::Advisor))->schema([
                        ImageEntry::make('photo')->label('Pas foto')->state(function ($record): ?string {
                            $photo = $record->documents()->whereHas('requirement', fn (Builder $query) => $query->whereIn('name', ['Pas Foto Peserta', 'Pas Foto Cadangan']))
                                ->where('upload_status', 'uploaded')->where('security_status', 'clean')->latest('id')->first();

                            return $photo === null || ! str_starts_with($photo->mime_type, 'image/') ? null
                                : route('participant.registrations.documents.preview', [$record->registration_id, $photo->id]);
                        })->visible(fn ($record): bool => $record->member_role !== MemberRole::Advisor)->height(88)->width(88),
                        TextEntry::make('full_name')->label('Nama'),
                        TextEntry::make('member_role')->label('Peran')->formatStateUsing(fn ($state): string => match ($state) {
                            MemberRole::Leader => 'Ketua Tim',
                            MemberRole::Member => 'Anggota',
                            MemberRole::Substitute => 'Cadangan',
                            MemberRole::Advisor => 'Guru Pendamping',
                            default => 'Peserta',
                        }),
                        TextEntry::make('school_name')->label('Sekolah'),
                        TextEntry::make('document_completeness')->label('Dokumen individu')->state(function ($record): string {
                            if ($record->member_role === MemberRole::Advisor) {
                                return 'Tidak diwajibkan';
                            }
                            $required = $record->member_role === MemberRole::Substitute
                                ? ['Pas Foto Cadangan', 'Kartu Pelajar Cadangan'] : ['Pas Foto Peserta', 'Kartu Pelajar Peserta'];
                            $count = $record->documents()->whereHas('requirement', fn (Builder $query) => $query->whereIn('name', $required))
                                ->where('upload_status', 'uploaded')->where('security_status', 'clean')->distinct('competition_requirement_id')->count('competition_requirement_id');

                            return $count === 2 ? 'Terunggah 2/2' : "Belum lengkap ({$count}/2)";
                        })->badge()->color(fn (string $state): string => $state === 'Terunggah 2/2' ? 'success' : 'warning'),
                        TextEntry::make('game_id')->label('User ID game')->visible(fn ($record): bool => $record->registration->competition->slug === 'plai-clash'),
                        TextEntry::make('game_server_id')->label('Zone ID game')->visible(fn ($record): bool => $record->registration->competition->slug === 'plai-clash'),
                    ])->columns(2),
                    RepeatableEntry::make('advisors')->label('Guru pendamping')->state(fn (Registration $record) => $record->members->filter(fn ($member) => $member->member_role === MemberRole::Advisor))->schema([
                        TextEntry::make('full_name')->label('Nama'),
                        TextEntry::make('school_name')->label('Sekolah'),
                    ])->columns(2),
                ]),
                Tab::make('Dokumen')->schema([
                    RepeatableEntry::make('team_documents')->label('Dokumen tim')->state(fn (Registration $record) => $record->documents->whereNull('registration_member_id'))->schema(self::documentEntries())->columns(2),
                    RepeatableEntry::make('participant_documents')->label('Dokumen individual peserta')->state(fn (Registration $record) => $record->documents->whereNotNull('registration_member_id'))->schema(self::documentEntries())->columns(2),
                ]),
                Tab::make('Riwayat')->schema([
                    RepeatableEntry::make('statusHistory')->label('Perjalanan pendaftaran')->state(fn (Registration $record) => $record->statusHistory->sortBy('created_at'))->extraAttributes(['class' => 'collectiva-status-history'])->schema([
                        TextEntry::make('to_status')->label('Status')->formatStateUsing(fn (string $state): string => RegistrationStatus::tryFrom($state)?->getLabel() ?? 'Diperbarui')->badge(),
                        TextEntry::make('created_at')->label('Waktu')->dateTime('d M Y H:i', 'Asia/Jakarta'),
                        TextEntry::make('participant_visible_note')->label('Keterangan')->placeholder('Tidak ada keterangan tambahan'),
                    ])->columns(2),
                ]),
            ])->columnSpanFull(),
        ]);
    }

    public static function table(Table $table): Table
    {
        return $table
            ->emptyStateHeading('Belum ada pendaftaran')
            ->emptyStateDescription('Pilih kompetisi untuk memulai. Pendaftaran baru hanya dapat dibuat saat periode dan persyaratannya sudah siap.')
            ->emptyStateActions([
                Action::make('chooseCompetition')->label('Pilih Kompetisi')->url(ChooseCompetition::getUrl()),
            ])
            ->columns([
                TextColumn::make('competition.name')->label('Kompetisi'),
                TextColumn::make('team_name')->label('Tim')->placeholder('—'),
                TextColumn::make('registration_code')->label('Nomor pendaftaran')->copyable(),
                TextColumn::make('created_at')->label('Tanggal daftar')->dateTime('d M Y H:i', 'Asia/Jakarta'),
                TextColumn::make('status')->label('Status')->badge(),
                TextColumn::make('next_action')->label('Langkah berikutnya')->state(fn (Registration $record): string => match ($record->status) {
                    RegistrationStatus::Draft => 'Lengkapi draf',
                    RegistrationStatus::RevisionRequired => 'Tinjau arahan revisi',
                    RegistrationStatus::Submitted => 'Tunggu peninjauan',
                    RegistrationStatus::Approved => 'Simpan nomor pendaftaran',
                    RegistrationStatus::Rejected => 'Hubungi panitia bila perlu',
                    RegistrationStatus::Withdrawn => 'Tidak ada tindakan',
                })->wrap(),
            ])
            ->recordActions([
                Action::make('view')->label('Lihat Detail')->url(fn (Registration $record): string => static::getUrl('view', ['record' => $record])),
            ])
            ->recordUrl(fn (Registration $record): string => static::getUrl('view', ['record' => $record]));
    }

    public static function getPages(): array
    {
        return [
            'index' => ListRegistrations::route('/'),
            'view' => ViewRegistration::route('/{record}'),
            'edit' => EditRegistration::route('/{record}/edit'),
            'documents' => ManageDocuments::route('/{record}/documents'),
        ];
    }

    public static function getRelations(): array
    {
        return [MembersRelationManager::class];
    }

    /** @return array<string, string> */
    private static function schoolLevelOptions(Registration $registration): array
    {
        $levels = $registration->competition->getAttribute('eligible_school_levels');
        if (! is_array($levels)) {
            return [];
        }

        $options = [];
        foreach ($levels as $level) {
            if (is_string($level) && ($registration->competition->event?->slug !== 'plai-collectiva-2027' || in_array($level, ['sma', 'smk', 'ma'], true))) {
                $options[$level] = strtoupper($level);
            }
        }

        return $options;
    }

    /** @return array<int, mixed> */
    private static function documentEntries(): array
    {
        return [
            TextEntry::make('requirement.name')->label('Persyaratan'),
            TextEntry::make('member.full_name')->label('Pemilik')->placeholder('Dokumen tim'),
            TextEntry::make('original_filename')->label('Nama file'),
            TextEntry::make('upload_status')->label('Unggahan')->formatStateUsing(fn (?string $state): string => match ($state) {
                'uploaded' => 'Terunggah', 'removed' => 'Dihapus', default => 'Belum tersedia',
            }),
            TextEntry::make('security_status')->label('Keamanan')->badge()->formatStateUsing(fn (?string $state): string => DocumentStatusLabel::security($state)),
            TextEntry::make('review_status')->label('Peninjauan')->badge()->formatStateUsing(fn (?string $state): string => DocumentStatusLabel::review($state)),
            TextEntry::make('review_notes')->label('Catatan peninjauan')->visible(fn ($record): bool => filled($record->review_notes)),
            TextEntry::make('preview')->label('Akses privat')->state(fn ($record): ?string => $record->security_status === 'clean' && $record->upload_status === 'uploaded' ? 'Pratinjau dokumen' : null)
                ->url(fn ($record): ?string => $record->security_status === 'clean' && $record->upload_status === 'uploaded'
                    ? route('participant.registrations.documents.preview', [$record->registration_id, $record->id]) : null)->openUrlInNewTab(),
            TextEntry::make('download')->label('Unduh privat')->state(fn ($record): ?string => $record->security_status === 'clean' && $record->upload_status === 'uploaded' ? 'Unduh dokumen' : null)
                ->url(fn ($record): ?string => $record->security_status === 'clean' && $record->upload_status === 'uploaded'
                    ? route('participant.registrations.documents.download', [$record->registration_id, $record->id]) : null),
        ];
    }
}
