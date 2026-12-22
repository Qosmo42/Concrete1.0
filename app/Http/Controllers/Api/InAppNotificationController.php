<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Support\AuditLog;
use App\Support\InAppNotification;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class InAppNotificationController extends Controller
{
    private const FIELDS = ['public_id as id', 'event_type', 'payload_json', 'read_at', 'sent_at'];

    public function index(Request $request, string $membership): JsonResponse
    {
        $member = $request->user()->accessibleMembership($membership);
        $data = $request->validate(['read' => ['sometimes', 'in:all,read,unread']]);
        $base = $this->query($member->id);
        $unread = (clone $base)->whereNull('read_at')->count();
        $query = $base->when(($data['read'] ?? '') === 'unread', fn ($query) => $query->whereNull('read_at'))
            ->when(($data['read'] ?? '') === 'read', fn ($query) => $query->whereNotNull('read_at'));
        $results = $query->orderByDesc('notifications.id')->simplePaginate(25, self::FIELDS);
        $results->through(function ($notification) {
            $notification->payload = InAppNotification::publicPayload($notification->payload_json);
            unset($notification->payload_json);

            return $notification;
        });

        return response()->json(['notifications' => $results, 'unread_count' => $unread]);
    }

    public function update(Request $request, string $membership, string $notification): JsonResponse
    {
        $member = $request->user()->accessibleMembership($membership);
        $data = $request->validate(['read' => ['required', 'boolean']]);

        return DB::transaction(function () use ($member, $notification, $data): JsonResponse {
            $record = $this->query($member->id)->where('public_id', $notification)->lockForUpdate()->first();
            abort_if($record === null, 404);
            $readAt = $data['read'] ? ($record->read_at ?? now()->toDateTimeString()) : null;
            DB::table('notifications')->where('id', $record->id)->update(['read_at' => $readAt]);

            return response()->json(['data' => ['id' => $record->public_id, 'read_at' => $readAt]]);
        }, 3);
    }

    public function readAll(Request $request, string $membership): JsonResponse
    {
        $member = $request->user()->accessibleMembership($membership);
        $this->query($member->id)->whereNull('read_at')->update(['read_at' => now()]);

        return response()->json(['unread_count' => 0]);
    }

    public function preferences(Request $request, string $membership): JsonResponse
    {
        $member = $request->user()->accessibleMembership($membership);
        $record = DB::table('notification_preferences')->where('program_member_id', $member->id)->first();

        return response()->json(['data' => ['checkin_reminders' => (bool) ($record->checkin_reminders ?? false),
            'mission_reminders' => (bool) ($record->mission_reminders ?? false),
            'channel' => 'in_app', 'reminder_hour' => (int) ($record->reminder_hour ?? 18),
            'channel_consented' => false]]);
    }

    public function updatePreferences(Request $request, string $membership): JsonResponse
    {
        $member = $request->user()->accessibleMembership($membership);
        $data = $request->validate(['checkin_reminders' => ['required', 'boolean'], 'mission_reminders' => ['required', 'boolean'],
            'channel' => ['sometimes', 'in:in_app'], 'reminder_hour' => ['sometimes', 'integer', 'between:0,23'],
            'channel_consented' => ['sometimes', 'boolean']]);
        unset($data['channel'], $data['channel_consented']);
        DB::transaction(function () use ($request, $member, $data): void {
            DB::table('program_members')->where('id', $member->id)->lockForUpdate()->first();
            $previous = DB::table('notification_preferences')->where('program_member_id', $member->id)->first();
            DB::table('notification_preferences')->updateOrInsert(['program_member_id' => $member->id], $data);
            AuditLog::record($request->user()->id, 'notification_preferences.updated', 'program_member', $member->id,
                'Member in-app reminder preferences.', $previous ? [
                    'checkin_reminders' => (bool) $previous->checkin_reminders, 'mission_reminders' => (bool) $previous->mission_reminders,
                ] : [], $data);
        }, 3);

        return $this->preferences($request, $membership);
    }

    private function query(int $member): Builder
    {
        return DB::table('notifications')->where('program_member_id', $member)->where('channel', 'in_app')
            ->whereIn('event_type', InAppNotification::EVENTS)
            ->where('status', 'delivered')->where('sent_at', '<=', now())->where('scheduled_at', '<=', now());
    }
}
