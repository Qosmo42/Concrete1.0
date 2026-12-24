<?php

namespace App\Filament\Participant\Pages;

use App\Enums\UserRole;
use App\Support\ParticipantPortalContent;
use Filament\Pages\Page;

class ParticipantAnnouncementDetail extends Page
{
    protected static ?string $slug = 'announcements/{announcement}';

    protected static ?string $title = 'Detail Pengumuman';

    protected static bool $shouldRegisterNavigation = false;

    protected string $view = 'filament.participant.pages.announcement-detail';

    public static function canAccess(): bool
    {
        return auth()->user()?->hasRole(UserRole::Participant) === true;
    }

    protected function getViewData(): array
    {
        $content = app(ParticipantPortalContent::class);
        $event = $content->event();
        abort_if($event === null, 404);
        $announcement = $content->announcements($event)
            ->where('slug', request()->route('announcement'))->firstOrFail();

        return ['announcement' => $announcement];
    }
}
