<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\DB;

class AccountRegistrationSetting extends Model
{
    public $incrementing = false;

    protected function casts(): array
    {
        return ['is_open' => 'boolean', 'contacts_published' => 'boolean'];
    }

    public static function isOpen(): bool
    {
        return self::query()->find(1)?->is_open === true;
    }

    public static function contactsPublished(): bool
    {
        return self::query()->find(1)?->contacts_published === true;
    }

    public static function setContactsPublished(User $actor, bool $published): void
    {
        abort_unless($actor->canAccessAdministration(), 403);
        DB::transaction(function () use ($actor, $published): void {
            $setting = self::query()->lockForUpdate()->findOrFail(1);
            if ($setting->contacts_published === $published) {
                return;
            }
            $setting->forceFill(['contacts_published' => $published])->save();
            AdminAudit::create(['user_id' => $actor->id, 'action' => $published ? 'contacts.published' : 'contacts.unpublished',
                'subject_type' => self::class, 'subject_id' => $setting->id]);
        });
    }

    public static function setOpen(User $actor, bool $open): void
    {
        abort_unless($actor->canAccessAdministration(), 403);
        DB::transaction(function () use ($actor, $open): void {
            $setting = self::query()->lockForUpdate()->findOrFail(1);
            if ($setting->is_open === $open) {
                return;
            }
            $setting->forceFill(['is_open' => $open])->save();
            AdminAudit::create(['user_id' => $actor->id, 'action' => $open ? 'account_registration.opened' : 'account_registration.closed',
                'subject_type' => self::class, 'subject_id' => $setting->id]);
        });
    }
}
