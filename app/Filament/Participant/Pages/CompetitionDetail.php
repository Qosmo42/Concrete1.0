<?php

namespace App\Filament\Participant\Pages;

use App\Enums\UserRole;
use App\Models\Competition;
use App\Services\RegistrationAvailability;
use App\Support\OfficialCompetitionContent;
use App\Support\ParticipantPortalContent;
use Filament\Pages\Page;
use Filament\Panel;

class CompetitionDetail extends Page
{
    protected static ?string $slug = 'competition/{competition}';

    protected static ?string $title = 'Detail Kompetisi';

    protected static bool $shouldRegisterNavigation = false;

    protected string $view = 'filament.participant.pages.competition-detail';

    public static function getRelativeRouteName(Panel $panel): string
    {
        return 'competition-detail';
    }

    public static function canAccess(): bool
    {
        return auth()->user()?->hasRole(UserRole::Participant) === true;
    }

    protected function getViewData(): array
    {
        $content = app(ParticipantPortalContent::class);
        $event = $content->event();
        abort_if($event === null, 404);
        $competition = Competition::query()->publiclyVisible()->where('event_id', $event->id)
            ->where('slug', request()->route('competition'))->with(['requirements', 'timelines'])->firstOrFail();
        $sections = [];
        $published = $competition->public_content;
        if (is_array($published) && is_string($competition->content_sync_fingerprint)
            && hash_equals($competition->content_sync_fingerprint, OfficialCompetitionContent::fingerprint($published))) {
            OfficialCompetitionContent::validate($published);
            $sections = $published['sections'];
        }

        return ['competition' => $competition, 'registration' => $content->registration($event),
            'availability' => app(RegistrationAvailability::class)->forCompetition($competition), 'sections' => $sections];
    }
}
