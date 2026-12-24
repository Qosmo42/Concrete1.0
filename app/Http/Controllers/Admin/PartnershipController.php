<?php

namespace App\Http\Controllers\Admin;

use App\Actions\Partnerships\ManagePartnership;
use App\Http\Controllers\Controller;
use App\Models\Event;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;
use Symfony\Component\HttpFoundation\StreamedResponse;

class PartnershipController extends Controller
{
    public function index(Request $request): Response
    {
        $this->authorize('create', Event::class);
        $events = Event::query()->orderByDesc('year')->orderByDesc('id')->get(['id', 'name', 'year']);
        $event = $request->has('event') ? $events->find($request->integer('event')) : $events->first();
        abort_if($request->has('event') && ! $event, 404);
        $filters = $request->validate([
            'q' => ['nullable', 'string', 'max:160'],
            'category' => ['nullable', 'integer'],
            'visibility' => ['nullable', Rule::in(['draft', 'published'])],
        ]);
        $partners = $event?->partners()
            ->when(filled($filters['q'] ?? null), fn ($q) => $q->whereLike('name', '%'.$filters['q'].'%'))
            ->when($filters['category'] ?? null, fn ($q, $category) => $q->where('partnership_category_id', $category))
            ->when($filters['visibility'] ?? null, fn ($q, $visibility) => $q->where('is_published', $visibility === 'published'))
            ->orderBy('display_order')->orderBy('id')->paginate(24)->withQueryString();

        return Inertia::render('admin/partners/Index', [
            'events' => $events, 'eventId' => $event?->id, 'categories' => $event?->partnershipCategories()->get() ?? [],
            'partners' => $partners, 'filters' => $filters,
            'maxKb' => config('collectiva.logo_max_kb'), 'maxDimension' => config('collectiva.logo_max_dimension'),
        ]);
    }

    public function category(Request $request, Event $event, ManagePartnership $partnerships, ?int $category = null): RedirectResponse
    {
        $item = $category === null ? null : $event->partnershipCategories()->findOrFail($category);
        $partnerships->saveCategory($request->user(), $event, $item, $request->all());

        return back()->with('status', 'Kategori tersimpan.');
    }

    public function deleteCategory(Request $request, Event $event, int $category, ManagePartnership $partnerships): RedirectResponse
    {
        $partnerships->deleteCategory($request->user(), $event, $event->partnershipCategories()->findOrFail($category));

        return back()->with('status', 'Kategori dihapus.');
    }

    public function save(Request $request, Event $event, ManagePartnership $partnerships, ?int $partner = null): RedirectResponse
    {
        $item = $partner === null ? null : $event->partners()->findOrFail($partner);
        $partnerships->savePartner($request->user(), $event, $item, $request->all());

        return back()->with('status', 'Informasi partner tersimpan.');
    }

    public function destroy(Request $request, Event $event, int $partner, ManagePartnership $partnerships): RedirectResponse
    {
        $partnerships->deletePartner($request->user(), $event, $event->partners()->findOrFail($partner));

        return back()->with('status', 'Partner dihapus.');
    }

    public function logo(Event $event, int $partner): StreamedResponse
    {
        $this->authorize('update', $event);

        return $event->partners()->findOrFail($partner)->logoResponse();
    }
}
