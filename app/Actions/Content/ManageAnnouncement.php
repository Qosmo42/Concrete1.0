<?php

namespace App\Actions\Content;

use App\Enums\AnnouncementCategory;
use App\Enums\AnnouncementStatus;
use App\Models\AdminAudit;
use App\Models\Announcement;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class ManageAnnouncement
{
    /** @param array<string, mixed> $input */
    public function create(User $actor, array $input): Announcement
    {
        Gate::forUser($actor)->authorize('create', Announcement::class);
        $data = $this->validate($input);

        return DB::transaction(function () use ($actor, $data): Announcement {
            $item = Announcement::create($data);
            $this->audit($actor, 'announcement.created', $item);

            return $item;
        }, attempts: 3);
    }

    /** @param array<string, mixed> $input */
    public function update(User $actor, Announcement $announcement, array $input): void
    {
        Gate::forUser($actor)->authorize('update', $announcement);
        $data = $this->validate($input, $announcement);
        DB::transaction(function () use ($actor, $announcement, $data): void {
            $item = Announcement::query()->lockForUpdate()->findOrFail($announcement->id);
            $item->fill($data)->save();
            $this->audit($actor, 'announcement.updated', $item);
        }, attempts: 3);
    }

    /** @param array<string, mixed> $input
     * @return array<string, mixed>
     */
    private function validate(array $input, ?Announcement $announcement = null): array
    {
        $input['slug'] = ($input['slug'] ?? null) ?: Str::slug((string) ($input['title'] ?? ''));
        $data = Validator::make($input, [
            'event_id' => ['required', 'integer', 'exists:events,id'],
            'competition_id' => ['nullable', 'integer', Rule::exists('competitions', 'id')->where('event_id', $input['event_id'] ?? null)],
            'title' => ['required', 'string', 'max:200'],
            'slug' => ['required', 'string', 'max:180', 'alpha_dash', Rule::unique('announcements', 'slug')->where(fn ($query) => $query->where('event_id', $input['event_id'] ?? null))->ignore($announcement?->id)],
            'content' => ['required', 'string', 'max:50000'],
            'summary' => ['nullable', 'string', 'max:300'],
            'category' => ['required', Rule::enum(AnnouncementCategory::class)],
            'is_important' => ['boolean'],
            'is_pinned' => ['boolean'],
            'status' => ['required', Rule::enum(AnnouncementStatus::class)],
            'published_at' => ['nullable', 'date'],
        ], [
            'slug.unique' => 'Alamat pengumuman sudah digunakan pada edisi ini. Isi slug yang berbeda.',
            'competition_id.exists' => 'Pilih kompetisi yang berasal dari edisi yang dipilih.',
        ])->validate();
        $data['is_important'] = (bool) ($data['is_important'] ?? false);
        $data['is_pinned'] = (bool) ($data['is_pinned'] ?? false);
        if ($data['status'] === AnnouncementStatus::Published->value) {
            $data['published_at'] ??= now();
        } else {
            $data['published_at'] = null;
        }
        if ($announcement && $announcement->event_id !== (int) $data['event_id']) {
            if ($announcement->competition_id !== null) {
                throw ValidationException::withMessages(['event_id' => 'Pengumuman kompetisi yang sudah dibuat tidak dapat dipindah edisi.']);
            }
        }

        return $data;
    }

    private function audit(User $actor, string $action, Announcement $item): void
    {
        AdminAudit::create(['user_id' => $actor->id, 'action' => $action, 'subject_type' => Announcement::class, 'subject_id' => $item->id]);
    }
}
