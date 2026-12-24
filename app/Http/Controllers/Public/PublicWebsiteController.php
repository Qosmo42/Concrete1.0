<?php

namespace App\Http\Controllers\Public;

use App\Enums\AnnouncementCategory;
use App\Enums\CompetitionStatus;
use App\Enums\EventStatus;
use App\Models\AccountRegistrationSetting;
use App\Models\Announcement;
use App\Models\Competition;
use App\Models\Event;
use App\Models\EventPartner;
use App\Models\PartnershipCategory;
use App\Models\Timeline;
use App\Services\RegistrationAvailability;
use App\Support\AuthenticatedDestination;
use App\Support\OfficialCompetitionContent;
use DateTimeInterface;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;
use Illuminate\Http\Response as HttpResponse;
use Illuminate\Pagination\LengthAwarePaginator;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Inertia\Inertia;
use Inertia\Response;
use Symfony\Component\HttpFoundation\StreamedResponse;

class PublicWebsiteController
{
    public function __construct(private readonly RegistrationAvailability $registrationAvailability) {}

    private const array CATEGORY_PREVIEWS = [
        [
            'slug' => 'ctf',
            'name' => 'PLAI FLAGHUNT',
            'eyebrow' => 'CYBERSECURITY',
            'description' => 'Uji rasa ingin tahu dan kemampuan problem solving lewat tantangan keamanan siber bergaya Jeopardy.',
            'tone' => 'purple',
            'symbol' => '⌘',
        ],
        [
            'slug' => 'hackathon',
            'name' => 'PLAITHON',
            'eyebrow' => 'INOVASI TEKNOLOGI',
            'description' => 'Kembangkan gagasan teknologi menjadi solusi kreatif yang menjawab tantangan.',
            'tone' => 'gold',
            'symbol' => '</>',
        ],
        [
            'slug' => 'band',
            'name' => 'PLAI SONIC',
            'eyebrow' => 'MUSIK',
            'description' => 'Bawa energi dan karakter musikmu ke panggung PLAI COLLECTIVA.',
            'tone' => 'lavender',
            'symbol' => '♫',
        ],
        [
            'slug' => 'mlbb',
            'name' => 'PLAI CLASH',
            'eyebrow' => 'ESPORTS',
            'description' => 'Atur strategi tim dan ambil keputusan bersama di arena Mobile Legends: Bang Bang.',
            'tone' => 'blue',
            'symbol' => '5V5',
        ],
    ];

    public function home(): Response
    {
        $event = $this->activeEvent();
        $competitions = $this->publicCompetitionList($event);

        return $this->publicPage('public/Home', $event, [
            'event' => $this->eventData($event),
            'partnerGroups' => $event ? $this->partnerGroups($event) : [],
            'gallery' => $event ? (config('collectiva.galleries', [])[$event->slug] ?? []) : [],
            'categoryPreviews' => $competitions->isEmpty() ? self::CATEGORY_PREVIEWS : [],
            'timelines' => $event ? $this->timelineData($event, 4) : [],
            'announcements' => $event ? $this->announcementData($event, 3) : [],
            'meta' => $this->meta(
                'PLAI COLLECTIVA '.($event->year ?? 2027).' — Kompetisi, Kreativitas, dan Kolaborasi',
                'Temukan ruang untuk berkreasi, berkompetisi, dan berkolaborasi bersama PLAI COLLECTIVA, acara Politeknik Artificial Intelligence Budi Mulia Dua.',
                $event === null ? 'noindex,follow' : 'index,follow',
            ),
        ], $competitions);
    }

    /** @return list<array<string, mixed>> */
    private function partnerGroups(Event $event): array
    {
        return array_values($event->partnershipCategories()->where('is_active', true)
            ->withWhereHas('partners', fn ($query) => $query->where('is_published', true)->where('event_id', $event->id))
            ->get()->map(fn (PartnershipCategory $category): array => [
                'name' => $category->name,
                'priority' => $category->visual_priority,
                'partners' => $category->partners->map(fn (EventPartner $partner): array => [
                    'name' => $partner->name, 'description' => $partner->description,
                    'website' => $partner->website_url,
                    'logo' => route('partners.logo', $partner->id, false),
                ])->values(),
            ])->all());
    }

