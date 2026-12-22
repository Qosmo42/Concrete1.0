<?php

namespace Tests\Feature\Api;

use App\Support\InAppNotification;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Schema;

class HaiNotificationTest extends HaiPhaseTwoTestCase
{
    public function test_preferences_only_accept_in_app_and_keep_legacy_fields_inert(): void
    {
        $member = $this->fundedMember();
        $url = '/api/member/programs/'.$member->public_id.'/notification-preferences';
        $preferences = ['checkin_reminders' => true, 'mission_reminders' => false];
        $this->actingAs($member->user);
        foreach (['sms', 'whatsapp', 'email', 'push', 'IN_APP', '', null] as $channel) {
            $this->patchJson($url, $preferences + ['channel' => $channel, 'channel_consented' => true])
                ->assertUnprocessable()->assertJsonValidationErrors('channel');
        }
        $this->assertDatabaseEmpty('notification_preferences');
        $this->patchJson($url, $preferences + ['channel' => 'in_app', 'channel_consented' => true,
            'reminder_hour' => 0, 'program_member_id' => 99, 'channel_consented_at' => now()->toIso8601String()])
            ->assertOk()->assertExactJson(['data' => $preferences + [
                'channel' => 'in_app', 'reminder_hour' => 0, 'channel_consented' => false,
            ]]);
        $this->patchJson($url, ['checkin_reminders' => false, 'mission_reminders' => true])->assertOk()
            ->assertJsonPath('data.reminder_hour', 0)->assertJsonPath('data.channel', 'in_app');
        foreach ([-1, 24] as $hour) {
            $this->patchJson($url, $preferences + ['reminder_hour' => $hour])->assertUnprocessable()
                ->assertJsonValidationErrors('reminder_hour');
        }
        $this->patchJson($url, ['channel' => 'in_app'])->assertUnprocessable()
            ->assertJsonValidationErrors(['checkin_reminders', 'mission_reminders']);
        $this->assertFalse(Schema::hasColumn('notification_preferences', 'channel'));
        $this->assertFalse(Schema::hasColumn('notification_preferences', 'channel_consented_at'));
        $this->assertDatabaseHas('notification_preferences', ['program_member_id' => $member->id,
            'checkin_reminders' => false, 'mission_reminders' => true, 'reminder_hour' => 0]);
        $other = $this->fundedMember();
        $this->actingAs($other->user)->getJson($url)->assertNotFound();
        $this->patchJson($url, $preferences)->assertNotFound();
    }

    public function test_status_notifications_need_no_phone_consent_or_external_delivery(): void
    {
        Http::fake();
        $member = $this->fundedMember();
        $member->user->forceFill(['phone' => null, 'phone_e164' => null, 'phone_verified_at' => null])->save();
        foreach (['reward_claim_status', 'referral_status', 'mission_status'] as $event) {
            InAppNotification::send($member->id, $event, $event, ['resource_id' => $member->public_id, 'status' => 'approved']);
            InAppNotification::send($member->id, $event, $event, ['resource_id' => $member->public_id, 'status' => 'approved']);
        }
        $this->artisan('hai:maintenance')->assertSuccessful();
        $this->assertSame(3, DB::table('notifications')->where('channel', 'in_app')->where('status', 'delivered')->count());
        $this->assertDatabaseEmpty('outbound_messages');
        $this->actingAs($member->user)->getJson('/api/member/programs/'.$member->public_id.'/notifications')
            ->assertOk()->assertJsonPath('unread_count', 3)->assertJsonCount(3, 'notifications.data');
        Http::assertNothingSent();
    }

