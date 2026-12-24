<?php

namespace App\Http\Controllers\Admin;

use App\Enums\RegistrationStatus;
use App\Http\Controllers\Controller;
use App\Models\AdminAudit;
use App\Models\Competition;
use App\Models\Event;
use App\Models\Registration;
use App\Services\RegistrationAvailability;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

class DashboardController extends Controller
{
    public function __invoke(Request $request, RegistrationAvailability $availability): Response
    {
        $eventId = $request->integer('event') ?: null;
        $events = Event::query()->orderByDesc('year')->get(['id', 'name', 'year', 'status']);
        $selectedEvent = $eventId === null
            ? $events->first()
            : $events->firstWhere('id', $eventId);

        $registrations = Registration::query()
            ->whereHas('competition', fn ($query) => $query->where('event_id', $selectedEvent?->id));
        $counts = (clone $registrations)->selectRaw('status, count(*) as aggregate')->groupBy('status')->pluck('aggregate', 'status');

        return Inertia::render('admin/Dashboard', [
            'events' => $events,
            'selectedEventId' => $selectedEvent?->id,
            'summary' => collect(RegistrationStatus::cases())->mapWithKeys(fn (RegistrationStatus $status) => [$status->value => (int) ($counts[$status->value] ?? 0)])->put('total', (int) $counts->sum()),
            'competitionCount' => $selectedEvent ? Competition::query()->where('event_id', $selectedEvent->id)->count() : 0,
            'publishedCompetitions' => $selectedEvent ? Competition::query()->where('event_id', $selectedEvent->id)->where('status', 'published')->count() : 0,
            'readiness' => $selectedEvent ? Competition::query()->with(['event', 'requirements'])->where('event_id', $selectedEvent->id)->orderBy('sort_order')->get()->map(fn (Competition $competition) => ['id' => $competition->id, 'name' => $competition->name, 'published' => $competition->status->value === 'published', 'registration' => $availability->forCompetition($competition)]) : [],
            'queueCount' => (clone $registrations)->where('status', RegistrationStatus::Submitted->value)->count(),
            'upcoming' => $selectedEvent?->timelines()->whereNotNull('starts_at')->where('starts_at', '>=', now()->startOfDay())->orderBy('starts_at')->limit(5)->get(['id', 'title', 'starts_at']),
            'activity' => AdminAudit::query()->with('user:id,name')->latest('created_at')->limit(8)->get(['id', 'user_id', 'action', 'subject_type', 'subject_id', 'created_at']),
        ]);
    }
}
