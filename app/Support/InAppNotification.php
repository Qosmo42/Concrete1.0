<?php

namespace App\Support;

use App\Models\ProgramMember;
use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;

class InAppNotification
{
    public const EVENTS = ['reward_claim_status', 'referral_status', 'mission_status', 'checkin_reminder', 'mission_reminder', 'new_reward'];

    public static function send(int $memberId, string $event, string $key, array $payload): void
    {
        if (config('hai_phase2.notifications_enabled') !== true) {
            return;
        }
        abort_unless(in_array($event, self::EVENTS, true)
            && strlen($key) <= 191 && ! array_diff(array_keys($payload), ['resource_id', 'status', 'date', 'due_at', 'reward_type']), 500);
        foreach ($payload as $field => $value) {
            abort_unless(is_string($value) && strlen($value) <= 64, 500);
            if ($field === 'resource_id') {
                abort_unless(preg_match('/\A'.PublicId::PATTERN.'\z/', $value), 500);
            }
        }
        DB::transaction(function () use ($memberId, $event, $key, $payload): void {
            $member = ProgramMember::query()->forKol()->accessible()->whereKey($memberId)->lockForUpdate()->first();
            if ($member === null) {
                return;
            }
            $user = User::query()->whereKey($member->user_id)->lockForUpdate()->first();
            if ($user === null || $user->status !== 'active' || $user->role !== User::MEMBER) {
                return;
            }
            $member->setRelation('user', $user);
            if (in_array($event, ['checkin_reminder', 'mission_reminder'], true) && ! self::reminderEligible($member, $event, $payload)) {
                return;
            }
            if (DB::table('notifications')->where('program_member_id', $memberId)->where('event_key', $key)->exists()) {
                return;
            }
            DB::table('notifications')->insert([
                'program_member_id' => $memberId, 'event_type' => $event, 'event_key' => $key,
                'channel' => 'in_app', 'payload_json' => json_encode($payload, JSON_THROW_ON_ERROR),
                'status' => 'delivered', 'scheduled_at' => now(), 'sent_at' => now(),
            ]);
        }, 3);
    }

    public static function publicPayload(string $json): array
    {
        try {
            $payload = json_decode($json, true, flags: JSON_THROW_ON_ERROR);
        } catch (\JsonException) {
            return [];
        }
        if (! is_array($payload)) {
            return [];
        }
        $result = [];
        foreach (array_intersect_key($payload, array_flip(['resource_id', 'status', 'date', 'due_at', 'reward_type'])) as $field => $value) {
            if (! is_string($value) || strlen($value) > 64) {
                continue;
            }
            $valid = match ($field) {
                'resource_id' => preg_match('/\A'.PublicId::PATTERN.'\z/', $value),
                'status' => in_array($value, ['pending_verification', 'issued', 'rejected', 'cancelled', 'reversed',
                    'fulfilled', 'expired', 'submitted', 'under_review', 'approved', 'joined', 'revision', 'published'], true),
                'date' => preg_match('/\A\d{4}-\d{2}-\d{2}\z/', $value),
                'due_at' => preg_match('/\A\d{4}-\d{2}-\d{2}[T ][0-9:.+Z-]{8,30}\z/', $value),
                'reward_type' => in_array($value, ['voucher', 'discount', 'gift', 'platform_voucher'], true),
            };
            if ($valid) {
                $result[$field] = $value;
            }
        }

        return $result;
    }

    public static function reminderEligible(ProgramMember $member, string $event, array $payload): bool
    {
        if (config('hai_phase2.reminders_enabled') !== true || $member->status !== 'active') {
            return false;
        }
        $local = CarbonImmutable::now($member->program->timezone);
        $date = $local->toDateString();
        $policy = MemberConsent::policy('program_terms');
        if ($date < $member->start_date || $date > $member->end_date || ! MemberConsent::accepted($member->user, 'program_terms', $policy['version'])) {
            return false;
        }
        $preferences = DB::table('notification_preferences')->where('program_member_id', $member->id)->lockForUpdate()->first();
        if ($event === 'checkin_reminder') {
            return $preferences?->checkin_reminders && ($payload['date'] ?? '') === $date
                && $local->hour === (int) ($preferences->reminder_hour ?? config('hai_phase2.checkin_reminder_hour'))
                && ! DB::table('daily_checkins')->where('program_member_id', $member->id)->where('checkin_date', $date)->exists();
        }

        return $preferences?->mission_reminders && DB::table('mission_assignments as a')->join('missions as m', 'm.id', '=', 'a.mission_id')
            ->where('a.program_member_id', $member->id)->where('m.program_id', $member->program_id)
            ->where('a.public_id', $payload['resource_id'] ?? '')->where('a.due_at', $payload['due_at'] ?? '')
            ->whereIn('a.status', ['to_do', 'revision'])->where('a.due_at', '>', now())
            ->where('a.due_at', '<=', now()->addHours((int) config('hai_phase2.mission_reminder_hours')))->exists();
    }
}