    public function partnerLogo(int $partner): StreamedResponse
    {
        $event = $this->activeEvent();
        abort_if($event === null, 404);

        return $event->partners()->where('is_published', true)
            ->whereIn('partnership_category_id', $event->partnershipCategories()->reorder()->where('is_active', true)->select('id'))
            ->findOrFail($partner)->logoResponse();
    }

    public function about(): Response
    {
        $event = $this->activeEvent();

        return $this->publicPage('public/About', $event, [
            'event' => $this->eventData($event),
            'categoryPreviews' => self::CATEGORY_PREVIEWS,
            'meta' => $this->meta(
                'Tentang PLAI COLLECTIVA '.($event->year ?? 2027),
                'Kenali PLAI COLLECTIVA, ruang kreativitas dan kolaborasi bagi pelajar yang diselenggarakan Politeknik Artificial Intelligence Budi Mulia Dua.',
                $event === null ? 'noindex,follow' : 'index,follow',
            ),
        ], $this->publicCompetitionList($event));
    }

    public function faq(): Response
    {
        $event = $this->activeEvent();

        return $this->publicPage('public/Faq', $event, [
            'meta' => $this->meta(
                'FAQ — PLAI COLLECTIVA '.($event->year ?? 2027),
                'Jawaban atas pertanyaan umum tentang PLAI COLLECTIVA, akun peserta, perlombaan, dan informasi pendaftaran.',
                $event === null ? 'noindex,follow' : 'index,follow',
            ),
        ]);
    }

    public function contact(): Response
    {
        $event = $this->activeEvent();

        return $this->publicPage('public/Contact', $event, [
            'event' => $this->eventData($event),
            'meta' => $this->meta(
                'Kontak — PLAI COLLECTIVA '.($event->year ?? 2027),
                'Informasi penyelenggara dan kanal komunikasi PLAI COLLECTIVA yang telah diumumkan.',
                $event === null ? 'noindex,follow' : 'index,follow',
            ),
        ]);
    }

    public function competitions(): Response
    {
        $event = $this->activeEvent();

        return $this->publicPage('public/competitions/Index', $event, [
            'event' => $this->eventData($event),
            'meta' => $this->meta(
                'Perlombaan — PLAI COLLECTIVA '.($event->year ?? 2027),
                'Jelajahi kategori kompetisi PLAI COLLECTIVA. Informasi resmi ditampilkan setelah edisi dan perlombaannya dipublikasikan.',
                $event === null ? 'noindex,follow' : 'index,follow',
            ),
        ], $this->publicCompetitionList($event));
    }

