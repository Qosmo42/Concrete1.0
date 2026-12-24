<?php

namespace App\Filament\Admin\Widgets;

use App\Enums\EventStatus;
use App\Models\Event;
use App\Models\LegalDocumentVersion;
use App\Services\Documents\DocumentScanner;
use App\Support\AdminEditionSelection;
use Filament\Widgets\Concerns\InteractsWithPageFilters;
use Filament\Widgets\Widget;

class AdminReadinessChecklist extends Widget
{
    use InteractsWithPageFilters;

    protected string $view = 'filament.admin.widgets.readiness-checklist';

    protected int|string|array $columnSpan = 'full';

    protected function getViewData(): array
    {
        $eventId = app(AdminEditionSelection::class)->eventId($this->pageFilters);
        $event = $eventId === null ? null : Event::query()->find($eventId);

        return [
            'event' => $event,
            'checks' => [
                ['label' => 'Publikasi edisi', 'ready' => $event?->status === EventStatus::Published && $event->published_at !== null && ! $event->published_at->isFuture(), 'detail' => 'Edisi harus dipublikasikan.'],
                ['label' => 'Dokumen legal', 'ready' => LegalDocumentVersion::current('privacy') !== null && LegalDocumentVersion::current('terms') !== null, 'detail' => 'Dokumen berlaku dikelola melalui Dokumen Legal.'],
                ['label' => 'ClamAV', 'ready' => app(DocumentScanner::class)->isAvailable(), 'detail' => 'Dokumen wajib gagal tertutup saat pemindai tidak tersedia.'],
            ],
        ];
    }
}
