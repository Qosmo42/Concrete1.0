<?php

namespace App\Notifications;

use App\Enums\RegistrationStatus;
use App\Models\Registration;
use App\Support\AuthenticatedDestination;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;

class RegistrationStatusChangedNotification extends Notification implements ShouldQueue
{
    use Queueable;

    public int $tries = 3;

    public function __construct(private readonly int $registrationId, private readonly RegistrationStatus $status)
    {
        $this->afterCommit();
    }

    /** @return list<string> */
    public function via(object $notifiable): array
    {
        return ['mail'];
    }

    /** @return list<int> */
    public function backoff(): array
    {
        return [60, 300, 900];
    }

    public function toMail(object $notifiable): MailMessage
    {
        $registration = Registration::query()->findOrFail($this->registrationId);
        $status = match ($this->status) {
            RegistrationStatus::Approved => 'disetujui',
            RegistrationStatus::RevisionRequired => 'memerlukan revisi',
            RegistrationStatus::Rejected => 'ditolak',
            default => 'diperbarui',
        };

        return (new MailMessage)
            ->subject('Status pendaftaran PLAI COLLECTIVA diperbarui')
            ->line('Status pendaftaran '.$registration->registration_code.' telah diperbarui: '.$status.'.')
            ->line('Masuk ke dashboard peserta untuk melihat detail dan langkah selanjutnya.')
            ->action('Lihat pendaftaran', AuthenticatedDestination::registrationDetailUrl($registration));
    }
}
