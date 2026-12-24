<?php

namespace App\Http\Controllers\Participant;

use App\Http\Controllers\Controller;
use App\Models\Announcement;
use App\Models\Competition;
use App\Models\Event;
use App\Models\Registration;
use App\Models\Timeline;
use App\Models\User;
use App\Services\RegistrationAvailability;
use App\Support\AuthenticatedDestination;
use DateTimeInterface;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

class InformationController extends Controller
{
    public function competitions(RegistrationAvailability $availability): Response
    {
        $event = $this->activeEvent();
        $competitions = $event === null ? [] : Competition::query()
            ->publiclyVisible()->where('event_id', $event->id)
            ->with(['event', 'requirements'])
            ->orderBy('sort_order')->orderBy('name')->get()
            ->map(fn (Competition $competition): array => $this->competitionData($competition, $availability))
            ->all();

        return Inertia::render('participant/competitions/Index', [
            'event' => $this->eventData($event),
            'competitions' => $competitions,
        ]);
    }

    public function competition(string $slug, RegistrationAvailability $availability): Response
    {
        $event = $this->activeEvent();
        abort_if($event === null, 404);
        $competition = Competition::query()->publiclyVisible()
            ->where('event_id', $event->id)->where('slug', $slug)
            ->with(['event', 'requirements'])->firstOrFail();

        return Inertia::render('participant/competitions/Show', [
            'event' => $this->eventData($event),
            'competition' => $this->competitionData($competition, $availability),
        ]);
    }

    public function schedule(): Response
    {
        $event = $this->activeEvent();
        $schedules = $event === null ? [] : Timeline::query()
            ->where('event_id', $event->id)
            ->where(fn (Builder $query) => $query->whereNull('competition_id')
                ->orWhereHas('competition', fn (Builder $competition) => $competition
                    ->publiclyVisible()->where('event_id', $event->id)))
            ->with('competition:id,name,slug')
            ->orderByRaw('starts_at ASC NULLS LAST')->orderBy('sort_order')->orderBy('title')->get()
            ->map(fn (Timeline $timeline): array => [
                'id' => $timeline->id,
                'title' => $timeline->title,
                'description' => $timeline->description,
                'startsAt' => $this->isoDate($timeline->starts_at),
                'endsAt' => $this->isoDate($timeline->ends_at),
                'dateOnly' => ! in_array($timeline->sync_key, ['registration_open', 'registration_close'], true)
                    && $timeline->starts_at !== null
                    && $timeline->starts_at->copy()->setTimezone('Asia/Jakarta')->format('H:i:s') === '00:00:00'
                    && ($timeline->ends_at === null || $timeline->ends_at->copy()->setTimezone('Asia/Jakarta')->format('H:i:s') === '00:00:00'),
                'location' => $timeline->location,
                'competition' => $timeline->competition?->only(['name', 'slug']),
            ])->all();

        return Inertia::render('participant/Schedule', [
            'event' => $this->eventData($event),
            'schedules' => $schedules,
        ]);
    }

    public function announcements(): Response
    {
        $event = $this->activeEvent();
        $page = $event === null ? null : $this->visibleAnnouncements($event)
            ->orderByDesc('is_pinned')->orderByDesc('is_important')
            ->orderByDesc('published_at')->orderByDesc('id')
            ->with('competition:id,name,slug')->paginate(12);
        $announcements = $page?->getCollection()
            ->map(fn (Announcement $announcement): array => $this->announcementData($announcement))
            ->all() ?? [];

        return Inertia::render('participant/announcements/Index', [
            'event' => $this->eventData($event),
            'announcements' => $announcements,
            'pagination' => [
                'previous' => $page?->previousPageUrl(),
                'next' => $page?->nextPageUrl(),
            ],
        ]);
    }

    public function announcement(string $slug): Response
    {
        $event = $this->activeEvent();
        abort_if($event === null, 404);
        $announcement = $this->visibleAnnouncements($event)
            ->where('slug', $slug)->with('competition:id,name,slug')->firstOrFail();

        return Inertia::render('participant/announcements/Show', [
            'event' => $this->eventData($event),
            'announcement' => [
                ...$this->announcementData($announcement),
                'content' => $announcement->content,
            ],
        ]);
    }

    public function profile(Request $request): Response
    {
        $participant = $request->user();
        abort_unless($participant instanceof User, 403);

        return Inertia::render('participant/Profile', [
            'profile' => [
                'name' => $participant->name,
                'email' => $participant->email,
                'emailVerified' => $participant->email_verified_at !== null,
                'joinedAt' => $this->isoDate($participant->created_at),
                'registrationCount' => Registration::query()->where('user_id', $participant->id)->retentionAccessible()->count(),
            ],
        ]);
    }

    private function activeEvent(): ?Event
    {
        return Event::query()->publiclyVisible()
            ->orderByDesc('year')->orderByDesc('id')->first(['id', 'name', 'year']);
    }

    /** @return array{name: string, year: int}|null */
    private function eventData(?Event $event): ?array
    {
        return $event ? ['name' => $event->name, 'year' => $event->year] : null;
    }

    /** @return array<string, mixed> */
    private function competitionData(Competition $competition, RegistrationAvailability $availability): array
    {
        $state = $availability->forCompetition($competition);

        return [
            'name' => $competition->name,
            'slug' => $competition->slug,
            'description' => $competition->short_description ?: $competition->description,
            'registrationType' => $competition->registration_type?->value,
            'minimumMembers' => $competition->minimum_members,
            'maximumMembers' => $competition->maximum_members,
            'startsAt' => $this->isoDate($competition->competition_starts_at),
            'registrationOpensAt' => $this->isoDate($competition->registration_opens_at),
            'registrationClosesAt' => $this->isoDate($competition->registration_closes_at),
            'registrationAvailable' => $state['available'],
            'registrationStatus' => $state['status'],
            'registrationReason' => $state['reason'],
            'startUrl' => AuthenticatedDestination::registrationStartUrl($competition),
        ];
    }

    /** @return Builder<Announcement> */
    private function visibleAnnouncements(Event $event): Builder
    {
        return Announcement::query()->publiclyVisible()->where('event_id', $event->id)
            ->where(fn (Builder $query) => $query->whereNull('competition_id')
                ->orWhereHas('competition', fn (Builder $competition) => $competition
                    ->publiclyVisible()->where('event_id', $event->id)));
    }

    /** @return array<string, mixed> */
    private function announcementData(Announcement $announcement): array
    {
        return [
            'title' => $announcement->title,
            'slug' => $announcement->slug,
            'summary' => $announcement->summary,
            'category' => $announcement->category->definition()['label'],
            'publishedAt' => $this->isoDate($announcement->published_at),
            'important' => $announcement->is_important,
            'competition' => $announcement->competition?->only(['name', 'slug']),
        ];
    }

    private function isoDate(?DateTimeInterface $date): ?string
    {
        return $date?->format(DATE_ATOM);
    }
}