    public function competition(string $slug): Response
    {
        $event = $this->activeEvent();

        $preview = collect(self::CATEGORY_PREVIEWS)->first(fn (array $category): bool => $category['slug'] === $slug);

        if ($event === null || ($preview !== null && ! $this->publicCompetitions($event)->where('slug', $slug)->exists())) {
            abort_if($preview === null, 404);

            $data = [
                'name' => $preview['name'],
                'slug' => $preview['slug'],
                'shortDescription' => $preview['description'],
                'description' => $preview['description'],
                'status' => 'preview',
                'registrationStatus' => 'Informasi pendaftaran menyusul',
                'registrationFeeIdr' => 0,
                'registrationAvailable' => false,
                'registrationUnavailableReason' => 'Detail resmi dan pendaftaran lomba akan diumumkan oleh panitia.',
                'registrationStartUrl' => null,
                'registrationOpensAt' => null,
                'registrationClosesAt' => null,
                'registrationType' => null,
                'minimumMembers' => null,
                'maximumMembers' => null,
                'competitionStartsAt' => null,
                'competitionEndsAt' => null,
                'requirements' => [],
                'guidebookUrl' => null,
                'structuredContent' => null,
                'timelines' => [],
            ];

            return $this->publicPage('public/competitions/Show', $event, [
                'event' => $this->eventData($event),
                'competition' => $data,
                'preview' => true,
                'meta' => $this->meta($preview['name'].' — PLAI COLLECTIVA', $preview['description'], 'noindex,follow'),
            ]);
        }

        $competitionQuery = $this->publicCompetitions($event)
            ->with(['requirements' => fn ($query) => $query
                ->select(['id', 'competition_id', 'name', 'description', 'type', 'applies_to', 'is_required', 'allowed_mime_types', 'maximum_file_size_kb', 'sort_order', 'group_key', 'group_option', 'group_part'])
                ->orderBy('sort_order')
                ->orderBy('name')])
            ->where('slug', $slug);
        if (Schema::hasColumn('competitions', 'public_content')) {
            $competitionQuery->addSelect(['public_content', 'content_sync_fingerprint']);
        }
        $competition = $competitionQuery->firstOrFail();

        $data = $this->competitionCard($competition);
        $data['description'] = $competition->description;
        $content = $competition->getAttribute('public_content');
        $fingerprint = $competition->getAttribute('content_sync_fingerprint');
        $data['structuredContent'] = null;
        if (is_array($content) && is_string($fingerprint) && hash_equals($fingerprint, OfficialCompetitionContent::fingerprint($content))) {
            OfficialCompetitionContent::validate($content);
            $data['structuredContent'] = [
                'sections' => collect($content['sections'])->map(fn (array $section): array => [
                    'id' => $section['id'], 'title' => $section['title'], 'items' => $section['items'],
                ])->values()->all(),
                'judging' => collect($content['judging'])->filter(fn (array $stage): bool => $stage['finalized'])
                    ->map(fn (array $stage): array => [
                        'id' => $stage['id'], 'title' => $stage['title'], 'finalized' => true,
                        'criteria' => collect($stage['criteria'])->map(fn (array $criterion): array => [
                            'id' => $criterion['id'], 'label' => $criterion['label'], 'weight' => $criterion['weight'],
                        ])->values()->all(),
                    ])->values()->all(),
            ];
        }
        $data['registrationType'] = $competition->registration_type?->value;
        $data['registrationFeeIdr'] = $competition->registration_fee_idr;
        $data['minimumMembers'] = $competition->minimum_members;
        $data['maximumMembers'] = $competition->maximum_members;
        $data['competitionStartsAt'] = $this->isoDate($competition->competition_starts_at);
        $data['competitionEndsAt'] = $this->isoDate($competition->competition_ends_at);
        $data['requirements'] = $competition->requirements->map(fn ($requirement): array => [
            'name' => $requirement->name,
            'description' => $requirement->description,
            'type' => $requirement->type->value,
            'scope' => $requirement->applies_to->value,
            'required' => $requirement->is_required,
            'groupKey' => $requirement->group_key,
            'groupOption' => $requirement->group_option,
            'groupPart' => $requirement->group_part,
        ])->values();
        $data['guidebookUrl'] = $event->year === 2027
            ? null
            : $this->publicGuidebookUrl($competition->guidebook_path);

        $data['timelines'] = Timeline::query()
            ->where('event_id', $event->id)
            ->where('competition_id', $competition->id)
            ->with('competition:id,name,slug')
            ->orderByRaw('starts_at ASC NULLS LAST')
            ->orderBy('sort_order')
            ->orderBy('title')
            ->get(['id', 'event_id', 'competition_id', 'title', 'description', 'starts_at', 'ends_at', 'location', 'sort_order', 'sync_key'])
            ->map(fn (Timeline $timeline): array => $this->timelineItemData($timeline))
            ->values()
            ->all();

        return $this->publicPage('public/competitions/Show', $event, [
            'event' => $this->eventData($event),
            'competition' => $data,
            'meta' => $this->meta(
                $competition->name.' — PLAI COLLECTIVA '.$event->year,
                $competition->short_description ?: 'Informasi perlombaan '.$competition->name.' di PLAI COLLECTIVA.',
            ),
        ]);
    }

