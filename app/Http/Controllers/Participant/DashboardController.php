<?php

namespace App\Http\Controllers\Participant;

use App\Enums\RegistrationStatus;
use App\Http\Controllers\Controller;
use App\Models\Competition;
use App\Models\Event;
use App\Models\Registration;
use App\Models\Timeline;
use App\Models\User;
use App\Services\RegistrationAvailability;
use DateTimeInterface;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

class DashboardController extends Controller
{
    public function __invoke(Request $request, RegistrationAvailability $availability): Response
    {
        $participant = $request->user();
        abort_unless($participant instanceof User, 403);
        $userId = $participant->id;

        $rawCounts = Registration::query()
            ->where('user_id', $userId)
            ->retentionAccessible()
            ->selectRaw('status, COUNT(*) AS aggregate')
            ->groupBy('status')
            ->pluck('aggregate', 'status');

        $counts = [];
        foreach (RegistrationStatus::cases() as $status) {
            $counts[$status->value] = (int) $rawCounts->get($status->value, 0);
        }

        $recentRegistrations = Registration::query()
            ->where('user_id', $userId)
            ->retentionAccessible()
            ->with([
                'competition:id,event_id,name,slug,status,registration_type,registration_fee_idr,quota_policy,team_size_configured,minimum_members_configured,eligibility_configured,eligible_school_levels,duplicate_registration_policy,registration_requirements_confirmed,maximum_members_includes_leader,substitute_limit,substitutes_required,substitute_documents_required,teacher_advisor_required,game_id_required,server_zone_id_required,instrument_roles_required,registration_enabled,registration_opens_at,registration_closes_at,quota,minimum_members,maximum_members',
                'competition.event:id,name,year,status,published_at,end_at,registration_privacy_approved',
                'competition.requirements:id,competition_id,type,is_required,allowed_mime_types,maximum_file_size_kb',
            ])
            ->orderByDesc('updated_at')
            ->orderByDesc('id')
            ->limit(2)
            ->get(['id', 'competition_id', 'registration_code', 'team_name', 'status', 'submitted_at', 'created_at', 'updated_at', 'review_notes'])
            ->map(fn (Registration $registration): array => $this->registrationData($registration, $availability))
            ->values()
            ->all();

        $actionRequired = Registration::query()
            ->where('user_id', $userId)
            ->retentionAccessible()
            ->whereIn('status', [RegistrationStatus::Draft->value, RegistrationStatus::RevisionRequired->value])
            ->with([
                'competition:id,event_id,name,slug,status,registration_type,registration_fee_idr,quota_policy,team_size_configured,minimum_members_configured,eligibility_configured,eligible_school_levels,duplicate_registration_policy,registration_requirements_confirmed,maximum_members_includes_leader,substitute_limit,substitutes_required,substitute_documents_required,teacher_advisor_required,game_id_required,server_zone_id_required,instrument_roles_required,registration_enabled,registration_opens_at,registration_closes_at,quota,minimum_members,maximum_members',
                'competition.event:id,name,year,status,published_at,end_at,registration_privacy_approved',
                'competition.requirements:id,competition_id,type,is_required,allowed_mime_types,maximum_file_size_kb',
            ])
            ->orderByDesc('updated_at')
            ->orderByDesc('id')
            ->limit(5)
            ->get(['id', 'competition_id', 'registration_code', 'team_name', 'status', 'submitted_at', 'created_at', 'updated_at', 'review_notes'])
            ->map(fn (Registration $registration): array => $this->registrationData($registration, $availability))
            ->all();

        $event = Event::query()
            ->publiclyVisible()
            ->orderByDesc('year')
            ->orderByDesc('id')
            ->first(['id', 'name', 'year']);
        $hasCurrentRegistration = $event !== null && Registration::query()
            ->where('user_id', $userId)
            ->whereHas('competition', fn (Builder $query) => $query->where('event_id', $event->id))
            ->exists();

        $availableCompetitions = $event && ! $hasCurrentRegistration
            ? Competition::query()
                ->publiclyVisible()
                ->where('event_id', $event->id)
                ->with(['event:id,year,status,published_at,end_at', 'requirements:id,competition_id,type,is_required,allowed_mime_types,maximum_file_size_kb'])
                ->orderBy('sort_order')
                ->orderBy('name')
                ->get(['id', 'event_id', 'name', 'slug', 'status', 'registration_type', 'registration_opens_at', 'registration_closes_at', 'quota', 'minimum_members', 'maximum_members'])
                ->filter(fn (Competition $competition): bool => $availability->forCompetition($competition)['available'])
                ->map(fn (Competition $competition): array => ['name' => $competition->name, 'slug' => $competition->slug])
                ->values()
                ->all()
            : [];

        return Inertia::render('participant/Dashboard', [
            'summary' => [
                'total' => array_sum($counts),
                'byStatus' => $counts,
                'scope' => 'all_editions',
            ],
            'recentRegistrations' => $recentRegistrations,
            'actionRequired' => $actionRequired,
            'upcomingSchedules' => $event ? $this->upcomingSchedules($event) : [],
            'activeEvent' => $event ? ['name' => $event->name, 'year' => $event->year] : null,
            'availableCompetitions' => $availableCompetitions,
            'registrationActivationPending' => ! $hasCurrentRegistration && $availableCompetitions === [],
            'hasCurrentRegistration' => $hasCurrentRegistration,
        ]);
    }

