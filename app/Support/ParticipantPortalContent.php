<?php

namespace App\Support;

use App\Models\Announcement;
use App\Models\Competition;
use App\Models\Event;
use App\Models\Registration;
use App\Models\Timeline;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Collection;

class ParticipantPortalContent
{
    public function event(): ?Event
    {
        return Event::query()->publiclyVisible()->orderByDesc('year')->first();
    }

    public function registration(?Event $event): ?Registration
    {
        if ($event === null || auth()->id() === null) {
            return null;
        }

        return Registration::query()->where('user_id', auth()->id())->retentionAccessible()
            ->whereHas('competition', fn (Builder $query) => $query->where('event_id', $event->id))
            ->with(['competition.event', 'competition.requirements', 'members', 'documents.requirement', 'documents.member', 'statusHistory'])
            ->latest('updated_at')->first();
    }

    /** @return Collection<int, Timeline> */
    public function timelines(Event $event, ?Registration $registration): Collection
    {
        return Timeline::query()->where('event_id', $event->id)
            ->where(function (Builder $query) use ($registration): void {
                $query->whereNull('competition_id');
                if ($registration !== null) {
                    $query->orWhereHas('competition', fn (Builder $competition) => $competition
                        ->publiclyVisible()->whereKey($registration->competition_id));
                }
            })
            ->with('competition:id,name')
            ->orderByRaw('starts_at ASC NULLS LAST')->orderBy('sort_order')->orderBy('id')->get();
    }

    /** @return Builder<Announcement> */
    public function announcements(Event $event): Builder
    {
        return Announcement::query()->publiclyVisible()->where('event_id', $event->id)
            ->where(fn (Builder $query) => $query->whereNull('competition_id')
                ->orWhereHas('competition', fn (Builder $competition) => $competition->publiclyVisible()->where('event_id', $event->id)))
            ->with('competition:id,name')
            ->orderByDesc('is_pinned')->orderByDesc('is_important')->orderByDesc('published_at')->orderByDesc('id');
    }

    public static function competitionArt(?string $slug): ?string
    {
        return match ($slug) {
            'plai-flaghunt' => 'ctf-hero.png',
            'plaithon' => 'hackathon-hero.png',
            'plai-clash' => 'mlbb-hero.png',
            'plai-sonic' => 'band-hero.png',
            default => null,
        };
    }

    public static function teamSizeLabel(Competition $competition): string
    {
        $teamSize = ($competition->minimum_members && $competition->maximum_members
            ? ($competition->minimum_members === $competition->maximum_members ? (string) $competition->minimum_members : $competition->minimum_members.'–'.$competition->maximum_members).' peserta'
            : ($competition->maximum_members ? 'Maks. '.$competition->maximum_members.' peserta' : 'Menyusul'));

        if ($competition->substitute_limit) {
            $teamSize = str_replace(' peserta', ' pemain inti', $teamSize);
            $teamSize .= ' + '.($competition->substitute_limit === 1 ? '' : 'maks. ').$competition->substitute_limit.' cadangan'.($competition->substitutes_required ? '' : ' opsional');
        }

        return $teamSize;
    }

    public static function feeLabel(Competition $competition): string
    {
        return $competition->registration_fee_idr === 0
            ? 'Gratis'
            : ($competition->registration_fee_idr === null ? 'Menyusul' : 'Rp'.number_format($competition->registration_fee_idr, 0, ',', '.'));
    }
}
