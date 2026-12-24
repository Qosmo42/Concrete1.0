<?php

namespace App\Actions\Events;

use App\Enums\EventStatus;
use App\Models\AdminAudit;
use App\Models\Event;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

class ManageEvent
{
    /** @param array<string, mixed> $input */
    public function create(User $actor, array $input): Event
    {
        Gate::forUser($actor)->authorize('create', Event::class);
        $data = $this->validate($input);

        return DB::transaction(function () use ($actor, $data): Event {
            $event = Event::create($data + ['status' => EventStatus::Draft]);
            $this->audit($actor, 'event.created', $event);

            return $event;
        }, attempts: 3);
    }

    /** @param array<string, mixed> $input */
    public function update(User $actor, Event $event, array $input): void
    {
        Gate::forUser($actor)->authorize('update', $event);
        $data = $this->validate($input, $event);
        DB::transaction(function () use ($actor, $event, $data): void {
            $locked = Event::query()->lockForUpdate()->findOrFail($event->id);
            $locked->fill($data)->save();
            $this->audit($actor, 'event.updated', $locked);
        }, attempts: 3);
    }

    public function setPublished(User $actor, Event $event, bool $published): void
    {
        Gate::forUser($actor)->authorize('update', $event);
        DB::transaction(function () use ($actor, $event, $published): void {
            $locked = Event::query()->lockForUpdate()->findOrFail($event->id);
            abort_unless($locked->status === ($published ? EventStatus::Draft : EventStatus::Published), 422);
            $locked->forceFill([
                'status' => $published ? EventStatus::Published : EventStatus::Draft,
                'published_at' => $published ? now() : null,
            ])->save();
            $this->audit($actor, $published ? 'event.published' : 'event.unpublished', $locked);
        }, attempts: 3);
    }

    public function hide(User $actor, Event $event): void
    {
        Gate::forUser($actor)->authorize('update', $event);
        DB::transaction(function () use ($actor, $event): void {
            $locked = Event::query()->lockForUpdate()->findOrFail($event->id);
            abort_if($locked->status === EventStatus::Archived || $locked->officially_closed_at !== null, 422, 'Edisi sudah diarsipkan atau ditutup secara resmi.');
            $previousStatus = $locked->status->value;
            $locked->competitions()->where('registration_enabled', true)->update(['registration_enabled' => false]);
            $locked->forceFill(['status' => EventStatus::Archived])->save();
            $this->audit($actor, 'event.hidden', $locked, ['previous_status' => $previousStatus]);
        }, attempts: 3);
    }

    public function restoreHidden(User $actor, Event $event): void
    {
        Gate::forUser($actor)->authorize('update', $event);
        DB::transaction(function () use ($actor, $event): void {
            $locked = Event::query()->lockForUpdate()->findOrFail($event->id);
            $wasHidden = AdminAudit::query()->where('subject_type', Event::class)->where('subject_id', $locked->id)->where('action', 'event.hidden')->exists();
            abort_unless($locked->status === EventStatus::Archived && $locked->officially_closed_at === null && $wasHidden, 422, 'Edisi ini tidak dapat dipulihkan melalui tindakan ini.');
            $locked->forceFill(['status' => EventStatus::Draft, 'published_at' => null])->save();
            $this->audit($actor, 'event.restored_as_draft', $locked);
        }, attempts: 3);
    }

    /** @param array<string, mixed> $input
     * @return array<string, mixed>
     */
    private function validate(array $input, ?Event $event = null): array
    {
        $input['slug'] = ($input['slug'] ?? null) ?: Str::slug((string) ($input['name'] ?? '').'-'.($input['year'] ?? ''));

        return Validator::make($input, [
            'name' => ['required', 'string', 'max:160'],
            'slug' => ['required', 'string', 'max:180', 'alpha_dash', Rule::unique('events', 'slug')->ignore($event?->id)],
            'year' => ['required', 'integer', 'min:1', 'max:9999', Rule::unique('events', 'year')->ignore($event?->id)],
            'organizer' => ['nullable', 'string', 'max:255'],
            'description' => ['nullable', 'string', 'max:20000'],
            'venue' => ['nullable', 'string', 'max:255'],
            'start_at' => ['nullable', 'date'],
            'end_at' => ['nullable', 'date', 'after_or_equal:start_at'],
        ])->validate();
    }

    /** @param array<string, mixed>|null $metadata */
    private function audit(User $actor, string $action, Event $event, ?array $metadata = null): void
    {
        AdminAudit::create(['user_id' => $actor->id, 'action' => $action, 'subject_type' => Event::class, 'subject_id' => $event->id, 'metadata' => $metadata]);
    }
}
