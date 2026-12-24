<?php

namespace App\Filament\Admin\Resources;

use App\Actions\Registrations\VerifySchoolConsent;
use App\Enums\MemberRole;
use App\Enums\RegistrationStatus;
use App\Filament\Admin\Resources\RegistrationResource\Pages\ListRegistrations;
use App\Filament\Admin\Resources\RegistrationResource\Pages\ViewRegistration;
use App\Filament\Admin\Resources\RegistrationResource\RelationManagers\DocumentsRelationManager;
use App\Models\Competition;
use App\Models\Event;
use App\Models\Registration;
use App\Models\RegistrationMember;
use App\Services\RegistrationDuplicateIndicator;
use App\Support\DocumentStatusLabel;
use Filament\Infolists\Components\RepeatableEntry;
use Filament\Infolists\Components\TextEntry;
use Filament\Resources\Resource;
use Filament\Schemas\Components\Section;
use Filament\Schemas\Schema;
use Filament\Support\Icons\Heroicon;
use Filament\Tables\Columns\TextColumn;
use Filament\Tables\Filters\Filter;
use Filament\Tables\Filters\SelectFilter;
use Filament\Tables\Table;
use Illuminate\Support\Facades\DB;
use UnitEnum;

class RegistrationResource extends Resource
{
    protected static ?string $model = Registration::class;

    protected static ?string $navigationLabel = 'Pendaftaran';

    protected static ?string $modelLabel = 'Pendaftaran';

    protected static ?string $pluralModelLabel = 'Pendaftaran';

    protected static string|UnitEnum|null $navigationGroup = 'WORKSPACE';

    protected static ?int $navigationSort = 2;

    protected static string|\BackedEnum|null $navigationIcon = Heroicon::OutlinedClipboardDocumentList;

    public static function infolist(Schema $schema): Schema
    {
        return $schema->components([
            Section::make('Pendaftaran')->schema([
                TextEntry::make('registration_code')->label('Nomor registrasi'),
                TextEntry::make('team_name')->label('Tim'),
                TextEntry::make('competition.name')->label('Kompetisi'),
                TextEntry::make('status')->label('Status')->badge(),
                TextEntry::make('school_name')->label('Sekolah'),
                TextEntry::make('province')->label('Provinsi'),
                TextEntry::make('regency_city')->label('Kabupaten atau kota'),
                TextEntry::make('school_address')->label('Alamat sekolah'),
                TextEntry::make('audition_drive_url')->label('Tautan video audisi')->placeholder('Tidak ada'),
                TextEntry::make('audition_drive_reviewed_at')->label('Tautan video diverifikasi')->dateTime('d M Y H:i', 'Asia/Jakarta')->placeholder('Belum diverifikasi'),
                TextEntry::make('participation_agreed_at')->label('Persetujuan mengikuti perlombaan')->dateTime('d M Y H:i', 'Asia/Jakarta')->placeholder('Belum diberikan'),
                TextEntry::make('contact_email')->label('Email kontak'),
                TextEntry::make('submitted_at')->label('Dikirim')->dateTime('d M Y H:i', 'Asia/Jakarta'),
                TextEntry::make('review_notes')->label('Catatan peninjauan'),
                TextEntry::make('possible_duplicates')->label('Indikasi duplikasi siswa')
                    ->state(function (Registration $record): string {
                        $names = $record->members
                            ->filter(fn (RegistrationMember $member): bool => app(RegistrationDuplicateIndicator::class)
                                ->hasPossibleDuplicate($member, $record->competition->event_id))
                            ->pluck('full_name')
                            ->implode(', ');

                        return $names === '' ? 'Tidak terindikasi' : $names;
                    }),
            ])->columns(2),
            Section::make('Anggota dan guru pendamping')->schema([
                RepeatableEntry::make('members')->label('Anggota')->schema([
                    TextEntry::make('full_name')->label('Nama'),
                    TextEntry::make('member_role')->label('Peran'),
                    TextEntry::make('school_name')->label('Sekolah'),
                    TextEntry::make('nisn')->label('NISN')->visible(fn (RegistrationMember $record): bool => $record->member_role !== MemberRole::Advisor),
                    TextEntry::make('nip')->label('NIP')->visible(fn (RegistrationMember $record): bool => $record->member_role === MemberRole::Advisor),
                    TextEntry::make('game_id')->label('Game ID'),
                    TextEntry::make('game_server_id')->label('Zone ID'),
                    TextEntry::make('game_nickname')->label('Nickname Mobile Legends'),
                    TextEntry::make('advisor_school_status')->label('Status sekolah guru'),
                    TextEntry::make('advisor_phone')->label('WhatsApp guru'),
                ])->columns(2),
            ]),
            Section::make('Guru pendamping dan delegasi')->schema([
                TextEntry::make('advisor_name')->label('Guru pendamping')
                    ->state(fn (Registration $record): string => $record->members
                        ->first(fn (RegistrationMember $member): bool => $member->member_role === MemberRole::Advisor)->full_name ?? 'Belum diisi'),
                TextEntry::make('school_delegation')->label('Surat Delegasi Sekolah')
                    ->state(fn (Registration $record): string => $record->documents
                        ->first(fn ($document): bool => $document->requirement?->name === 'Surat Delegasi Sekolah' && $document->upload_status === 'uploaded')->original_filename ?? 'Belum diunggah'),
                TextEntry::make('school_consent_verification')->label('Persetujuan melalui sekolah')
                    ->state(fn (Registration $record): string => app(VerifySchoolConsent::class)->isCurrentVerified($record) ? 'Terverifikasi' : 'Belum terverifikasi'),
            ])->columns(2),
            Section::make('Dokumen')->schema([
                RepeatableEntry::make('documents')->label('Persyaratan')->schema([
                    TextEntry::make('requirement.name')->label('Persyaratan'),
                    TextEntry::make('member.full_name')->label('Pemilik')->placeholder('Tim'),
                    TextEntry::make('original_filename')->label('Nama file'),
                    TextEntry::make('security_status')->label('Keamanan')->badge()->formatStateUsing(fn (?string $state): string => DocumentStatusLabel::security($state)),
                    TextEntry::make('review_status')->label('Peninjauan')->badge()->formatStateUsing(fn (?string $state): string => DocumentStatusLabel::review($state)),
                ])->columns(2),
            ]),
            Section::make('Riwayat status')->schema([
                RepeatableEntry::make('statusHistory')->label('Perubahan')->schema([
                    TextEntry::make('from_status')->label('Sebelum'),
                    TextEntry::make('to_status')->label('Sesudah'),
                    TextEntry::make('actor.name')->label('Pelaksana'),
                    TextEntry::make('created_at')->label('Waktu')->dateTime('d M Y H:i', 'Asia/Jakarta'),
                ])->columns(2),
            ]),
            Section::make('Aktivitas admin')->schema([
                RepeatableEntry::make('adminAudits')->label('Audit')->schema([
                    TextEntry::make('action')->label('Tindakan'),
                    TextEntry::make('user.name')->label('Admin'),
                    TextEntry::make('created_at')->label('Waktu')->dateTime('d M Y H:i', 'Asia/Jakarta'),
                ])->columns(3),
            ]),
        ]);
    }

