<?php

namespace App\Filament\Participant\Resources\RegistrationResource\Pages;

use App\Actions\Registrations\SaveRegistrationIdentity;
use App\Actions\Registrations\SubmitRegistration;
use App\Filament\Participant\Resources\RegistrationResource;
use App\Models\Registration;
use App\Models\User;
use Filament\Actions\Action;
use Filament\Forms\Components\Checkbox;
use Filament\Notifications\Notification;
use Filament\Resources\Pages\EditRecord;
use Filament\Schemas\Components\Group;
use Filament\Schemas\Components\View;
use Filament\Schemas\Schema;
use Filament\Support\Enums\Width;
use Illuminate\Contracts\Support\Htmlable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\ValidationException;

class EditRegistration extends EditRecord
{
    protected static string $resource = RegistrationResource::class;

    protected Width|string|null $maxContentWidth = Width::Full;

    public function getTitle(): string|Htmlable
    {
        return 'Lengkapi Pendaftaran';
    }

    public function getSubheading(): string|Htmlable|null
    {
        return 'Lengkapi identitas tim, susunan anggota, guru pendamping, dan berkas persyaratan sebelum dikirim.';
    }

    public function getBreadcrumb(): string
    {
        return 'Lengkapi Pendaftaran';
    }

    public function content(Schema $schema): Schema
    {
        return $schema->components([
            Group::make([
                View::make('filament.participant.resources.registration-resource.pages.wizard-header'),
                $this->getFormContentComponent(),
            ])->extraAttributes([
                'class' => 'collectiva-wizard-page',
                'x-on:wizard-roster-changed' => '$wire.$refresh()',
                'x-on:registration-documents-changed' => '$wire.$refresh()',
            ]),
        ]);
    }

    public function getRelationManagers(): array
    {
        return [];
    }

    protected function getHeaderActions(): array
    {
        return [];
    }

    protected function getFormActions(): array
    {
        return [
            Action::make('saveIncompleteDraft')
                ->label('Simpan draf')
                ->color('gray')
                ->outlined()
                ->extraAttributes(['class' => 'collectiva-wizard-draft-btn'])
                ->action('saveIncompleteDraft'),
        ];
    }

    public function saveIncompleteDraft(): void
    {
        $user = auth()->user();
        abort_unless($user instanceof User, 403);
        app(SaveRegistrationIdentity::class)->handle($user, $this->registration(), $this->data ?? [], allowIncomplete: true);
        Notification::make()->title('Draf disimpan')->success()->send();
    }

    public function cancelWizard(): void
    {
        $this->redirect(RegistrationResource::getUrl('view', ['record' => $this->registration()]));
    }

    public function openSubmitReviewAction(): Action
    {
        return Action::make('openSubmitReview')
            ->label('Tinjau dan kirim')
            ->color('primary')
            ->authorize(fn (): bool => auth()->user()?->can('submit', $this->registration()) === true)
            ->schema([
                Checkbox::make('competitionAgreement')
                    ->label('Saya menyetujui ketentuan mengikuti perlombaan.')
                    ->default(false)
                    ->accepted()
                    ->visible(fn (): bool => $this->registration()->competition->event?->slug === 'plai-collectiva-2027'),
            ])
            ->requiresConfirmation()
            ->modalHeading('Kirim pendaftaran untuk verifikasi?')
            ->modalDescription('Pastikan seluruh identitas tim, anggota, guru pendamping, dan berkas persyaratan telah sesuai sebelum mengirim.')
            ->modalSubmitActionLabel('Kirim pendaftaran')
            ->action(fn (array $data) => $this->submitWizard($data));
    }

    protected function mutateFormDataBeforeFill(array $data): array
    {
        $registration = $this->registration();
        $leader = $registration->members()->where('member_role', 'leader')->first();

        return [
            'teamName' => $registration->team_name,
            'contactPhone' => $registration->contact_phone,
            'schoolName' => $registration->school_name,
            'province' => $registration->province,
            'regencyCity' => $registration->regency_city,
            'provinceCode' => $registration->province_code,
            'regencyCode' => $registration->regency_code,
            'schoolAddress' => $registration->school_address,
            'auditionDriveUrl' => $registration->audition_drive_url,
            'leader' => [
                'fullName' => $leader?->full_name,
                'nisn' => $leader?->nisn,
                'schoolName' => $leader?->school_name,
                'schoolLevel' => $leader?->school_level?->value,
                'gameId' => $leader?->game_id,
                'gameServerId' => $leader?->game_server_id,
                'gameNickname' => $leader?->game_nickname,
                'instrumentRoles' => $leader->instrument_roles ?? [],
            ],
        ];
    }

    protected function handleRecordUpdate(Model $record, array $data): Model
    {
        abort_unless($record instanceof Registration, 404);
        $user = auth()->user();
        abort_unless($user instanceof User, 403);

        return app(SaveRegistrationIdentity::class)->handle($user, $record, $data);
    }

    public function persistIdentityDraft(): void
    {
        $user = auth()->user();
        abort_unless($user instanceof User, 403);
        app(SaveRegistrationIdentity::class)->handle($user, $this->registration(), $this->data ?? []);
    }

    /** @param array<string, mixed> $data */
    public function submitWizard(array $data): void
    {
        $registration = $this->registration();
        Gate::authorize('submit', $registration);
        $user = auth()->user();
        abort_unless($user instanceof User, 403);
        try {
            app(SaveRegistrationIdentity::class)->handle($user, $registration, $this->data ?? []);
            app(SubmitRegistration::class)->handle($registration, ($data['competitionAgreement'] ?? false) === true);
        } catch (ValidationException $exception) {
            $message = collect($exception->errors())->flatten()->first();
            Notification::make()->title('Pendaftaran belum dapat dikirim')
                ->body(is_string($message) ? $message : 'Periksa kembali data dan dokumen pendaftaran.')
                ->danger()->send();

            return;
        }
        Notification::make()->title('Pendaftaran dikirim untuk verifikasi')->success()->send();
        $this->redirect(RegistrationResource::getUrl('view', ['record' => $registration]));
    }

    protected function getRedirectUrl(): ?string
    {
        return RegistrationResource::getUrl('view', ['record' => $this->registration()]);
    }

    public function registration(): Registration
    {
        $record = $this->getRecord();
        abort_unless($record instanceof Registration, 404);

        return $record;
    }
}