    public function timeline(): Response
    {
        $event = $this->activeEvent();

        return $this->publicPage('public/timeline/Index', $event, [
            'event' => $this->eventData($event),
            'timelines' => $event ? $this->timelineData($event) : [],
            'meta' => $this->meta(
                'Timeline — PLAI COLLECTIVA '.($event->year ?? 2027),
                'Lihat jadwal resmi PLAI COLLECTIVA setelah diumumkan oleh penyelenggara.',
                $event === null ? 'noindex,follow' : 'index,follow',
            ),
        ]);
    }

    public function calendar(): HttpResponse
    {
        $event = $this->activeEvent();
        abort_if($event === null, 404);

        $lines = [
            'BEGIN:VCALENDAR',
            'VERSION:2.0',
            'PRODID:-//PLAI COLLECTIVA//Official Schedule//ID',
            'CALSCALE:GREGORIAN',
            'X-WR-CALNAME:'.$this->escapeCalendarText($event->name),
            'X-WR-TIMEZONE:Asia/Jakarta',
            'BEGIN:VTIMEZONE',
            'TZID:Asia/Jakarta',
            'BEGIN:STANDARD',
            'DTSTART:19700101T000000',
            'TZOFFSETFROM:+0700',
            'TZOFFSETTO:+0700',
            'TZNAME:WIB',
            'END:STANDARD',
            'END:VTIMEZONE',
        ];

        foreach ($this->visibleTimelineQuery($event)->get(['id', 'event_id', 'competition_id', 'title', 'description', 'starts_at', 'ends_at', 'location', 'sort_order', 'sync_key', 'updated_at']) as $timeline) {
            if ($timeline->starts_at === null) {
                continue;
            }
            $start = $timeline->starts_at->copy()->setTimezone('Asia/Jakarta');
            $end = $timeline->ends_at?->copy()->setTimezone('Asia/Jakarta');
            $allDay = ! in_array($timeline->sync_key, ['registration_open', 'registration_close'], true)
                && $start->format('H:i:s') === '00:00:00'
                && ($end === null || $end->format('H:i:s') === '00:00:00');

            $lines[] = 'BEGIN:VEVENT';
            $lines[] = 'UID:timeline-'.$timeline->id.'-edition-'.$event->year.'@collectiva.plai.ac.id';
            $lines[] = 'DTSTAMP:'.$timeline->updated_at->copy()->utc()->format('Ymd\THis\Z');
            $lines[] = 'SUMMARY:'.$this->escapeCalendarText($timeline->title);
            if ($timeline->description !== null) {
                $lines[] = 'DESCRIPTION:'.$this->escapeCalendarText($timeline->description);
            }
            if ($timeline->location !== null) {
                $lines[] = 'LOCATION:'.$this->escapeCalendarText($timeline->location);
            }
            if ($allDay) {
                $lines[] = 'DTSTART;VALUE=DATE:'.$start->format('Ymd');
                $lines[] = 'DTEND;VALUE=DATE:'.($end ?? $start)->copy()->addDay()->format('Ymd');
            } else {
                $lines[] = 'DTSTART;TZID=Asia/Jakarta:'.$start->format('Ymd\THis');
                if ($end !== null && $end->greaterThan($start)) {
                    $lines[] = 'DTEND;TZID=Asia/Jakarta:'.$end->format('Ymd\THis');
                }
            }
            $lines[] = 'END:VEVENT';
        }
        $lines[] = 'END:VCALENDAR';

        return response($this->foldCalendarLines($lines), 200, [
            'Content-Type' => 'text/calendar; charset=utf-8',
            'Content-Disposition' => 'attachment; filename="plai-collectiva-'.$event->year.'.ics"',
            'Cache-Control' => 'no-store',
        ]);
    }

