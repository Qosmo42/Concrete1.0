<?php

namespace App\Filament\Admin\Resources\RegistrationResource\Pages;

use App\Actions\Registrations\ManageWithdrawal;
use App\Actions\Registrations\VerifySchoolConsent;
use App\Actions\ReviewRegistration;
use App\Enums\MemberRole;
use App\Enums\RegistrationStatus;
use App\Filament\Admin\Resources\RegistrationResource;
use App\Models\Registration;
use Filament\Actions\Action;
use Filament\Forms\Components\Checkbox;
use Filament\Forms\Components\DateTimePicker;
use Filament\Forms\Components\Select;
use Filament\Forms\Components\Textarea;
use Filament\Forms\Components\TextInput;
use Filament\Notifications\Notification;
use Filament\Resources\Pages\ViewRecord;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class ViewRegistration extends ViewRecord
{
    protected static string $resource = RegistrationResource::class;

    protected function getHeaderActions(): array
    {
        return [
            Action::make('verifyAuditionLink')
                ->label('Verifikasi tautan video audisi')
                ->schema([Checkbox::make('reviewed')->label('Saya telah memeriksa akses dan isi video secara manual')->accepted()])
                ->authorize(fn (): bool => auth()->user()?->can('approve', $this->getRecord()) === true)
                ->visible(fn (): bool => $this->registration()->status === RegistrationStatus::Submitted
                    && $this->registration()->competition->slug === 'plai-sonic' && filled($this->registration()->audition_drive_url))
                ->action(function (): void {
                    app(ReviewRegistration::class)->verifyAuditionLink(auth()->user(), $this->registration());
                    $this->registration()->refresh();
                    Notification::make()->title('Pemeriksaan tautan video tercatat')->success()->send();
                }),
            Action::make('verifySchoolConsent')
                ->label('Verifikasi persetujuan sekolah')
                ->schema([
                    Select::make('status')->label('Hasil')->options([
                        'verified' => 'Terverifikasi', 'clarification_required' => 'Perlu klarifikasi', 'rejected' => 'Tidak memenuhi',
                    ])->required(),
                    Checkbox::make('schools_covered')->label('Surat dari setiap sekolah peserta tersedia dalam satu PDF'),
                    Checkbox::make('guardian_evidence_at_school')->label('Persetujuan wali untuk peserta anak telah diperoleh sekolah, atau tidak ada peserta anak'),
                    Checkbox::make('adult_self_consent_checked')->label('Persetujuan peserta dewasa telah diperiksa, atau tidak ada peserta dewasa'),
                    Checkbox::make('privacy_information_provided')->label('Sekolah menerima informasi pemrosesan dan Privacy Policy yang berlaku'),
                    TextInput::make('clarification_reference')->label('Rujukan klarifikasi atau eskalasi, tanpa data pribadi')->maxLength(255),
                ])
                ->authorize(fn (): bool => auth()->user()?->can('approve', $this->getRecord()) === true)
                ->visible(fn (): bool => $this->registration()->status !== RegistrationStatus::Withdrawn)
                ->requiresConfirmation()
                ->action(function (array $data): void {
                    try {
                        app(VerifySchoolConsent::class)->review(auth()->user(), $this->registration(), $data);
                    } catch (ValidationException $exception) {
                        $this->notifyReviewBlocked($exception);

                        return;
                    }
                    $this->registration()->refresh();
                    Notification::make()->title('Pemeriksaan persetujuan sekolah tercatat')->success()->send();
                }),
            Action::make('approve')
                ->label('Setujui')
                ->requiresConfirmation()
                ->authorize(fn (): bool => auth()->user()?->can('approve', $this->getRecord()) === true)
                ->visible(fn (): bool => $this->registration()->status === RegistrationStatus::Submitted)
                ->action(function (): void {
                    try {
                        app(ReviewRegistration::class)->execute(auth()->user(), $this->registration(), RegistrationStatus::Approved);
                    } catch (ValidationException $exception) {
                        $this->notifyReviewBlocked($exception);

                        return;
                    }
                    $this->registration()->refresh();
                    Notification::make()->title('Pendaftaran disetujui')->success()->send();
                }),
            Action::make('requestRevision')
                ->label('Minta revisi')
                ->schema([Textarea::make('instructions')->label('Instruksi revisi')->required()->minLength(10)->maxLength(3000)])
                ->authorize(fn (): bool => auth()->user()?->can('reject', $this->getRecord()) === true)
                ->visible(fn (): bool => $this->registration()->status === RegistrationStatus::Submitted)
                ->action(function (array $data): void {
                    app(ReviewRegistration::class)->execute(auth()->user(), $this->registration(), RegistrationStatus::RevisionRequired, $data['instructions']);
                    $this->registration()->refresh();
                    Notification::make()->title('Instruksi revisi dikirim')->success()->send();
                }),
            Action::make('reject')
                ->label('Tolak')
                ->schema([Textarea::make('reason')->label('Alasan penolakan')->required()->minLength(10)->maxLength(3000)])
                ->authorize(fn (): bool => auth()->user()?->can('reject', $this->getRecord()) === true)
                ->visible(fn (): bool => $this->registration()->status === RegistrationStatus::Submitted)
                ->action(function (array $data): void {
                    app(ReviewRegistration::class)->execute(auth()->user(), $this->registration(), RegistrationStatus::Rejected, $data['reason']);
                    $this->registration()->refresh();
                    Notification::make()->title('Pendaftaran ditolak')->success()->send();
                }),
            Action::make('withdrawTeam')
                ->label('Konfirmasi pengunduran diri tim')
                ->modalDescription(fn (): string => DB::table('participant_withdrawal_requests')
                    ->where('registration_id', $this->registration()->id)->whereNull('completed_at')->exists()
                        ? 'Peserta telah mengajukan pengunduran diri melalui dashboard. Lengkapi verifikasi sebelum konfirmasi.'
                        : 'Lengkapi verifikasi permintaan melalui kanal resmi sebelum konfirmasi.')
                ->schema([
                    TextInput::make('channel_reference')->label('Rujukan kanal resmi')->required()->maxLength(255),
                    DateTimePicker::make('requested_at')->label('Waktu permintaan')->required(),
                    Checkbox::make('identity_verified')->label('Identitas dan kewenangan ketua tim telah diverifikasi')->accepted(),
                    Checkbox::make('through_teacher_confirmed')->label('Permintaan melalui guru pendamping telah dikonfirmasi')->accepted(),
                    Checkbox::make('roster_impact_reviewed')->label('Dampak roster dan jadwal telah ditinjau')->accepted(),
                    TextInput::make('decision_reference')->label('Rujukan keputusan panitia')->required()->maxLength(255),
                    TextInput::make('response_reference')->label('Rujukan konfirmasi kepada pemohon')->required()->maxLength(255),
                ])
                ->authorize(fn (): bool => auth()->user()?->can('withdraw', $this->getRecord()) === true)
                ->visible(fn (): bool => $this->registration()->status !== RegistrationStatus::Withdrawn)
                ->requiresConfirmation()
                ->action(function (array $data): void {
                    app(ManageWithdrawal::class)->withdrawTeam(auth()->user(), $this->registration(), $data);
                    $this->registration()->refresh();
                    Notification::make()->title('Pengunduran diri tim tercatat')->success()->send();
                }),
            Action::make('recordIndividualWithdrawal')
                ->label('Catat pengunduran diri individu')
                ->schema([
                    Select::make('member_id')->label('Peserta')->options(fn (): array => $this->registration()->members()
                        ->whereIn('member_role', [MemberRole::Leader->value, MemberRole::Member->value, MemberRole::Substitute->value])
                        ->pluck('full_name', 'id')->all())->required()->searchable(),
                    TextInput::make('channel_reference')->label('Rujukan kanal resmi')->required()->maxLength(255),
                    DateTimePicker::make('requested_at')->label('Waktu permintaan')->required(),
                    Checkbox::make('identity_verified')->label('Identitas dan kewenangan pemohon telah diverifikasi')->accepted(),
                ])
                ->authorize(fn (): bool => auth()->user()?->can('withdraw', $this->getRecord()) === true)
                ->visible(fn (): bool => $this->registration()->status !== RegistrationStatus::Withdrawn)
                ->action(function (array $data): void {
                    app(ManageWithdrawal::class)->recordIndividual(auth()->user(), $this->registration(), $data);
                    Notification::make()->title('Permintaan individu dicatat untuk peninjauan roster')->success()->send();
                }),
            Action::make('resolveIndividualWithdrawal')
                ->label('Putuskan pengunduran diri individu')
                ->schema([
                    Select::make('withdrawal_id')->label('Permintaan')->options(fn (): array => DB::table('registration_withdrawals')
                        ->where('registration_id', $this->registration()->id)->where('scope', 'individual')
                        ->where('status', 'roster_review_required')->pluck('id', 'id')->all())->required(),
                    Select::make('decision')->label('Keputusan')->options(['confirmed' => 'Konfirmasi setelah roster sah', 'rejected' => 'Tolak dengan dasar sah'])->required(),
                    TextInput::make('decision_reference')->label('Rujukan keputusan')->required()->maxLength(255),
                    TextInput::make('response_reference')->label('Rujukan tanggapan kepada pemohon')->required()->maxLength(255),
                ])
                ->authorize(fn (): bool => auth()->user()?->can('withdraw', $this->getRecord()) === true)
                ->requiresConfirmation()
                ->action(function (array $data): void {
                    app(ManageWithdrawal::class)->resolveIndividual(auth()->user(), $this->registration(), (int) $data['withdrawal_id'], $data);
                    Notification::make()->title('Keputusan pengunduran diri individu tercatat')->success()->send();
                }),
        ];
    }

    private function registration(): Registration
    {
        $record = $this->getRecord();
        abort_unless($record instanceof Registration, 404);

        return $record;
    }

    private function notifyReviewBlocked(ValidationException $exception): void
    {
        $message = collect($exception->errors())->flatten()->first();
        Notification::make()->title('Verifikasi belum dapat diselesaikan')
            ->body(is_string($message) ? $message : 'Periksa kembali dokumen dan persetujuan sekolah.')
            ->danger()->send();
    }
}
