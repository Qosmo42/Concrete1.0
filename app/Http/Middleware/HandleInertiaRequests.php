<?php

namespace App\Http\Middleware;

use App\Enums\UserRole;
use App\Models\AccountRegistrationSetting;
use App\Models\Announcement;
use App\Models\Event;
use App\Support\AuthenticatedDestination;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;
use Inertia\Middleware;

class HandleInertiaRequests extends Middleware
{
    /**
     * The root template that's loaded on the first page visit.
     *
     * @see https://inertiajs.com/server-side-setup#root-template
     *
     * @var string
     */
    protected $rootView = 'app';

    /**
     * Determines the current asset version.
     *
     * @see https://inertiajs.com/asset-versioning
     */
    public function version(Request $request): ?string
    {
        return parent::version($request);
    }

    /**
     * Define the props that are shared by default.
     *
     * @see https://inertiajs.com/shared-data
     *
     * @return array<string, mixed>
     */
    public function share(Request $request): array
    {
        $user = $request->user();

        return [
            ...parent::share($request),
            'name' => config('app.name'),
            'auth' => [
                'canRegister' => AccountRegistrationSetting::isOpen(),
                'dashboardUrl' => $user === null ? null : AuthenticatedDestination::pathFor($user),
                'user' => $user === null ? null : [
                    'id' => $user->id,
                    'name' => $user->name,
                    'email' => $user->email,
                    'role' => $user->getRawOriginal('role'),
                    'email_verified_at' => $user->email_verified_at?->toISOString(),
                ],
            ],
            'sidebarOpen' => ! $request->hasCookie('sidebar_state') || $request->cookie('sidebar_state') === 'true',
            'flash' => [
                'status' => fn () => $request->session()->get('status'),
            ],
            'participantAnnouncements' => fn (): array => $user?->hasRole(UserRole::Participant)
                ? $this->participantAnnouncements()
                : [],
        ];
    }

    /** @return list<array{title: string, slug: string, publishedAt: string}> */
    private function participantAnnouncements(): array
    {
        $event = Event::query()->publiclyVisible()->orderByDesc('year')->orderByDesc('id')->first(['id']);

        if ($event === null) {
            return [];
        }

        $announcements = Announcement::query()
            ->publiclyVisible()
            ->where('event_id', $event->id)
            ->where(function (Builder $query) use ($event): void {
                $query->whereNull('competition_id')
                    ->orWhereHas('competition', fn (Builder $competition) => $competition
                        ->publiclyVisible()
                        ->where('event_id', $event->id));
            })
            ->orderByDesc('published_at')
            ->orderByDesc('id')
            ->limit(5)
            ->get(['title', 'slug', 'published_at'])
            ->map(fn (Announcement $announcement): array => [
                'title' => $announcement->title,
                'slug' => $announcement->slug,
                'publishedAt' => $announcement->published_at->toIso8601String(),
            ])
            ->all();

        return array_values($announcements);
    }
}