    private function escapeCalendarText(string $text): string
    {
        return str_replace(['\\', "\r\n", "\r", "\n", ',', ';'], ['\\\\', '\\n', '\\n', '\\n', '\\,', '\\;'], $text);
    }

    /** @param list<string> $lines */
    private function foldCalendarLines(array $lines): string
    {
        $folded = [];
        foreach ($lines as $line) {
            while (strlen($line) > 75) {
                $piece = mb_strcut($line, 0, 75, 'UTF-8');
                $folded[] = $piece;
                $line = ' '.substr($line, strlen($piece));
            }
            $folded[] = $line;
        }

        return implode("\r\n", $folded)."\r\n";
    }

    public function announcements(Request $request): Response
    {
        $event = $this->activeEvent();
        $category = AnnouncementCategory::tryFrom((string) $request->query('category'));
        $competition = $request->query('competition');
        $search = trim((string) $request->query('search'));
        $announcements = $event ? $this->announcementQuery($event)
            ->when($category, fn (Builder $query) => $query->where('category', $category->value))
            ->when($competition, fn (Builder $query) => $query->whereHas('competition', fn (Builder $competitionQuery) => $competitionQuery->where('slug', $competition)))
            ->when($search !== '', fn (Builder $query) => $query->where(fn (Builder $searchQuery) => $searchQuery->where('title', 'ilike', "%{$search}%")->orWhere('summary', 'ilike', "%{$search}%")->orWhere('content', 'ilike', "%{$search}%")))
            ->orderByDesc('is_pinned')->orderByDesc('is_important')->orderByDesc('published_at')->orderByDesc('id')
            ->paginate(12)->withQueryString() : null;

        return $this->publicPage('public/announcements/Index', $event, [
            'event' => $this->eventData($event),
            'announcements' => $announcements ? $this->announcementDataFromPaginator($announcements) : [],
            'pagination' => $announcements?->toArray(),
            'filters' => ['category' => $category?->value, 'competition' => $competition, 'search' => $search],
            'categories' => array_map(fn (AnnouncementCategory $item): array => ['value' => $item->value, ...$item->definition()], AnnouncementCategory::cases()),
            'announcementCompetitions' => $event ? $this->publicCompetitionList($event)->map->only(['name', 'slug'])->values() : [],
            'meta' => $this->meta(
                'Pengumuman — PLAI COLLECTIVA '.($event->year ?? 2027),
                'Informasi dan pengumuman resmi PLAI COLLECTIVA dari penyelenggara.',
                $event === null ? 'noindex,follow' : 'index,follow',
            ),
        ]);
    }

    public function announcement(string $slug): Response
    {
        $event = $this->activeEvent();

        abort_if($event === null, 404);

        $announcement = Announcement::query()
            ->publiclyVisible()
            ->where('event_id', $event->id)
            ->where(function (Builder $query) use ($event): void {
                $query->whereNull('competition_id')
                    ->orWhereHas('competition', fn (Builder $competitionQuery) => $competitionQuery
                        ->publiclyVisible()
                        ->where('event_id', $event->id));
            })
            ->where('slug', $slug)
            ->with(['competition:id,name,slug'])
            ->firstOrFail();

        return $this->publicPage('public/announcements/Show', $event, [
            'event' => $this->eventData($event),
            'announcement' => [
                'title' => $announcement->title,
                'slug' => $announcement->slug,
                'content' => $announcement->content,
                'publishedAt' => $this->isoDate($announcement->published_at),
                'competition' => $announcement->competition?->only(['name', 'slug']),
            ],
            'meta' => $this->meta(
                $announcement->title.' — PLAI COLLECTIVA',
                Str::limit(Str::squish($announcement->content), 155),
            ),
        ]);
    }

    /** @return Collection<int, Competition> */
    private function publicCompetitionList(?Event $event): Collection
    {
        return $event === null ? collect() : $this->publicCompetitions($event)->get();
    }

