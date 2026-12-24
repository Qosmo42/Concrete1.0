<?php

namespace App\Filament\Participant\Pages;

use App\Enums\AnnouncementCategory;
use App\Enums\UserRole;
use App\Support\ParticipantPortalContent;
use BackedEnum;
use Filament\Pages\Page;
use Filament\Support\Icons\Heroicon;
use UnitEnum;

class ParticipantAnnouncements extends Page
{
    public string $search = '';

    public string $category = '';

    protected static ?string $slug = 'announcements';

    protected static ?string $title = 'Pengumuman';

    protected static ?string $navigationLabel = 'Pengumuman';

    protected static string|BackedEnum|null $navigationIcon = Heroicon::OutlinedMegaphone;

    protected static string|UnitEnum|null $navigationGroup = 'INFORMASI';

    protected static ?int $navigationSort = 2;

    protected string $view = 'filament.participant.pages.announcements';

    public static function canAccess(): bool
    {
        return auth()->user()?->hasRole(UserRole::Participant) === true;
    }

    protected function getViewData(): array
    {
        $content = app(ParticipantPortalContent::class);
        $event = $content->event();

        $query = $event === null ? null : $content->announcements($event);
        if ($query !== null && trim($this->search) !== '') {
            $query->where('title', 'ilike', '%'.trim($this->search).'%');
        }
        if ($query !== null && AnnouncementCategory::tryFrom($this->category) !== null) {
            $query->where('category', $this->category);
        }

        return ['event' => $event, 'announcements' => $query?->limit(30)->get() ?? collect()];
    }
}
