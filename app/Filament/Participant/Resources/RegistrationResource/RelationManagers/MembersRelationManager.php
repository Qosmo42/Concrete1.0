<?php

namespace App\Filament\Participant\Resources\RegistrationResource\RelationManagers;

use App\Actions\Registrations\ManageRegistrationMember;
use App\Enums\MemberRole;
use App\Enums\RegistrationType;
use App\Models\Registration;
use App\Models\RegistrationMember;
use Filament\Actions\Action;
use Filament\Forms\Components\Hidden;
use Filament\Forms\Components\Repeater;
use Filament\Forms\Components\Select;
use Filament\Forms\Components\TagsInput;
use Filament\Forms\Components\TextInput;
use Filament\Notifications\Notification;
use Filament\Resources\RelationManagers\RelationManager;
use Filament\Schemas\Components\Utilities\Get;
use Filament\Schemas\Schema;
use Filament\Tables\Columns\Layout\Stack;
use Filament\Tables\Columns\TextColumn;
use Filament\Tables\Columns\ViewColumn;
use Filament\Tables\Table;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\DB;

class MembersRelationManager extends RelationManager
{
    public string $scope = 'all';

    protected static string $relationship = 'members';

    protected static ?string $title = 'Anggota dan guru pendamping';

    public function mount(): void
    {
        abort_unless(auth()->user()?->can('view', $this->ownerRecord), 403);
        parent::mount();
    }

    public static function canViewForRecord(Model $ownerRecord, string $pageClass): bool
    {
        return $ownerRecord instanceof Registration && auth()->user()?->can('view', $ownerRecord) === true;
    }