    /**
     * @param  array<string, mixed>  $props
     * @param  Collection<int, Competition>|null  $competitions  Full directory rows, if the page already needs them.
     */
    private function publicPage(string $component, ?Event $event, array $props, ?Collection $competitions = null): Response
    {
        $rows = $competitions ?? ($event === null ? collect() : $this->publicCompetitionList($event));
        $cards = $rows->map(fn (Competition $competition): array => $this->competitionCard($competition))->values();
        $openRegistration = $cards->firstWhere('registrationAvailable', true);
        if ($competitions !== null) {
            $props['competitions'] = $cards;
        }

        return Inertia::render($component, [
            ...$props,
            'registration' => [
                'available' => $openRegistration !== null,
                'status' => $openRegistration['registrationStatus'] ?? $cards->first()['registrationStatus'] ?? 'Informasi pendaftaran menyusul',
                'startUrl' => $openRegistration['registrationStartUrl'] ?? null,
            ],
            'welcomeAnnouncement' => [
                'show' => $event?->year === 2027
                    && $event->status === EventStatus::Published
                    && ($event->end_at === null || $event->end_at->isFuture())
                    && $openRegistration === null
                    && $rows->isNotEmpty()
                    && $rows->every(fn (Competition $competition): bool => $competition->status === CompetitionStatus::Published
                        && $competition->registration_closes_at?->isFuture() === true
                        && ($competition->registration_opens_at?->isFuture() === true
                            || ($competition->registration_opens_at !== null && ! $competition->registration_enabled))),
            ],
            'contactPersons' => array_merge(
                config('collectiva.public_admin_contacts', []),
                AccountRegistrationSetting::contactsPublished() ? config('collectiva.contact_persons', []) : [],
            ),
            'competitionNavigation' => function () use ($rows): array {
                if ($rows->isEmpty()) {
                    return ['preview' => true, 'items' => array_map(static fn (array $category): array => [
                        'slug' => $category['slug'], 'name' => $category['name'], 'shortDescription' => $category['description'],
                    ], self::CATEGORY_PREVIEWS)];
                }

                return ['preview' => false, 'items' => $rows->map(static fn (Competition $competition): array => [
                    'slug' => $competition->slug, 'name' => $competition->name, 'shortDescription' => $competition->short_description,
                ])->values()];
            },
        ]);
    }

    private function activeEvent(): ?Event
    {
        return Event::query()
            ->publiclyVisible()
            ->orderByDesc('year')
            ->orderByDesc('id')
            ->first(['id', 'name', 'slug', 'year', 'organizer', 'description', 'venue', 'start_at', 'end_at', 'published_at', 'status']);
    }

    /** @return Builder<Competition> */
    private function visibleCompetitions(Event $event): Builder
    {
        return Competition::query()->publiclyVisible()->where('event_id', $event->id)
            ->orderBy('sort_order')->orderBy('name')->orderBy('id');
    }

    /** @return Builder<Competition> */
    private function publicCompetitions(Event $event): Builder
    {
        return $this->visibleCompetitions($event)
            ->with(['event:id,slug,year,status,published_at,officially_closed_at,end_at,registration_privacy_approved', 'requirements:id,competition_id,name,type,applies_to,is_required,allowed_mime_types,maximum_file_size_kb,group_key,group_option,group_part'])
            ->select(['id', 'event_id', 'name', 'slug', 'short_description', 'description', 'registration_type', 'registration_fee_idr', 'quota_policy', 'team_size_configured', 'minimum_members_configured', 'eligibility_configured', 'eligible_school_levels', 'duplicate_registration_policy', 'registration_requirements_confirmed', 'maximum_members_includes_leader', 'substitute_limit', 'substitutes_required', 'substitute_documents_required', 'teacher_advisor_required', 'game_id_required', 'server_zone_id_required', 'instrument_roles_required', 'registration_enabled', 'minimum_members', 'maximum_members', 'registration_opens_at', 'registration_closes_at', 'quota', 'competition_starts_at', 'competition_ends_at', 'guidebook_path', 'status', 'sort_order']);
    }

