<?php

namespace App\Http\Controllers\Admin;

use App\Actions\Content\ManageAnnouncement;
use App\Actions\Content\ManageRequirement;
use App\Actions\Content\ManageTimeline;
use App\Http\Controllers\Controller;
use App\Models\Announcement;
use App\Models\Competition;
use App\Models\CompetitionRequirement;
use App\Models\Event;
use App\Models\Timeline;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

class ContentController extends Controller
{
    public function requirements(Request $request): Response
    {
        $competitionId = $request->integer('competition') ?: null;

        return Inertia::render('admin/ContentIndex', [
            'kind' => 'requirements', 'title' => 'Persyaratan perlombaan', 'items' => CompetitionRequirement::query()->with('competition:id,name,event_id')->when($competitionId, fn ($q) => $q->where('competition_id', $competitionId))->orderBy('competition_id')->orderBy('sort_order')->paginate(20)->withQueryString(),
            'competitions' => Competition::query()->with('event:id,name,year')->orderBy('name')->get(['id', 'event_id', 'name']),
            'events' => Event::query()->orderByDesc('year')->get(['id', 'name', 'year']), 'filters' => ['competition' => $competitionId],
        ]);
    }

    public function storeRequirement(Request $request, ManageRequirement $requirements): RedirectResponse
    {
        $item = $requirements->create($request->user(), $request->all());

        return to_route('admin.requirements.index', ['competition' => $item->competition_id])->with('status', 'Persyaratan dibuat. Pastikan kategorinya sudah disetujui penyelenggara.');
    }

    public function updateRequirement(Request $request, Competition $competition, CompetitionRequirement $requirement, ManageRequirement $requirements): RedirectResponse
    {
        $requirements->update($request->user(), $competition, $requirement, $request->all());

        return back()->with('status', 'Persyaratan diperbarui.');
    }

    public function timelines(Request $request): Response
    {
        $eventId = $request->integer('event') ?: null;

        return Inertia::render('admin/ContentIndex', ['kind' => 'timelines', 'title' => 'Jadwal kegiatan',
            'items' => Timeline::query()->with(['event:id,name,year', 'competition:id,name'])->when($eventId, fn ($q) => $q->where('event_id', $eventId))->orderBy('starts_at')->paginate(20)->withQueryString(),
            'events' => Event::query()->orderByDesc('year')->get(['id', 'name', 'year']), 'competitions' => Competition::query()->with('event:id,name,year')->orderBy('name')->get(['id', 'event_id', 'name']), 'filters' => ['event' => $eventId]]);
    }

    public function storeTimeline(Request $request, ManageTimeline $timelines): RedirectResponse
    {
        $timelines->create($request->user(), $request->all());

        return back()->with('status', 'Jadwal disimpan.');
    }

    public function updateTimeline(Request $request, Timeline $timeline, ManageTimeline $timelines): RedirectResponse
    {
        $timelines->update($request->user(), $timeline, $request->all());

        return back()->with('status', 'Jadwal diperbarui.');
    }

    public function announcements(Request $request): Response
    {
        $eventId = $request->integer('event') ?: null;

        return Inertia::render('admin/ContentIndex', ['kind' => 'announcements', 'title' => 'Pengumuman',
            'items' => Announcement::query()->with(['event:id,name,year', 'competition:id,name'])->when($eventId, fn ($q) => $q->where('event_id', $eventId))->orderByDesc('updated_at')->paginate(20)->withQueryString(),
            'events' => Event::query()->orderByDesc('year')->get(['id', 'name', 'year']), 'competitions' => Competition::query()->with('event:id,name,year')->orderBy('name')->get(['id', 'event_id', 'name']), 'filters' => ['event' => $eventId]]);
    }

    public function storeAnnouncement(Request $request, ManageAnnouncement $announcements): RedirectResponse
    {
        $item = $announcements->create($request->user(), $request->all());

        return to_route('admin.announcements.index', ['event' => $item->event_id])->with('status', 'Pengumuman disimpan.');
    }

    public function updateAnnouncement(Request $request, Announcement $announcement, ManageAnnouncement $announcements): RedirectResponse
    {
        $announcements->update($request->user(), $announcement, $request->all());

        return back()->with('status', 'Pengumuman diperbarui.');
    }
}
