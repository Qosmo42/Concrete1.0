<?php

namespace App\Filament\Participant\Widgets;

use App\Enums\RegistrationStatus;
use App\Filament\Participant\Resources\RegistrationResource;
use App\Support\ParticipantPortalContent;
use App\Support\RegistrationChecklist;
use Filament\Widgets\Widget;

class RegistrationNextStep extends Widget
{
    protected string $view = 'filament.participant.widgets.registration-next-step';

    protected int|string|array $columnSpan = 'full';

    protected function getViewData(): array
    {
        $content = app(ParticipantPortalContent::class);
        $event = $content->event();
        $registration = $content->registration($event);
        $timelines = $event === null ? collect() : $content->timelines($event, $registration);
        $nextAgenda = $timelines->first(fn ($item): bool => $item->starts_at !== null &&
            $item->starts_at->timezone('Asia/Jakarta')->toDateString() >= now('Asia/Jakarta')->toDateString());
        $announcements = $event === null ? collect() : $content->announcements($event)->limit(2)->get();
        $checklist = $registration === null ? [] : app(RegistrationChecklist::class)->items($registration);
        $period = null;
        if ($registration !== null && $registration->competition->registration_opens_at !== null && $registration->competition->registration_closes_at !== null) {
            $period = $registration->competition->registration_opens_at->timezone('Asia/Jakarta')->translatedFormat('d M Y')
                .' – '.$registration->competition->registration_closes_at->timezone('Asia/Jakarta')->translatedFormat('d M Y');
        }

        return [
            'event' => $event,
            'nextAgenda' => $nextAgenda,
            'announcements' => $announcements,
            'registration' => $registration,
            'checklist' => $checklist,
            'completedCount' => collect($checklist)->where('complete', true)->count(),
            'nextStep' => match ($registration?->status) {
                RegistrationStatus::Draft => 'Lengkapi draf lalu kirim untuk verifikasi.',
                RegistrationStatus::RevisionRequired => 'Perbaiki data sesuai arahan panitia, lalu kirim kembali.',
                RegistrationStatus::Submitted => 'Pendaftaran sedang diperiksa panitia.',
                RegistrationStatus::Approved => 'Pendaftaran telah diterima. Simpan nomor registrasimu.',
                RegistrationStatus::Rejected => 'Pendaftaran belum diterima. Hubungi panitia jika memerlukan penjelasan.',
                RegistrationStatus::Withdrawn => 'Pendaftaran ini telah dibatalkan.',
                null => 'Pilih kompetisi untuk memulai pendaftaran.',
            },
            'registrationUrl' => $registration === null ? null : RegistrationResource::getUrl('view', ['record' => $registration]),
            'period' => $period,
        ];
    }
}