    public static function table(Table $table): Table
    {
        return $table
            ->columns([
                TextColumn::make('registration_code')->label('Nomor')->searchable(),
                TextColumn::make('team_name')->label('Tim')->searchable(),
                TextColumn::make('competition.name')->label('Kompetisi'),
                TextColumn::make('school_name')->label('Sekolah')->searchable(),
                TextColumn::make('status')->label('Status')->badge(),
                TextColumn::make('withdrawal_request')->label('Pengunduran diri')->state(fn (Registration $record): string => DB::table('participant_withdrawal_requests')
                    ->where('registration_id', $record->id)->whereNull('completed_at')->exists() ? 'Menunggu pemeriksaan' : '—'),
                TextColumn::make('submitted_at')->label('Dikirim')->dateTime('d M Y H:i', 'Asia/Jakarta'),
            ])
            ->filters([
                Filter::make('pending_withdrawal')->label('Permintaan pengunduran diri')
                    ->query(fn ($query) => $query->whereExists(fn ($subquery) => $subquery->selectRaw('1')
                        ->from('participant_withdrawal_requests')->whereColumn('registration_id', 'registrations.id')->whereNull('completed_at'))),
                SelectFilter::make('edition')->label('Edisi')->options(fn (): array => Event::query()->orderByDesc('year')->pluck('name', 'id')->all())
                    ->query(fn ($query, array $data) => $query->when($data['value'] ?? null, fn ($query, $eventId) => $query->whereHas('competition', fn ($competition) => $competition->where('event_id', $eventId)))),
                SelectFilter::make('competition_id')->label('Kompetisi')->options(fn (): array => Competition::query()->with('event')->orderByDesc('event_id')->get()->mapWithKeys(fn (Competition $competition): array => [$competition->id => $competition->event->year.' · '.$competition->name])->all()),
                SelectFilter::make('province')->label('Provinsi')->options(fn (): array => Registration::query()
                    ->whereNotNull('province')->distinct()->orderBy('province')->pluck('province', 'province')->all())->searchable(),
                SelectFilter::make('regency_city')->label('Kabupaten atau kota')->options(fn (): array => Registration::query()
                    ->whereNotNull('regency_city')->distinct()->orderBy('regency_city')->pluck('regency_city', 'regency_city')->all())->searchable(),
                SelectFilter::make('school_name')->label('Sekolah')->options(fn (): array => Registration::query()
                    ->whereNotNull('school_name')->distinct()->orderBy('school_name')->pluck('school_name', 'school_name')->all())->searchable(),
                SelectFilter::make('status')->label('Status')->options(collect(RegistrationStatus::cases())
                    ->mapWithKeys(fn (RegistrationStatus $status): array => [$status->value => $status->getLabel()])->all()),
            ])
            ->emptyStateHeading('Belum ada pendaftaran')
            ->emptyStateDescription('Pendaftaran akan muncul di sini setelah peserta memulai alur yang tersedia.')
            ->recordUrl(fn (Registration $record): string => static::getUrl('view', ['record' => $record]));
    }

    public static function getPages(): array
    {
        return [
            'index' => ListRegistrations::route('/'),
            'view' => ViewRegistration::route('/{record}'),
        ];
    }

    public static function getRelations(): array
    {
        return [DocumentsRelationManager::class];
    }
}