    public function table(Table $table): Table
    {
        return $table
            ->modifyQueryUsing(function (Builder $query): Builder {
                return match ($this->scope) {
                    'participants' => $query
                        ->whereIn('member_role', [MemberRole::Member->value, MemberRole::Substitute->value])
                        ->with(['registration.competition.requirements', 'documents'])
                        ->orderByRaw("CASE WHEN member_role = 'substitute' THEN 1 ELSE 0 END, sort_order, id"),
                    'advisor' => $query
                        ->where('member_role', MemberRole::Advisor->value)
                        ->with(['registration.competition.requirements', 'documents']),
                    default => $query,
                };
            })
            ->heading(fn (): string => match ($this->scope) {
                'participants' => $this->registration()->competition->slug === 'plai-clash' ? 'Pemain inti dan cadangan' : 'Daftar anggota tim',
                'advisor' => 'Data guru pendamping',
                default => 'Anggota dan guru pendamping',
            })
            ->description(fn (): ?string => match ($this->scope) {
                'participants' => 'Tambahkan anggota sesuai ketentuan kompetisi, lalu unggah pas foto dan kartu pelajar pada masing-masing kartu.',
                'advisor' => 'Lengkapi identitas guru pendamping dari sekolah dan unggah pas foto guru pendamping.',
                default => null,
            })
            ->paginated(false)
            ->contentGrid(fn (): ?array => match ($this->scope) {
                'participants' => ['default' => 1, 'md' => 2],
                'advisor' => ['default' => 1],
                default => null,
            })
            ->columns(match ($this->scope) {
                'participants', 'advisor' => [
                    Stack::make([
                        ViewColumn::make('identity_card')->view($this->scope === 'advisor'
                            ? 'filament.participant.resources.registration-resource.pages.advisor-card'
                            : 'filament.participant.resources.registration-resource.pages.member-card'),
                    ]),
                ],
                default => [
                    TextColumn::make('full_name')->label('Nama'),
                    TextColumn::make('member_role')->label('Peran')->badge()->formatStateUsing(fn (MemberRole $state): string => match ($state) {
                        MemberRole::Leader => 'Ketua Tim',
                        MemberRole::Member => 'Anggota',
                        MemberRole::Substitute => 'Cadangan',
                        MemberRole::Advisor => 'Guru Pendamping',
                    }),
                    TextColumn::make('school_name')->label('Sekolah'),
                    TextColumn::make('game_id')->label('User ID game')->visible(fn (): bool => $this->registration()->competition->slug === 'plai-clash'),
                    TextColumn::make('game_server_id')->label('Zone ID game')->visible(fn (): bool => $this->registration()->competition->slug === 'plai-clash'),
                ],
            })
            ->emptyStateHeading(fn (): string => $this->scope === 'advisor' ? 'Belum ada guru pendamping' : 'Belum ada anggota tim')
            ->emptyStateDescription(fn (): string => $this->scope === 'advisor'
                ? 'Klik "Tambah guru pendamping" untuk melengkapi data pembimbing tim.'
                : 'Klik tombol tambah anggota di atas untuk melengkapi susunan tim.')
            ->headerActions([
                Action::make('addMultipleMembers')
                    ->label(fn (): string => $this->registration()->competition->slug === 'plai-clash' ? 'Tambah pemain inti' : 'Tambah anggota')
                    ->color('primary')
                    ->modalWidth('2xl')
                    ->schema([
                        Repeater::make('members')
                            ->label('Anggota tim')
                            ->schema($this->fields(true, MemberRole::Member))
                            ->columns(['default' => 1, 'md' => 2])
                            ->defaultItems(1)
                            ->minItems(1)
                            ->maxItems(fn (): int => max(0, (int) $this->registration()->competition->maximum_members
                                - $this->registration()->members()->whereIn('member_role', [MemberRole::Leader->value, MemberRole::Member->value])->count()))
                            ->addActionLabel('Tambah baris anggota'),
                    ])
                    ->authorize(fn (): bool => $this->canManage())
                    ->visible(fn (): bool => $this->scope === 'participants' && $this->canManage()
                        && $this->registration()->competition->maximum_members !== null
                        && $this->registration()->members()->whereIn('member_role', [MemberRole::Leader->value, MemberRole::Member->value])->count()
                            < $this->registration()->competition->maximum_members)
                    ->action(function (array $data): void {
                        DB::transaction(function () use ($data): void {
                            foreach ($data['members'] as $member) {
                                $member['memberRole'] = MemberRole::Member->value;
                                app(ManageRegistrationMember::class)->create(auth()->user(), $this->registration(), $member);
                            }
                        });
                        Notification::make()->title('Anggota tersimpan')->success()->send();
                    }),
                Action::make('addSubstitute')
                    ->label('Tambah pemain cadangan (opsional)')
                    ->color('gray')
                    ->outlined()
                    ->modalWidth('2xl')
                    ->schema(fn (Schema $schema): Schema => $schema->columns(['default' => 1, 'md' => 2])->components($this->fields(true, MemberRole::Substitute)))
                    ->authorize(fn (): bool => $this->canManage())
                    ->visible(fn (): bool => $this->scope === 'participants' && $this->canManage()
                        && $this->registration()->competition->slug === 'plai-clash'
                        && $this->registration()->members()->where('member_role', MemberRole::Substitute->value)->count()
                            < (int) $this->registration()->competition->substitute_limit)
                    ->action(function (array $data): void {
                        app(ManageRegistrationMember::class)->create(auth()->user(), $this->registration(), $data);
                        Notification::make()->title('Pemain cadangan tersimpan')->success()->send();
                    }),
                Action::make('addMember')
                    ->label(fn (): string => match ($this->scope) {
                        'participants' => 'Tambah anggota atau cadangan',
                        'advisor' => 'Tambah guru pendamping',
                        default => 'Tambah anggota atau guru',
                    })
                    ->color('primary')
                    ->modalWidth('2xl')
                    ->schema(fn (Schema $schema): Schema => $schema->columns(['default' => 1, 'md' => 2])->components($this->fields(true)))
                    ->authorize(fn (): bool => $this->canManage())
                    ->visible(fn (): bool => $this->scope !== 'participants' && $this->registration()->competition->registration_type === RegistrationType::Team && $this->canManage()
                        && ($this->scope !== 'advisor' || ! $this->registration()->members()->where('member_role', MemberRole::Advisor->value)->exists()))
                    ->action(function (array $data): void {
                        app(ManageRegistrationMember::class)->create(auth()->user(), $this->registration(), $data);
                        Notification::make()->title('Anggota tersimpan')->success()->send();
                    }),
            ])
            ->recordActions([
                Action::make('editMember')
                    ->label('Ubah')
                    ->color('gray')
                    ->outlined()
                    ->size('sm')
                    ->modalWidth('2xl')
                    ->schema(fn (Schema $schema): Schema => $schema->columns(['default' => 1, 'md' => 2])->components($this->fields(false)))
                    ->fillForm(fn (RegistrationMember $record): array => [
                        'fullName' => $record->full_name,
                        'nisn' => $record->nisn,
                        'nip' => $record->nip,
                        'schoolName' => $record->school_name,
                        'schoolLevel' => $record->school_level?->value,
                        'gameId' => $record->game_id,
                        'gameServerId' => $record->game_server_id,
                        'gameNickname' => $record->game_nickname,
                        'advisorSchoolStatus' => $record->advisor_school_status,
                        'advisorPhone' => $record->advisor_phone,
                        'instrumentRoles' => $record->instrument_roles ?? [],
                    ])
                    ->authorize(fn (RegistrationMember $record): bool => $this->canManage() && auth()->user()->can('update', $record))
                    ->action(function (RegistrationMember $record, array $data): void {
                        app(ManageRegistrationMember::class)->update(auth()->user(), $this->registration(), $record, $data);
                        Notification::make()->title('Data anggota diperbarui')->success()->send();
                    }),
                Action::make('deleteMember')
                    ->label('Hapus')
                    ->color('danger')
                    ->outlined()
                    ->size('sm')
                    ->requiresConfirmation()
                    ->authorize(fn (RegistrationMember $record): bool => $this->canManage() && auth()->user()->can('delete', $record))
                    ->action(function (RegistrationMember $record): void {
                        app(ManageRegistrationMember::class)->delete(auth()->user(), $this->registration(), $record);
                        Notification::make()->title('Anggota dihapus')->success()->send();
                    }),
            ]);
    }

