<?php

namespace App\Notifications;

use App\Models\Registration;
use App\Models\User;
use App\Support\AuthenticatedDestination;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;

class RegistrationSubmittedNotification extends Notification implements ShouldQueue
{
    use Queueable;

    public int $tries = 3;

    public function __construct(private readonly int $registrationId)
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
        $registration = Registration::query()->with('competition')->findOrFail($this->registrationId);
        $name = $notifiable instanceof User ? $notifiable->name : 'Peserta';

        return (new MailMessage)
            ->subject('Pendaftaran PLAI COLLECTIVA telah diterima')
            ->greeting('Halo '.$name.',')
            ->line('Pendaftaran '.$registration->registration_code.' untuk '.$registration->competition->name.' telah diterima dan menunggu verifikasi penyelenggara.')
            ->action('Lihat pendaftaran', AuthenticatedDestination::registrationDetailUrl($registration));
    }
}