    public function test_delivery_history_remains_owner_scoped_and_maintenance_never_dispatches_it(): void
    {
        Http::fake();
        $member = $this->fundedMember();
        $other = $this->fundedMember();
        $message = $this->insert('outbound_messages', ['user_id' => $member->user_id, 'channel' => 'sms',
            'event_type' => 'notification', 'event_key' => 'archived', 'status' => 'cancelled',
            'scheduled_at' => now()->subDay(), 'expires_at' => now()->subHour()]);
        $this->artisan('hai:maintenance')->assertSuccessful();
        $this->assertDatabaseHas('outbound_messages', ['id' => $message->id, 'status' => 'cancelled', 'attempts' => 0,
            'encrypted_payload' => null, 'sent_at' => null]);
        $this->actingAs($member->user)->getJson('/api/member/message-deliveries?status=cancelled')->assertOk()
            ->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $message->public_id)
            ->assertJsonMissingPath('data.0.user_id')->assertJsonMissingPath('data.0.encrypted_payload');
        $this->actingAs($other->user)->getJson('/api/member/message-deliveries')->assertOk()->assertJsonCount(0, 'data');
        $this->actingAs($this->admin())->getJson('/api/admin/message-deliveries')->assertOk()->assertJsonCount(1, 'data');
        Http::assertNothingSent();
    }

    public function test_notification_deduplication_read_unread_filters_and_owner_scope(): void
    {
        $member = $this->fundedMember();
        $payload = ['resource_id' => $member->public_id, 'status' => 'approved'];
        InAppNotification::send($member->id, 'mission_status', 'event-one', $payload);
        InAppNotification::send($member->id, 'mission_status', 'event-one', $payload);
        InAppNotification::send($member->id, 'mission_status', 'event-two', $payload);
        $this->assertDatabaseCount('notifications', 2);
        $notification = DB::table('notifications')->first();
        $url = '/api/member/programs/'.$member->public_id.'/notifications';
        $this->actingAs($member->user)->getJson($url)->assertOk()->assertJsonPath('unread_count', 2)
            ->assertJsonMissingPath('notifications.data.0.event_key')->assertJsonMissingPath('notifications.data.0.program_member_id');
        $this->patchJson($url.'/'.$notification->public_id, ['read' => true, 'program_member_id' => 99])->assertOk();
        $readAt = DB::table('notifications')->find($notification->id)->read_at;
        $this->travel(1)->minutes();
        $this->patchJson($url.'/'.$notification->public_id, ['read' => true])->assertOk();
        $this->assertSame($readAt, DB::table('notifications')->find($notification->id)->read_at);
        $this->getJson($url.'?read=unread')->assertOk()->assertJsonPath('unread_count', 1)->assertJsonCount(1, 'notifications.data');
        $this->getJson($url.'?read=read')->assertOk()->assertJsonCount(1, 'notifications.data');
        $this->patchJson($url.'/'.$notification->public_id, ['read' => false])->assertOk()->assertJsonPath('data.read_at', null);
        $this->getJson($url.'?read=bad')->assertUnprocessable();
        $other = $this->fundedMember();
        $this->actingAs($other->user)->patchJson('/api/member/programs/'.$other->public_id.'/notifications/'.$notification->public_id,
            ['read' => true])->assertNotFound();
        $this->getJson($url)->assertNotFound();
    }

    public function test_reminders_require_opt_in_and_use_local_day_and_event_deduplication(): void
    {
        $this->travelTo(CarbonImmutable::parse('2026-11-27 11:15:00', 'UTC'));
        config(['hai_phase2.reminders_enabled' => true]);
        $member = $this->fundedMember();
        $url = '/api/member/programs/'.$member->public_id.'/notification-preferences';
        $this->actingAs($member->user)->getJson($url)->assertOk()->assertExactJson(['data' => [
            'checkin_reminders' => false, 'mission_reminders' => false,
            'channel' => 'in_app', 'reminder_hour' => 18, 'channel_consented' => false,
        ]]);
        $this->artisan('hai:phase2-tick')->assertSuccessful();
        $this->assertDatabaseCount('notifications', 0);
        $this->patchJson($url, ['checkin_reminders' => true, 'mission_reminders' => true, 'channel' => 'in_app'])
            ->assertOk()->assertJsonPath('data.checkin_reminders', true);
        $mission = $this->insert('missions', ['program_id' => $member->program_id, 'title' => 'Fixture mission',
            'type' => 'reflection', 'brief' => 'Dummy', 'deadline_at' => now()->addHours(2), 'point_value' => 0,
            'status' => 'published', 'evidence_requirements_json' => '{}']);
        $this->insert('mission_assignments', ['mission_id' => $mission->id, 'program_member_id' => $member->id,
            'status' => 'to_do', 'assigned_at' => now(), 'due_at' => now()->addHours(2)]);
        $this->artisan('hai:phase2-tick')->assertSuccessful();
        $this->artisan('hai:phase2-tick')->assertSuccessful();
        $this->assertSame(1, DB::table('notifications')->where('event_type', 'checkin_reminder')->count());
        $this->assertSame(1, DB::table('notifications')->where('event_type', 'mission_reminder')->count());
        $this->getJson('/api/member/programs/'.$member->public_id.'/notifications')->assertOk()
            ->assertJsonPath('unread_count', 2)->assertJsonCount(2, 'notifications.data');
        $this->assertSame(0, DB::table('notifications')->where('channel', '!=', 'in_app')->count());
        $this->assertDatabaseEmpty('outbound_messages');
        $this->assertStringNotContainsString('email', DB::table('notifications')->pluck('payload_json')->implode(''));
        $this->travel(1)->days();
        DB::table('daily_checkins')->insert(['program_member_id' => $member->id, 'checkin_date' => '2026-11-28', 'checked_in_at' => now(), 'source' => 'member']);
        $this->artisan('hai:phase2-tick')->assertSuccessful();
        $this->assertSame(1, DB::table('notifications')->where('event_type', 'checkin_reminder')->count());
    }

    public function test_scheduler_expires_pending_and_issued_vouchers_and_refunds_only_configured_claims(): void
    {
        config(['hai_phase2.refund_expired' => true]);
        $member = $this->fundedMember();
        $pending = $this->submitClaim($member, $this->reward($member));
        $issued = $this->submitClaim($member, $this->reward($member), 'two');
        $this->actingAs($this->admin())->postJson('/api/admin/reward-claims/'.$issued.'/transitions', ['action' => 'approve', 'reason' => 'Issue'])->assertOk();
        $this->travel(8)->days();
        $this->artisan('hai:phase2-tick')->assertSuccessful();
        $this->artisan('hai:phase2-tick')->assertSuccessful();
        $this->assertDatabaseHas('reward_claims', ['public_id' => $pending, 'status' => 'expired']);
        $this->assertDatabaseHas('reward_claims', ['public_id' => $issued, 'status' => 'expired']);
        $this->assertDatabaseHas('issued_vouchers', ['status' => 'expired']);
        $this->assertSame(100, (int) DB::table('point_transactions')->sum('points_delta'));
        $this->assertSame(2, DB::table('point_transactions')->where('event_type', 'reward_refund')->count());
        $this->assertSame(2, DB::table('notifications')->where('event_type', 'reward_claim_status')->where('payload_json', 'like', '%expired%')->count());
    }

    public function test_disabled_notifications_and_scheduler_make_no_changes_and_notification_failure_rolls_back_approval(): void
    {
        $member = $this->fundedMember();
        $claim = $this->submitClaim($member, $this->reward($member));
        config(['hai_phase2.notifications_enabled' => false]);
        InAppNotification::send($member->id, 'mission_status', 'off', ['status' => 'approved']);
        $this->assertDatabaseCount('notifications', 0);
        $this->actingAs($member->user)->getJson('/api/member/programs/'.$member->public_id.'/notifications')->assertServiceUnavailable();
        config(['hai_phase2.notifications_enabled' => true]);
        $this->rejectDatabaseInsert('deny_notification', 'notifications');
        $this->actingAs($this->admin())->postJson('/api/admin/reward-claims/'.$claim.'/transitions', ['action' => 'approve', 'reason' => 'Issue'])->assertInternalServerError();
        $this->assertDatabaseCount('issued_vouchers', 0);
        $this->assertDatabaseHas('reward_claims', ['public_id' => $claim, 'status' => 'pending_verification']);
        config(['hai_phase2.pic_approved' => false]);
        $this->travel(2)->days();
        $this->artisan('hai:phase2-tick')->assertSuccessful();
        $this->assertDatabaseHas('reward_claims', ['public_id' => $claim, 'status' => 'pending_verification']);
    }

    public function test_phase_one_mission_review_creates_status_event_without_private_evidence(): void
    {
        $member = $this->fundedMember();
        $mission = $this->insert('missions', ['program_id' => $member->program_id, 'title' => 'Fixture', 'type' => 'reflection',
            'brief' => 'Private brief', 'deadline_at' => now()->addDay(), 'point_value' => 0,
            'status' => 'published', 'evidence_requirements_json' => '{}']);
        $assignment = $this->insert('mission_assignments', ['mission_id' => $mission->id, 'program_member_id' => $member->id,
            'status' => 'submitted', 'assigned_at' => now(), 'due_at' => now()->addDay()]);
        $submission = $this->insert('mission_submissions', ['mission_assignment_id' => $assignment->id,
            'version' => 1, 'content_url' => 'https://private.example.test', 'status' => 'submitted', 'submitted_at' => now()]);
        $this->actingAs($this->admin())->postJson('/api/admin/mission-assignments/'.$assignment->public_id.'/submissions/'.$submission->public_id.'/review',
            ['decision' => 'revision', 'comment' => 'Private comment'])->assertNoContent();
        $notification = DB::table('notifications')->first();
        $this->assertSame('mission_status', $notification->event_type);
        $payload = json_decode($notification->payload_json, true);
        ksort($payload);
        $this->assertSame(['resource_id' => $assignment->public_id, 'status' => 'revision'], $payload);
    }

    public function test_legacy_payload_values_cannot_expose_nested_sensitive_data_or_break_listing(): void
    {
        $member = $this->fundedMember();
        foreach (['null', '{"resource_id":42,"status":{"weight_kg":71,"private_file_key":"secret"}}', '"scalar"'] as $payload) {
            DB::table('notifications')->insert(['program_member_id' => $member->id, 'event_type' => 'mission_status',
                'channel' => 'in_app', 'payload_json' => $payload, 'status' => 'delivered', 'scheduled_at' => now(), 'sent_at' => now()]);
        }
        $response = $this->actingAs($member->user)->getJson('/api/member/programs/'.$member->public_id.'/notifications')->assertOk();
        $this->assertStringNotContainsString('weight_kg', $response->getContent());
        $this->assertStringNotContainsString('secret', $response->getContent());
        $response->assertJsonPath('notifications.data.0.payload', []);
    }

    public function test_sender_rechecks_opt_out_and_completed_checkin_before_reminder_delivery(): void
    {
        $this->travelTo(CarbonImmutable::parse('2026-11-27 11:15:00', 'UTC'));
        config(['hai_phase2.reminders_enabled' => true]);
        $member = $this->fundedMember();
        DB::table('notification_preferences')->insert(['program_member_id' => $member->id, 'checkin_reminders' => false]);
        InAppNotification::send($member->id, 'checkin_reminder', 'opt-out', ['date' => '2026-11-27']);
        DB::table('notification_preferences')->where('program_member_id', $member->id)->update(['checkin_reminders' => true]);
        DB::table('daily_checkins')->insert(['program_member_id' => $member->id, 'checkin_date' => '2026-11-27', 'checked_in_at' => now(), 'source' => 'member']);
        InAppNotification::send($member->id, 'checkin_reminder', 'completed', ['date' => '2026-11-27']);
        $this->assertDatabaseCount('notifications', 0);
    }

    public function test_scheduler_reports_corrupt_claim_and_continues_other_expiries(): void
    {
        $member = $this->fundedMember();
        $broken = $this->submitClaim($member, $this->reward($member));
        $valid = $this->submitClaim($member, $this->reward($member), 'two');
        DB::table('reward_claims')->where('public_id', $broken)->update(['policy_json' => '{}']);
        $this->travel(2)->days();
        $this->artisan('hai:phase2-tick')->assertFailed();
        $this->assertDatabaseHas('reward_claims', ['public_id' => $broken, 'status' => 'pending_verification']);
        $this->assertDatabaseHas('reward_claims', ['public_id' => $valid, 'status' => 'expired']);
    }

    public function test_scheduler_waits_for_all_unused_vouchers_on_multi_voucher_claim(): void
    {
        $member = $this->fundedMember();
        $claim = $this->submitClaim($member, $this->reward($member));
        $this->actingAs($this->admin())->postJson('/api/admin/reward-claims/'.$claim.'/transitions', ['action' => 'approve', 'reason' => 'Issue'])->assertOk();
        $first = DB::table('issued_vouchers')->first();
        DB::table('issued_vouchers')->where('id', $first->id)->update(['expires_at' => now()->subSecond()]);
        DB::table('issued_vouchers')->insert(['reward_claim_id' => $first->reward_claim_id,
            'code' => strtoupper(bin2hex(random_bytes(16))), 'status' => 'available', 'issued_at' => now(), 'expires_at' => now()->addDay()]);
        $this->artisan('hai:phase2-tick')->assertSuccessful();
        $this->assertDatabaseHas('reward_claims', ['public_id' => $claim, 'status' => 'issued']);
        $this->travel(2)->days();
        $this->artisan('hai:phase2-tick')->assertSuccessful();
        $this->assertDatabaseHas('reward_claims', ['public_id' => $claim, 'status' => 'expired']);
    }
}