    protected function afterActionCalled(Action $action): void
    {
        parent::afterActionCalled($action);

        if ($this->scope !== 'all') {
            $this->dispatch('wizard-roster-changed');
        }
    }

    /** @return array<int, mixed> */
    private function fields(bool $creating, ?MemberRole $forcedRole = null): array
    {
        $isParticipant = fn (Get $get, ?RegistrationMember $record = null): bool => $this->scope === 'participants'
            || ($this->scope === 'all' && ($creating
                ? $get('memberRole') !== MemberRole::Advisor->value
                : $record?->member_role !== MemberRole::Advisor));

        $isAdvisor = fn (Get $get, ?RegistrationMember $record = null): bool => $this->scope === 'advisor'
            || ($this->scope === 'all' && ($creating
                ? $get('memberRole') === MemberRole::Advisor->value
                : $record?->member_role === MemberRole::Advisor));

        $fields = [
            TextInput::make('fullName')
                ->label('Nama lengkap')
                ->required()
                ->maxLength(160),
            TextInput::make('nisn')
                ->label('NISN peserta')
                ->helperText('Diisi untuk ketua, anggota, atau cadangan.')
                ->maxLength(64)
                ->visible($isParticipant),
            TextInput::make('nip')
                ->label('NIP atau nomor identitas pegawai guru')
                ->helperText('Diisi sesuai prosedur atau surat tugas sekolah.')
                ->maxLength(64)
                ->visible($isAdvisor),
            TextInput::make('schoolName')
                ->label('Sekolah')
                ->maxLength(255),
            Select::make('schoolLevel')
                ->label('Jenjang sekolah')
                ->options(fn (): array => $this->schoolLevelOptions())
                ->visible($isParticipant),
            Select::make('advisorSchoolStatus')
                ->label('Status sekolah guru')
                ->options(['negeri' => 'Negeri', 'swasta' => 'Swasta'])
                ->visible($isAdvisor),
            TextInput::make('advisorPhone')
                ->label('WhatsApp guru')
                ->maxLength(32)
                ->visible($isAdvisor),
            TextInput::make('gameId')
                ->label('User ID game')
                ->maxLength(100)
                ->visible(fn (Get $get, ?RegistrationMember $record = null): bool => $isParticipant($get, $record)
                    && ($this->registration()->competition->game_id_required || $this->registration()->competition->slug === 'plai-clash')),
            TextInput::make('gameServerId')
                ->label('Zone ID game')
                ->maxLength(100)
                ->visible(fn (Get $get, ?RegistrationMember $record = null): bool => $isParticipant($get, $record)
                    && ($this->registration()->competition->server_zone_id_required === true || $this->registration()->competition->slug === 'plai-clash')),
            TextInput::make('gameNickname')
                ->label('Nickname Mobile Legends')
                ->maxLength(100)
                ->columnSpanFull()
                ->visible(fn (Get $get, ?RegistrationMember $record = null): bool => $isParticipant($get, $record)
                    && $this->registration()->competition->slug === 'plai-clash'),
            TagsInput::make('instrumentRoles')
                ->label('Instrumen atau peran')
                ->columnSpanFull()
                ->visible(fn (Get $get, ?RegistrationMember $record = null): bool => $isParticipant($get, $record)
                    && $this->registration()->competition->instrument_roles_required),
        ];

        if ($creating) {
            if ($this->scope === 'advisor' || $forcedRole !== null) {
                array_unshift($fields, Hidden::make('memberRole')->default(($forcedRole ?? MemberRole::Advisor)->value));
            } else {
                $roles = [
                    MemberRole::Member->value => 'Anggota',
                    MemberRole::Substitute->value => 'Cadangan',
                ];
                if ($this->scope === 'all') {
                    $roles[MemberRole::Advisor->value] = 'Guru pendamping';
                }
                array_unshift($fields, Select::make('memberRole')
                    ->label('Peran')
                    ->options($roles)
                    ->live()
                    ->helperText('Pilih peran sesuai susunan tim. Ketua diisi pada langkah identitas.')
                    ->columnSpanFull()
                    ->required());
            }
        }

        return $fields;
    }

    private function registration(): Registration
    {
        abort_unless($this->ownerRecord instanceof Registration, 404);

        return $this->ownerRecord;
    }

    private function canManage(): bool
    {
        return auth()->user()?->can('update', $this->registration()) === true;
    }

    /** @return array<string, string> */
    private function schoolLevelOptions(): array
    {
        $levels = $this->registration()->competition->getAttribute('eligible_school_levels');
        if (! is_array($levels)) {
            return [];
        }

        return collect($levels)
            ->filter(fn (string $level): bool => $this->registration()->competition->event?->slug !== 'plai-collectiva-2027' || in_array($level, ['sma', 'smk', 'ma'], true))
            ->mapWithKeys(fn (string $level): array => [$level => strtoupper($level)])->all();
    }
}