    /** @return list<array{id: int, title: string, description: ?string, startsAt: ?string, endsAt: ?string, dateOnly: bool, location: ?string, competition: array{name: string, slug: string}|null}> */
    private function upcomingSchedules(Event $event): array
    {
        $rows = Timeline::query()
            ->where('event_id', $event->id)
            ->whereNotNull('starts_at')
            ->where(function (Builder $query): void {
                $query->where('starts_at', '>=', now()->startOfDay())
                    ->orWhere('ends_at', '>=', now());
            })
            ->where(function (Builder $query) use ($event): void {
                $query->whereNull('competition_id')
                    ->orWhereHas('competition', fn (Builder $competition) => $competition
                        ->publiclyVisible()
                        ->where('event_id', $event->id));
            })
            ->with('competition:id,name,slug')
            ->orderBy('starts_at')
            ->limit(2)
            ->get(['id', 'competition_id', 'title', 'description', 'starts_at', 'ends_at', 'location', 'sync_key'])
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
                'competition' => $timeline->competition ? [
                    'name' => $timeline->competition->name,
                    'slug' => $timeline->competition->slug,
                ] : null,
            ])
            ->all();

        return array_values($rows);
    }

    private function isoDate(?DateTimeInterface $date): ?string
    {
        return $date?->format(DATE_ATOM);
    }

    /** @return array<string, mixed> */
    private function registrationData(Registration $registration, RegistrationAvailability $availability): array
    {
        $availabilityState = $availability->forCompetition($registration->competition);
        $editableStatus = in_array($registration->status, [RegistrationStatus::Draft, RegistrationStatus::RevisionRequired], true);

        return [
            'id' => $registration->id,
            'code' => $registration->registration_code,
            'teamName' => $registration->team_name,
            'status' => $registration->status->value,
            'submittedAt' => $this->isoDate($registration->submitted_at),
            'updatedAt' => $this->isoDate($registration->updated_at),
            'reviewNotes' => $registration->status === RegistrationStatus::RevisionRequired ? $registration->review_notes : null,
            'canContinue' => $editableStatus && $availabilityState['available'],
            'actionBlockedReason' => $editableStatus && ! $availabilityState['available'] ? $availabilityState['reason'] : null,
            'competition' => [
                'name' => $registration->competition->name,
                'slug' => $registration->competition->slug,
            ],
            'eventYear' => $registration->competition->event->year,
        ];
    }
}
