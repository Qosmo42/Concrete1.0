<?php

namespace App\Http\Controllers\Admin;

use App\Actions\Competitions\ManageCompetition;
use App\Actions\Competitions\SetRegistrationActivation;
use App\Http\Controllers\Controller;
use App\Models\Competition;
use App\Models\Event;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

class CompetitionController extends Controller
{
    public function index(Request $request): Response
    {
        $events = Event::query()->orderByDesc('year')->get(['id', 'name', 'year']);
        $query = Competition::query()->with('event:id,name,year')->withCount('registrations');
        if ($request->filled('event')) {
            $query->where('event_id', $request->integer('event'));
        }

        return Inertia::render('admin/competitions/Index', ['competitions' => $query->orderBy('event_id')->orderBy('sort_order')->paginate(15)->withQueryString(), 'events' => $events, 'filters' => $request->only('event')]);
    }

    public function store(Request $request, ManageCompetition $competitions): RedirectResponse
    {
        $competition = $competitions->create($request->user(), $request->all());

        return to_route('admin.competitions.index', ['event' => $competition->event_id])->with('status', 'Perlombaan dibuat sebagai draf.');
    }

    public function update(Request $request, Competition $competition, ManageCompetition $competitions): RedirectResponse
    {
        $competitions->update($request->user(), $competition, $request->all());

        return back()->with('status', 'Informasi perlombaan diperbarui.');
    }

    public function publish(Request $request, Competition $competition, ManageCompetition $competitions): RedirectResponse
    {
        $competitions->setPublished($request->user(), $competition, true);

        return back()->with('status', 'Informasi perlombaan dipublikasikan. Pendaftaran tetap mengikuti pemeriksaan kesiapan.');
    }

    public function unpublish(Request $request, Competition $competition, ManageCompetition $competitions): RedirectResponse
    {
        $competitions->setPublished($request->user(), $competition, false);

        return back()->with('status', 'Perlombaan dikembalikan menjadi draf.');
    }

    public function activateRegistration(Request $request, Competition $competition, SetRegistrationActivation $activation): RedirectResponse
    {
        $activation->activate($request->user(), $competition);

        return back()->with('status', 'Pendaftaran lomba diaktifkan sesuai periode yang disetujui.');
    }

    public function deactivateRegistration(Request $request, Competition $competition, SetRegistrationActivation $activation): RedirectResponse
    {
        $activation->deactivate($request->user(), $competition);

        return back()->with('status', 'Pendaftaran lomba ditutup. Riwayat peserta tetap tersimpan.');
    }
}
