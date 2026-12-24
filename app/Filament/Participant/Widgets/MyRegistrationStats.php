<?php

namespace App\Filament\Participant\Widgets;

use App\Enums\RegistrationStatus;
use App\Models\Registration;
use Filament\Widgets\StatsOverviewWidget;
use Filament\Widgets\StatsOverviewWidget\Stat;

class MyRegistrationStats extends StatsOverviewWidget
{
    protected ?string $pollingInterval = null;

    protected ?string $heading = 'Ringkasan pendaftaran saya';

    protected function getStats(): array
    {
        $counts = Registration::query()
            ->where('user_id', auth()->id())
            ->retentionAccessible()
            ->selectRaw('status, COUNT(*) AS aggregate')
            ->groupBy('status')
            ->pluck('aggregate', 'status');

        return [
            Stat::make('Total', (int) $counts->sum()),
            Stat::make('Draf', (int) ($counts[RegistrationStatus::Draft->value] ?? 0)),
            Stat::make('Dikirim', (int) ($counts[RegistrationStatus::Submitted->value] ?? 0)),
            Stat::make('Perlu revisi', (int) ($counts[RegistrationStatus::RevisionRequired->value] ?? 0)),
        ];
    }
}
