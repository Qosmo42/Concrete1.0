<?php

namespace App\Filament\Participant\Resources\RegistrationResource\Pages;

use App\Actions\Registrations\ManageWithdrawal;
use App\Actions\Registrations\SubmitRegistration;
use App\Enums\RegistrationStatus;
use App\Filament\Participant\Resources\RegistrationResource;
use App\Models\Registration;
use Filament\Actions\Action;
use Filament\Forms\Components\Checkbox;
use Filament\Notifications\Notification;
use Filament\Resources\Pages\ViewRecord;
use Filament\Schemas\Components\View;
use Filament\Schemas\Schema;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\ValidationException;

class ViewRegistration extends ViewRecord
{
    protected static string $resource = RegistrationResource::class;

    public function content(Schema $schema): Schema
    {
        return $schema->components([
            View::make('filament.participant.resources.registration-resource.pages.summary-header'),
            $this->getInfolistContentComponent(),
        ]);
    }

    public function getRelationManagers(): array
    {
        return [];
    }

    protected function getHeaderActions(): array
    {
        return [
            Action::make('requestWithdrawal')
                ->label('Ajukan pengunduran diri')
                ->modalDescription('Permintaan akan ditinjau panitia. Status pendaftaran tetap berlaku sampai pengunduran diri dikonfirmasi.')
                ->requiresConfirmation()
                ->authorize(fn (): bool => auth()->user()?->can('requestWithdrawal', $this->getRecord()) === true)
                ->visible(fn (): bool => $this->registration()->status === RegistrationStatus::Approved
                    && ! DB::table('participant_withdrawal_requests')->where('registration_id', $this->registration()->id)->exists())
                ->action(function (): void {
                    app(ManageWithdrawal::class)->requestTeamWithdrawal(auth()->user(), $this->registration());
                    Notification::make()->title('Permintaan pengunduran diri dikirim ke panitia')->success()->send();
                }),
            Action::make('submit')
                ->label('Tinjau dan kirim')
                ->schema([
                    Checkbox::make('competitionAgreement')->label('Saya menyetujui ketentuan mengikuti perlombaan.')
                        ->default(false)->accepted()
                        ->visible(fn (): bool => $this->registration()->competition->event?->slug === 'plai-collectiva-2027'),
                ])
                ->requiresConfirmation()
                ->authorize(fn (): bool => auth()->user()?->can('submit', $this->getRecord()) === true)
                ->visible(fn (): bool => in_array($this->registration()->status, [RegistrationStatus::Draft, RegistrationStatus::RevisionRequired], true))
                ->action(function (array $data): void {
                    Gate::authorize('submit', $this->registration());
                    try {
                        app(SubmitRegistration::class)->handle($this->registration(), ($data['competitionAgreement'] ?? false) === true);
                    } catch (ValidationException $exception) {
                        $message = collect($exception->errors())->flatten()->first();
                        Notification::make()->title('Pendaftaran belum dapat dikirim')
                            ->body(is_string($message) ? $message : 'Periksa kembali data dan dokumen pendaftaran.')
                            ->danger()->send();

                        return;
                    }
                    $this->registration()->refresh();
                    Notification::make()->title('Pendaftaran dikirim untuk verifikasi')->success()->send();
                }),
            Action::make('continueRegistration')
                ->label('Ubah tim dan anggota')
                ->url(fn (): string => RegistrationResource::getUrl('edit', ['record' => $this->registration()]))
                ->visible(fn (): bool => auth()->user()?->can('update', $this->getRecord()) === true),
            Action::make('secureDocuments')
                ->label('Unggah dokumen aman')
                ->url(fn (): string => RegistrationResource::getUrl('documents', ['record' => $this->registration()]))
                ->visible(fn (): bool => auth()->user()?->can('update', $this->getRecord()) === true),
        ];
    }

    private function registration(): Registration
    {
        $record = $this->getRecord();
        abort_unless($record instanceof Registration, 404);

        return $record;
    }
}
