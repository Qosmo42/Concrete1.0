<?php

namespace App\Filament\Admin\Widgets;

use App\Enums\RegistrationStatus;
use App\Models\Competition;
use App\Models\Registration;
use App\Models\RegistrationDocument;
use App\Support\AdminEditionSelection;
use Filament\Widgets\Concerns\InteractsWithPageFilters;
use Filament\Widgets\StatsOverviewWidget;
use Filament\Widgets\StatsOverviewWidget\Stat;

class RegistrationStats extends StatsOverviewWidget
{
    use InteractsWithPageFilters;

    protected ?string $pollingInterval = null;

    protected ?string $heading = 'Ringkasan edisi terpilih';

    protected function getStats(): array
    {
        $eventId = app(AdminEditionSelection::class)->eventId($this->pageFilters);
        $counts = Registration::query()
            ->whereHas('competition', fn ($query) => $query->where('event_id', $eventId))
            ->selectRaw('status, COUNT(*) AS aggregate')
            ->groupBy('status')
            ->pluck('aggregate', 'status');

        return [
            Stat::make('Total', (int) $counts->sum()),
            Stat::make('Menunggu verifikasi', (int) ($counts[RegistrationStatus::Submitted->value] ?? 0)),
            Stat::make('Disetujui', (int) ($counts[RegistrationStatus::Approved->value] ?? 0)),
            Stat::make('Perlu revisi', (int) ($counts[RegistrationStatus::RevisionRequired->value] ?? 0)),
            Stat::make('Ditolak', (int) ($counts[RegistrationStatus::Rejected->value] ?? 0)),
            Stat::make('Mengundurkan diri', (int) ($counts[RegistrationStatus::Withdrawn->value] ?? 0)),
            Stat::make('Kompetisi', Competition::query()->where('event_id', $eventId)->count()),
            Stat::make('Dokumen perlu tinjauan', RegistrationDocument::query()
                ->whereHas('registration.competition', fn ($query) => $query->where('event_id', $eventId))
                ->where('upload_status', 'uploaded')
                ->where('security_status', 'clean')
                ->where('review_status', 'pending')
                ->count()),
        ];
    }
}
