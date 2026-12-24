<?php

namespace App\Http\Controllers\Admin;

use App\Actions\Events\ManageEvent;
use App\Http\Controllers\Controller;
use App\Models\Event;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

class EventController extends Controller
{
    public function index(Request $request): Response
    {
        $events = Event::query()->withCount('competitions')
            ->orderByDesc('year')->paginate(15)->withQueryString();

        return Inertia::render('admin/events/Index', ['events' => $events]);
    }

    public function store(Request $request, ManageEvent $events): RedirectResponse
    {
        $events->create($request->user(), $request->all());

        return to_route('admin.events.index')->with('status', 'Edisi event berhasil dibuat sebagai draf.');
    }

    public function update(Request $request, Event $event, ManageEvent $events): RedirectResponse
    {
        $events->update($request->user(), $event, $request->all());

        return back()->with('status', 'Informasi event diperbarui.');
    }

    public function publish(Request $request, Event $event, ManageEvent $events): RedirectResponse
    {
        $events->setPublished($request->user(), $event, true);

        return back()->with('status', 'Event dipublikasikan. Publikasi tidak membuka pendaftaran otomatis.');
    }

    public function unpublish(Request $request, Event $event, ManageEvent $events): RedirectResponse
    {
        $events->setPublished($request->user(), $event, false);

        return back()->with('status', 'Event dikembalikan menjadi draf.');
    }
}
