<?php

namespace App\Actions\Content;

use App\Models\AdminAudit;
use App\Models\Competition;
use App\Models\Event;
use App\Models\Timeline;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Validator;

class ManageTimeline
{
    /** @param array<string, mixed> $input */
    public function create(User $actor, array $input): Timeline
    {
        Gate::forUser($actor)->authorize('create', Timeline::class);
        $data = $this->validate($input);

        return DB::transaction(function () use ($actor, $data): Timeline {
            Event::query()->whereKey($data['event_id'])->lockForUpdate()->firstOrFail();
            $item = Timeline::create($data);
            $this->audit($actor, 'timeline.created', $item);

            return $item;
        }, attempts: 3);
    }

    /** @param array<string, mixed> $input */
    public function update(User $actor, Timeline $timeline, array $input): void
    {
        Gate::forUser($actor)->authorize('update', $timeline);
        $data = $this->validate($input);
        DB::transaction(function () use ($actor, $timeline, $data): void {
            Event::query()->whereKey([$timeline->event_id, $data['event_id']])->orderBy('id')->lockForUpdate()->get();
            $item = Timeline::query()->lockForUpdate()->findOrFail($timeline->id);
            abort_unless($item->event_id === $timeline->event_id, 409, 'Jadwal telah berubah. Muat ulang halaman dan coba lagi.');
            $item->fill($data)->save();
            $this->audit($actor, 'timeline.updated', $item);
        }, attempts: 3);
    }

    /** @param array<string, mixed> $input
     * @return array<string, mixed>
     */
    private function validate(array $input): array
    {
        $data = Validator::make($input, [
            'event_id' => ['required', 'integer', 'exists:events,id'],
            'competition_id' => ['nullable', 'integer'],
            'title' => ['required', 'string', 'max:200'],
            'description' => ['nullable', 'string', 'max:10000'],
            'starts_at' => ['nullable', 'date'],
            'ends_at' => ['nullable', 'date', 'after_or_equal:starts_at'],
            'location' => ['nullable', 'string', 'max:255'],
            'sort_order' => ['required', 'integer', 'min:0', 'max:32767'],
        ])->validate();
        if (($data['competition_id'] ?? null) !== null) {
            abort_unless(Competition::query()->whereKey($data['competition_id'])->where('event_id', $data['event_id'])->exists(), 422, 'Perlombaan harus berasal dari edisi event yang sama.');
        }

        return $data;
    }

    private function audit(User $actor, string $action, Timeline $item): void
    {
        AdminAudit::create(['user_id' => $actor->id, 'action' => $action, 'subject_type' => Timeline::class, 'subject_id' => $item->id]);
    }
}