    /** @return array<string, mixed> */
    private function eventData(?Event $event): ?array
    {
        if ($event === null) {
            return null;
        }

        return [
            'name' => $event->name,
            'slug' => $event->slug,
            'year' => $event->year,
            'organizer' => $event->organizer,
            'description' => $event->description,
            'venue' => $event->venue,
            'startsAt' => $this->isoDate($event->start_at),
            'endsAt' => $this->isoDate($event->end_at),
        ];
    }

    /** @return array<string, mixed> */
    private function competitionCard(Competition $competition): array
    {
        $availability = $this->registrationAvailability->forCompetition($competition);

        return [
            'name' => $competition->name,
            'slug' => $competition->slug,
            'shortDescription' => $competition->short_description,
            'status' => $competition->status->value,
            'registrationFeeIdr' => $competition->registration_fee_idr,
            'eligibleLevels' => $competition->eligibility_configured ? ($competition->eligible_school_levels ?? []) : [],
            'registrationStatus' => $availability['available'] ? 'Pendaftaran dibuka' : $availability['status'],
            'registrationUnavailableReason' => $availability['reason'],
            'registrationAvailable' => $availability['available'],
            'registrationStartUrl' => $availability['available'] ? AuthenticatedDestination::registrationStartUrl($competition) : null,
            'registrationOpensAt' => $this->isoDate($competition->registration_opens_at),
            'registrationClosesAt' => $this->isoDate($competition->registration_closes_at),
            'startsAt' => $this->isoDate($competition->competition_starts_at),
            'endsAt' => $this->isoDate($competition->competition_ends_at),
        ];
    }

    /** @return list<array<string, mixed>> */
    private function timelineData(Event $event, ?int $limit = null): array
    {
        $query = $this->visibleTimelineQuery($event);

        if ($limit !== null) {
            $query->limit($limit);
        }

        return array_values($query->get(['id', 'event_id', 'competition_id', 'title', 'description', 'starts_at', 'ends_at', 'location', 'sort_order', 'sync_key'])
            ->map(fn (Timeline $timeline): array => $this->timelineItemData($timeline))
            ->values()
            ->all());
    }

    /** @return Builder<Timeline> */
    private function visibleTimelineQuery(Event $event): Builder
    {
        return Timeline::query()
            ->where('event_id', $event->id)
            ->where(function (Builder $query) use ($event): void {
                $query->whereNull('competition_id')
                    ->orWhereHas('competition', fn (Builder $competitionQuery) => $competitionQuery
                        ->publiclyVisible()
                        ->where('event_id', $event->id));
            })
            ->with('competition:id,name,slug')
            ->orderByRaw('starts_at ASC NULLS LAST')
            ->orderBy('sort_order')
            ->orderBy('title');
    }

    /** @return array<string, mixed> */
    private function timelineItemData(Timeline $timeline): array
    {
        $startsAt = $timeline->starts_at;
        $endsAt = $timeline->ends_at;
        $jakartaStart = $startsAt?->copy()->setTimezone('Asia/Jakarta');
        $jakartaEnd = $endsAt?->copy()->setTimezone('Asia/Jakarta');
        $dateOnly = ! in_array($timeline->sync_key, ['registration_open', 'registration_close'], true)
            && $jakartaStart !== null
            && $jakartaStart->format('H:i:s') === '00:00:00'
            && ($jakartaEnd === null || $jakartaEnd->format('H:i:s') === '00:00:00');

        if ($dateOnly) {
            $today = now('Asia/Jakarta')->toDateString();
            $startDate = $jakartaStart->toDateString();
            $endDate = $jakartaEnd?->toDateString();
            $status = $startDate > $today
                ? 'upcoming'
                : (($endDate ?? $startDate) < $today ? 'completed' : 'ongoing');
        } else {
            $now = now()->getTimestamp();
            $startTimestamp = $startsAt?->getTimestamp();
            $endTimestamp = $endsAt?->getTimestamp();
            $status = ($endTimestamp !== null && $endTimestamp < $now)
                ? 'completed'
                : ($startTimestamp !== null && $startTimestamp > $now
                    ? 'upcoming'
                    : ($startTimestamp !== null && $endTimestamp === null && $startTimestamp < $now ? 'completed' : 'ongoing'));
        }

        return [
            'title' => $timeline->title,
            'syncKey' => $timeline->sync_key,
            'description' => $timeline->description,
            'startsAt' => $this->isoDate($timeline->starts_at),
            'endsAt' => $this->isoDate($timeline->ends_at),
            'location' => $timeline->location,
            'status' => $status,
            'dateOnly' => $dateOnly,
            'competition' => $timeline->competition?->only(['name', 'slug']),
        ];
    }

