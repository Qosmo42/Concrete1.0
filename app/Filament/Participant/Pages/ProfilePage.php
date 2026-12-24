<?php

namespace App\Filament\Participant\Pages;

use App\Actions\Account\UpdateProfile;
use App\Enums\MemberRole;
use App\Enums\UserRole;
use App\Models\Registration;
use App\Models\RegistrationDocument;
use App\Models\User;
use App\Support\ParticipantPortalContent;
use BackedEnum;
use Filament\Actions\Action;
use Filament\Forms\Components\TextInput;
use Filament\Infolists\Components\TextEntry;
use Filament\Notifications\Notification;
use Filament\Pages\Page;
use Filament\Schemas\Components\Section;
use Filament\Schemas\Components\Tabs;
use Filament\Schemas\Components\Tabs\Tab;
use Filament\Schemas\Schema;
use Filament\Support\Components\Attributes\Unexposed;
use Filament\Support\Enums\Alignment;
use Filament\Support\Enums\Width;
use Filament\Support\Icons\Heroicon;
use Illuminate\Contracts\View\View;
use UnitEnum;

class ProfilePage extends Page
{
    protected static ?string $slug = 'profile';

    protected static ?string $title = 'Profil Saya';

    protected static ?string $navigationLabel = 'Profil Saya';

    protected static string|BackedEnum|null $navigationIcon = Heroicon::OutlinedUserCircle;

    protected static string|UnitEnum|null $navigationGroup = 'AKUN SAYA';

    protected static ?int $navigationSort = 1;

    protected string $view = 'filament.participant.pages.profile';

    public static function canAccess(): bool
    {
        return auth()->user()?->hasRole(UserRole::Participant) === true;
    }

    protected function getViewData(): array
    {
        $content = app(ParticipantPortalContent::class);
        $registration = $content->registration($content->event());

        $photo = $registration?->documents->sortByDesc('id')->first(fn (RegistrationDocument $document): bool => $document->member?->member_role === MemberRole::Leader
            && $document->requirement?->name === 'Pas Foto Peserta'
            && $document->upload_status === 'uploaded'
        );

        return [
            'registration' => $registration,
            'photoDocument' => $photo,
            'photoUrl' => $photo?->security_status === 'clean' && str_starts_with($photo->mime_type, 'image/')
                ? route('participant.registrations.documents.preview', [$registration, $photo, 'v' => $photo->sha256 ? substr($photo->sha256, 0, 12) : null])
                : null,
        ];
    }

    public function editProfileAction(): Action
    {
        return Action::make('editProfile')
            ->label('Ubah profil')
            ->icon(Heroicon::OutlinedPencilSquare)
            ->modalWidth(Width::Large)
            ->modalContent(fn (): View => view('filament.participant.pages.profile-photo-editor', $this->getViewData()))
            ->modalSubmitActionLabel('Simpan perubahan')
            ->modalFooterActionsAlignment(Alignment::End)
            ->extraModalWindowAttributes(['class' => 'collectiva-profile-editor'])
            ->schema([
                TextInput::make('name')->label('Nama lengkap')->autocomplete('name')->required()->maxLength(255),
                TextInput::make('email')->label('Alamat email')->autocomplete('email')->email()->required()->maxLength(255)
                    ->helperText('Jika alamat email berubah, kamu perlu memverifikasi alamat yang baru.'),
            ])
            ->fillForm(fn (): array => $this->user()->only(['name', 'email']))
            ->rateLimit(6)
            ->action(function (array $data): void {
                $emailChanged = app(UpdateProfile::class)->handle($this->user(), $data);
                Notification::make()->title('Profil tersimpan')->success()->send();
                if ($emailChanged) {
                    $this->redirect(route('verification.notice'));
                }
            });
    }

    public function profile(Schema $schema): Schema
    {
        return $schema->record($this->user())->components([
            Tabs::make('Informasi profil')->tabs([
                Tab::make('Identitas Diri')->icon(Heroicon::OutlinedUserCircle)->schema([
                    Section::make('Informasi peserta')->schema([
                        TextEntry::make('name')->label('Nama lengkap'),
                        TextEntry::make('created_at')->label('Bergabung')->date('d F Y', 'Asia/Jakarta'),
                    ])->columns(2),
                ]),
                Tab::make('Kontak')->icon(Heroicon::OutlinedEnvelope)->schema([
                    Section::make('Kontak akun')->schema([
                        TextEntry::make('email')->label('Alamat email')->copyable(),
                        TextEntry::make('email_verified_at')->label('Verifikasi email')
                            ->state(fn (): string => $this->user()->hasVerifiedEmail() ? 'Terverifikasi' : 'Belum terverifikasi')
                            ->badge()->color(fn (): string => $this->user()->hasVerifiedEmail() ? 'success' : 'warning'),
                    ])->columns(2),
                ]),
                Tab::make('Institusi')->icon(Heroicon::OutlinedAcademicCap)->schema([
                    Section::make('Informasi sekolah')->schema([
                        TextEntry::make('school_name')->label('Sekolah')->state(fn (): ?string => $this->getViewData()['registration']?->school_name)->placeholder('Belum diisi pada pendaftaran'),
                        TextEntry::make('registrations_count')->label('Jumlah pendaftaran')->state(fn (): int => $this->registrationCount()),
                    ])->columns(2),
                ]),
            ])->columnSpanFull(),
        ]);
    }

    #[Unexposed]
    public function user(): User
    {
        $user = auth()->user();
        abort_unless($user instanceof User && $user->hasRole(UserRole::Participant), 403);

        return $user;
    }

    #[Unexposed]
    public function registrationCount(): int
    {
        return Registration::query()->where('user_id', $this->user()->id)->retentionAccessible()->count();
    }
}
