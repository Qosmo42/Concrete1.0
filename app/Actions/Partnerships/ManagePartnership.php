<?php

namespace App\Actions\Partnerships;

use App\Models\AdminAudit;
use App\Models\Event;
use App\Models\EventPartner;
use App\Models\PartnershipCategory;
use App\Models\User;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Throwable;

class ManagePartnership
{
    /** @param array<string, mixed> $input */
    public function saveCategory(User $actor, Event $event, ?PartnershipCategory $category, array $input): PartnershipCategory
    {
        Gate::forUser($actor)->authorize('update', $event);
        if ($category !== null) {
            abort_unless($event->partnershipCategories()->whereKey($category->id)->exists(), 404);
        }
        $unique = Rule::unique('partnership_categories')->where('event_id', $event->id);
        if ($category !== null) {
            $unique->ignore($category);
        }
        $data = Validator::make($input, [
            'name' => ['required', 'string', 'max:120', $unique],
            'visual_priority' => ['required', 'integer', 'between:1,3'],
            'display_order' => ['required', 'integer', 'between:0,9999'],
            'is_active' => ['required', 'boolean'],
        ])->validate();

        return DB::transaction(function () use ($actor, $event, $category, $data): PartnershipCategory {
            $item = $category === null ? $event->partnershipCategories()->make() : $event->partnershipCategories()->lockForUpdate()->findOrFail($category->id);
            $item->fill($data)->save();
            $this->audit($actor, $category === null ? 'partner_category.created' : 'partner_category.updated', $item, ['active' => $item->is_active]);

            return $item;
        }, attempts: 3);
    }

    public function deleteCategory(User $actor, Event $event, PartnershipCategory $category): void
    {
        Gate::forUser($actor)->authorize('update', $event);
        DB::transaction(function () use ($actor, $event, $category): void {
            $item = $event->partnershipCategories()->lockForUpdate()->findOrFail($category->id);
            if ($item->partners()->exists()) {
                throw ValidationException::withMessages(['category' => 'Pindahkan partner ke kategori lain sebelum menghapus kategori ini.']);
            }
            $item->delete();
            $this->audit($actor, 'partner_category.deleted', $item);
        }, attempts: 3);
    }

    /** @param array<string, mixed> $input */
    public function savePartner(User $actor, Event $event, ?EventPartner $partner, array $input): EventPartner
    {
        Gate::forUser($actor)->authorize('update', $event);
        if ($partner !== null) {
            abort_unless($event->partners()->whereKey($partner->id)->exists(), 404);
        }
        $dimension = (int) config('collectiva.logo_max_dimension');
        $data = Validator::make($input, [
            'name' => ['required', 'string', 'max:160'],
            'website_url' => ['nullable', 'string', 'max:2048', 'url:http,https'],
            'description' => ['nullable', 'string', 'max:500'],
            'display_order' => ['required', 'integer', 'between:0,9999'],
            'partnership_category_id' => ['required', 'integer', Rule::exists(PartnershipCategory::class, 'id')->where('event_id', $event->id)],
            'is_published' => ['required', 'boolean'],
            'logo' => ['bail', $partner ? 'nullable' : 'required', 'file', 'max:'.config('collectiva.logo_max_kb'), 'extensions:png,webp,jpg,jpeg', 'mimetypes:image/png,image/jpeg,image/webp', "dimensions:min_width=1,min_height=1,max_width=$dimension,max_height=$dimension"],
        ])->validate();
        $file = $data['logo'] ?? null;
        unset($data['logo']);
        $disk = Storage::disk('partner-logos');
        $replacement = null;
        if ($file instanceof UploadedFile) {
            $extension = match ($file->getMimeType()) {
                'image/png' => 'png',
                'image/jpeg' => 'jpg',
                'image/webp' => 'webp',
                default => throw ValidationException::withMessages(['logo' => 'Pilih gambar PNG, JPEG, atau WebP.']),
            };
            $replacement = (string) Str::uuid().'.'.$extension;
            $disk->putFileAs('', $file, $replacement);
            $data['logo_path'] = $replacement;
        }

        try {
            [$item, $oldPath] = DB::transaction(function () use ($actor, $event, $partner, $data): array {
                $item = $partner === null ? $event->partners()->make() : $event->partners()->lockForUpdate()->findOrFail($partner->id);
                $oldPath = $item->exists ? $item->logo_path : null;
                $item->fill($data)->save();
                $this->audit($actor, $partner === null ? 'partner.created' : 'partner.updated', $item, ['published' => $item->is_published, 'logo_changed' => isset($data['logo_path'])]);

                return [$item, $oldPath];
            }, attempts: 3);
        } catch (Throwable $exception) {
            if ($replacement !== null) {
                $disk->delete($replacement);
            }
            throw $exception;
        }
        if ($replacement !== null && $oldPath !== null) {
            $disk->delete($oldPath);
        }

        return $item;
    }

    public function deletePartner(User $actor, Event $event, EventPartner $partner): void
    {
        Gate::forUser($actor)->authorize('update', $event);
        $oldPath = DB::transaction(function () use ($actor, $event, $partner): string {
            $item = $event->partners()->lockForUpdate()->findOrFail($partner->id);
            $item->delete();
            $this->audit($actor, 'partner.deleted', $item);

            return $item->logo_path;
        }, attempts: 3);
        Storage::disk('partner-logos')->delete($oldPath);
    }

    /** @param array<string, bool> $metadata */
    private function audit(User $actor, string $action, Model $item, array $metadata = []): void
    {
        AdminAudit::create(['user_id' => $actor->id, 'subject_type' => $item::class, 'subject_id' => $item->getKey(), 'action' => $action, 'metadata' => $metadata]);
    }
}
