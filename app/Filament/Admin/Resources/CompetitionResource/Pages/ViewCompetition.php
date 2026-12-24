<?php

namespace App\Filament\Admin\Resources\CompetitionResource\Pages;

use App\Actions\Competitions\ConfigureWizardDocuments;
use App\Actions\Competitions\ConfirmRequirements;
use App\Actions\Competitions\ManageCompetition;
use App\Actions\Competitions\SetRegistrationActivation;
use App\Enums\CompetitionStatus;
use App\Filament\Admin\Resources\AdminViewRecord;
use App\Filament\Admin\Resources\CompetitionResource;
use App\Models\AdminAudit;
use App\Models\Competition;
use Filament\Actions\Action;
use Filament\Notifications\Notification;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;

class ViewCompetition extends AdminViewRecord
{
    protected static string $resource = CompetitionResource::class;

    protected function getHeaderActions(): array
    {
        return [
            Action::make('configureWizardDocuments')
                ->label('Siapkan persyaratan wizard')
                ->requiresConfirmation()
                ->modalDescription('Buat persyaratan yang belum ada. Batas foto guru dan dokumen PLAITHON bersifat sementara; tindakan ini tidak mengonfirmasi persyaratan atau persetujuan privasi.')
                ->authorize(fn (): bool => auth()->user()?->can('update', $this->competition()) === true)
                ->visible(fn (): bool => $this->competition()->event?->slug === 'plai-collectiva-2027')
                ->action(function (): void {
                    $count = app(ConfigureWizardDocuments::class)->handle(auth()->user(), $this->competition());
                    Notification::make()->title('Persyaratan baru disiapkan: '.$count)->success()->send();
                }),
            Action::make('applyWizardRoster2027')
                ->label('Terapkan batas tim 2027')
                ->requiresConfirmation()
                ->modalDescription('Aturan tim akan diperbarui dan pendaftaran yang tidak sesuai akan dihitung untuk tinjauan panitia. Data pendaftaran tidak dihapus.')
                ->authorize(fn (): bool => auth()->user()?->can('update', $this->competition()) === true)
                ->visible(fn (): bool => $this->competition()->event?->slug === 'plai-collectiva-2027')
                ->action(function (): void {
                    $result = app(ManageCompetition::class)->applyWizardRoster2027(auth()->user(), $this->competition());
                    $this->competition()->refresh();
                    Notification::make()->title('Aturan tim diperbarui')->body('Pendaftaran yang perlu ditinjau: '.$result['incompatible_registrations'])->success()->send();
                }),
            Action::make('applyApprovedMinimum2027')
                ->label('Terapkan minimum 2 peserta')
                ->requiresConfirmation()
                ->modalDescription('Terapkan persetujuan operator untuk minimum 2 peserta, termasuk ketua. Batas maksimum, kewajiban guru, dokumen, dan status pendaftaran tetap berlaku.')
                ->authorize(fn (): bool => auth()->user()?->can('update', $this->competition()) === true)
                ->visible(fn (): bool => $this->competition()->event?->year === 2027
                    && $this->competition()->event->slug !== 'plai-collectiva-2027'
                    && in_array($this->competition()->slug, ['plai-flaghunt', 'plaithon'], true)
                    && $this->competition()->minimum_members !== 2)
                ->action(function (): void {
                    try {
                        $auditId = app(ManageCompetition::class)->applyApprovedMinimum2027(auth()->user(), $this->competition());
                    } catch (HttpExceptionInterface $exception) {
                        Notification::make()->title('Perubahan belum dapat diterapkan')->body($exception->getMessage())->danger()->send();

                        return;
                    }
                    $this->competition()->refresh();
                    if ($auditId === null || $this->competition()->minimum_members !== 2 || ! AdminAudit::query()
                        ->whereKey($auditId)->where('action', 'competition.minimum_roster_revised')
                        ->where('subject_type', Competition::class)->where('subject_id', $this->competition()->id)
                        ->where('user_id', auth()->id())->exists()) {
                        Notification::make()->title('Perubahan belum terverifikasi')->body('Periksa konfigurasi dan riwayat audit sebelum melanjutkan.')->danger()->send();

                        return;
                    }
                    Notification::make()->title('Minimum 2 peserta diterapkan')->success()->send();
                }),
            Action::make('editCompetition')
                ->label('Ubah kompetisi')
                ->schema(CompetitionResource::competitionFields())
                ->fillForm(fn (): array => $this->competition()->only(['event_id', 'name', 'slug', 'short_description', 'description', 'registration_type', 'quota_policy', 'quota', 'team_size_configured', 'minimum_members_configured', 'minimum_members', 'maximum_members', 'maximum_members_includes_leader', 'eligibility_configured', 'eligible_school_levels', 'duplicate_registration_policy', 'substitute_limit', 'substitutes_required', 'substitute_documents_required', 'teacher_advisor_required', 'game_id_required', 'server_zone_id_required', 'instrument_roles_required', 'finalist_limit', 'registration_opens_at', 'registration_closes_at', 'competition_starts_at', 'competition_ends_at', 'sort_order']))
                ->authorize(fn (): bool => auth()->user()?->can('update', $this->competition()) === true)
                ->action(function (array $data): void {
                    app(ManageCompetition::class)->update(auth()->user(), $this->competition(), CompetitionResource::normalizedCompetitionData($data));
                    $this->competition()->refresh();
                    Notification::make()->title('Kompetisi diperbarui')->success()->send();
                }),
            Action::make('publishCompetition')
                ->label('Publikasikan informasi')
                ->requiresConfirmation()
                ->authorize(fn (): bool => auth()->user()?->can('update', $this->competition()) === true)
                ->visible(fn (): bool => $this->competition()->status === CompetitionStatus::Draft)
                ->action(function (): void {
                    app(ManageCompetition::class)->setPublished(auth()->user(), $this->competition(), true);
                    $this->competition()->refresh();
                    Notification::make()->title('Informasi kompetisi dipublikasikan; pendaftaran tetap mengikuti gate kesiapan')->success()->send();
                }),
            Action::make('unpublishCompetition')
                ->label('Tarik publikasi')
                ->requiresConfirmation()
                ->authorize(fn (): bool => auth()->user()?->can('update', $this->competition()) === true)
                ->visible(fn (): bool => $this->competition()->status === CompetitionStatus::Published)
                ->action(function (): void {
                    app(ManageCompetition::class)->setPublished(auth()->user(), $this->competition(), false);
                    $this->competition()->refresh();
                    Notification::make()->title('Informasi kompetisi kembali menjadi draf')->success()->send();
                }),
            Action::make('hideCompetition')
                ->label('Sembunyikan kompetisi')
                ->color('warning')
                ->requiresConfirmation()
                ->modalDescription('Kompetisi tidak lagi tampil kepada publik dan pendaftarannya dinonaktifkan. Pendaftaran, dokumen, dan riwayat tetap tersimpan.')
                ->authorize(fn (): bool => auth()->user()?->can('update', $this->competition()) === true)
                ->visible(fn (): bool => $this->competition()->status !== CompetitionStatus::Draft && $this->competition()->event?->officially_closed_at === null)
                ->action(function (): void {
                    try {
                        app(ManageCompetition::class)->hide(auth()->user(), $this->competition());
                    } catch (HttpExceptionInterface $exception) {
                        Notification::make()->title('Kompetisi belum dapat disembunyikan')->body($exception->getMessage())->danger()->send();

                        return;
                    }
                    $this->competition()->refresh();
                    Notification::make()->title('Kompetisi disembunyikan; riwayat tetap tersimpan')->success()->send();
                }),
            Action::make('confirmRequirements')
                ->label('Konfirmasi persyaratan')
                ->requiresConfirmation()
                ->authorize(fn (): bool => auth()->user()?->can('update', $this->getRecord()) === true)
                ->visible(fn (): bool => ! $this->competition()->registration_requirements_confirmed)
                ->action(function (): void {
                    try {
                        app(ConfirmRequirements::class)->handle(auth()->user(), $this->competition());
                    } catch (HttpExceptionInterface $exception) {
                        Notification::make()->title('Persyaratan belum dapat dikonfirmasi')
                            ->body($exception->getMessage())->danger()->send();

                        return;
                    }
                    $this->competition()->refresh();
                    Notification::make()->title('Persyaratan dikonfirmasi')->success()->send();
                }),
            Action::make('activateRegistration')
                ->label('Aktifkan pendaftaran')
                ->requiresConfirmation()
                ->authorize(fn (): bool => auth()->user()?->can('update', $this->getRecord()) === true)
                ->visible(fn (): bool => ! $this->competition()->registration_enabled)
                ->action(function (): void {
                    try {
                        app(SetRegistrationActivation::class)->activate(auth()->user(), $this->competition());
                    } catch (HttpExceptionInterface $exception) {
                        Notification::make()->title('Pendaftaran belum dapat diaktifkan')
                            ->body($exception->getMessage())->danger()->send();

                        return;
                    }
                    $this->competition()->refresh();
                    Notification::make()->title('Pendaftaran diaktifkan')->success()->send();
                }),
            Action::make('deactivateRegistration')
                ->label('Nonaktifkan pendaftaran')
                ->requiresConfirmation()
                ->authorize(fn (): bool => auth()->user()?->can('update', $this->getRecord()) === true)
                ->visible(fn (): bool => $this->competition()->registration_enabled)
                ->action(function (): void {
                    app(SetRegistrationActivation::class)->deactivate(auth()->user(), $this->competition());
                    $this->competition()->refresh();
                    Notification::make()->title('Pendaftaran dinonaktifkan')->success()->send();
                }),
        ];
    }

    private function competition(): Competition
    {
        $record = $this->getRecord();
        abort_unless($record instanceof Competition, 404);

        return $record;
    }
}
