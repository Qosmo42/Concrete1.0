<?php

namespace App\Filament\Participant\Pages;

use App\Enums\UserRole;
use App\Models\Competition;
use App\Support\OfficialCompetitionContent;
use App\Support\ParticipantPortalContent;
use BackedEnum;
use Filament\Pages\Page;
use Filament\Support\Icons\Heroicon;
use Illuminate\Support\Facades\Storage;
use UnitEnum;

class CompetitionGuide extends Page
{
    protected static ?string $slug = 'competition-guide';

    protected static ?string $title = 'Panduan Kompetisi';

    protected static ?string $navigationLabel = 'Panduan Kompetisi';

    protected static string|BackedEnum|null $navigationIcon = Heroicon::OutlinedBookOpen;

    protected static string|UnitEnum|null $navigationGroup = 'INFORMASI';

    protected static ?int $navigationSort = 3;

    protected string $view = 'filament.participant.pages.competition-guide';

    public static function canAccess(): bool
    {
        return auth()->user()?->hasRole(UserRole::Participant) === true;
    }

    protected function getViewData(): array
    {
        $content = app(ParticipantPortalContent::class);
        $event = $content->event();
        $registration = $content->registration($event);
        $competitions = $event === null ? collect() : Competition::query()->publiclyVisible()
            ->where('event_id', $event->id)->with('requirements')->orderBy('sort_order')->get();

        $guides = [];
        foreach ($competitions as $competition) {
            $sections = [];
            $publicContent = $competition->public_content;
            if (is_array($publicContent) && is_string($competition->content_sync_fingerprint)
                && hash_equals($competition->content_sync_fingerprint, OfficialCompetitionContent::fingerprint($publicContent))) {
                OfficialCompetitionContent::validate($publicContent);
                $sections = $publicContent['sections'];
            }
            $path = $competition->guidebook_path;
            $guidebook = $event->year !== 2027 && is_string($path) && $path !== '' && ! str_contains($path, '..')
                && ! str_starts_with($path, '/') && Storage::disk('public')->exists($path) ? Storage::disk('public')->url($path) : null;
            $guides[$competition->id] = ['sections' => $sections, 'guidebook' => $guidebook];
        }

        return ['event' => $event, 'registration' => $registration, 'guides' => $guides,
            'competitions' => $competitions->sortBy(fn (Competition $competition): int => $competition->id === $registration?->competition_id ? 0 : 1)];
    }
}