    /** @return list<array<string, mixed>> */
    private function announcementData(Event $event, ?int $limit = null): array
    {
        $query = $this->announcementQuery($event)
            ->with('competition:id,name,slug')
            ->orderByDesc('published_at')
            ->orderByDesc('id');

        if ($limit !== null) {
            $query->limit($limit);
        }

        return array_values($query->get(['id', 'event_id', 'competition_id', 'title', 'slug', 'content', 'summary', 'category', 'is_important', 'is_pinned', 'published_at'])
            ->map(fn (Announcement $announcement): array => [
                'title' => $announcement->title,
                'slug' => $announcement->slug,
                'excerpt' => Str::limit(Str::squish($announcement->content), 220),
                'summary' => $announcement->summary,
                'category' => $announcement->category->value,
                'isImportant' => $announcement->is_important,
                'isPinned' => $announcement->is_pinned,
                'publishedAt' => $this->isoDate($announcement->published_at),
                'competition' => $announcement->competition?->only(['name', 'slug']),
            ])
            ->values()
            ->all());
    }

    /** @return Builder<Announcement> */
    private function announcementQuery(Event $event): Builder
    {
        return Announcement::query()->publiclyVisible()->where('event_id', $event->id)
            ->where(fn (Builder $query) => $query->whereNull('competition_id')->orWhereHas('competition', fn (Builder $competitionQuery) => $competitionQuery->publiclyVisible()->where('event_id', $event->id)));
    }

    /**
     * @param  LengthAwarePaginator<int, Announcement>  $paginator
     * @return array<int, array<string, mixed>>
     */
    private function announcementDataFromPaginator(LengthAwarePaginator $paginator): array
    {
        /** @var list<Announcement> $items */
        $items = $paginator->items();
        $result = [];
        foreach ($items as $announcement) {
            $result[] = [
                'title' => $announcement->title,
                'slug' => $announcement->slug,
                'excerpt' => Str::limit(Str::squish($announcement->content), 220),
                'summary' => $announcement->summary,
                'category' => $announcement->category->value,
                'isImportant' => $announcement->is_important,
                'isPinned' => $announcement->is_pinned,
                'publishedAt' => $this->isoDate($announcement->published_at),
                'competition' => $announcement->competition?->only(['name', 'slug']),
            ];
        }

        return $result;
    }

    private function publicGuidebookUrl(?string $path): ?string
    {
        if ($path === null || $path === '' || str_contains($path, '..') || str_starts_with($path, '/')) {
            return null;
        }

        $disk = Storage::disk('public');

        return $disk->exists($path) ? $disk->url($path) : null;
    }

    private function isoDate(?DateTimeInterface $date): ?string
    {
        return $date?->format(DATE_ATOM);
    }

    /** @return array{title: string, description: string, canonical: string, robots: string} */
    private function meta(string $title, string $description, string $robots = 'index,follow'): array
    {
        return [
            'title' => $title,
            'description' => $description,
            'canonical' => url()->current(),
            'robots' => $robots,
        ];
    }
}
