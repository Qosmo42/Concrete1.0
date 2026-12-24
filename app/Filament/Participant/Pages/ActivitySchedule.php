<?php

namespace App\Filament\Participant\Pages;

use App\Enums\UserRole;
use App\Support\ParticipantPortalContent;
use BackedEnum;
use Filament\Pages\Page;
use Filament\Support\Icons\Heroicon;
use UnitEnum;

class ActivitySchedule extends Page
{
    public string $agendaFilter = 'semua';

    protected static ?string $slug = 'schedule';

    protected static ?string $title = 'Jadwal Kegiatan';

    protected static ?string $navigationLabel = 'Jadwal Kegiatan';

    protected static string|BackedEnum|null $navigationIcon = Heroicon::OutlinedCalendarDays;

    protected static string|UnitEnum|null $navigationGroup = 'INFORMASI';

    protected static ?int $navigationSort = 1;

    protected string $view = 'filament.participant.pages.activity-schedule';

    public static function canAccess(): bool
    {
        return auth()->user()?->hasRole(UserRole::Participant) === true;
    }

    protected function getViewData(): array
    {
        $content = app(ParticipantPortalContent::class);
        $event = $content->event();
        $registration = $content->registration($event);
        $timelines = $event === null ? collect() : $content->timelines($event, $registration);

        return ['event' => $event, 'registration' => $registration, 'timelines' => $timelines,
            'nextAgenda' => $timelines->first(fn ($item): bool => $item->starts_at !== null
                && $item->starts_at->timezone('Asia/Jakarta')->toDateString() >= now('Asia/Jakarta')->toDateString())];
    }
}
