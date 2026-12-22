<?php

namespace Tests\Feature\Api;

use App\Support\InAppNotification;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use RuntimeException;

class HaiInAppOnlyMigrationTest extends HaiPhaseTwoTestCase
{
    public function test_upgrade_retires_external_delivery_without_losing_inbox_preferences_or_history(): void
    {
        Schema::table('notification_preferences', function (Blueprint $table): void {
            $table->string('channel', 16)->default('in_app');
            $table->timestamp('channel_consented_at')->nullable();
        });
        $members = [];
        foreach (['sms', 'whatsapp', 'in_app'] as $channel) {
            $member = $this->fundedMember();
            $members[] = $member;
            DB::table('notification_preferences')->insert(['program_member_id' => $member->id,
                'channel' => $channel, 'channel_consented_at' => now(), 'checkin_reminders' => true,
                'mission_reminders' => false, 'reminder_hour' => 23]);
            InAppNotification::send($member->id, 'mission_status', 'preserved', ['status' => 'approved']);
        }
        $inbox = DB::table('notifications')->orderBy('id')->get()->map(fn ($row) => (array) $row)->all();
        foreach (['pending', 'failed', 'blocked_provider', 'sent', 'expired', 'cancelled'] as $status) {
            DB::table('outbound_messages')->insert(['user_id' => $members[0]->user_id, 'channel' => 'sms',
                'event_type' => 'notification', 'event_key' => $status, 'status' => $status,
                'encrypted_payload' => Crypt::encryptString('synthetic-retired-payload'), 'attempts' => 1,
                'scheduled_at' => now()->addDay(), 'expires_at' => now()->addDays(2),
                'sent_at' => $status === 'sent' ? now() : null]);
        }
        $historyIds = DB::table('outbound_messages')->orderBy('id')->pluck('public_id')->all();
        DB::statement('CREATE TEMPORARY TABLE migration_backup_outbound_messages AS SELECT id, event_key, status, encrypted_payload FROM outbound_messages');
        DB::statement('CREATE TEMPORARY TABLE migration_backup_notification_preferences AS SELECT program_member_id, channel, channel_consented_at FROM notification_preferences');
        $legacyMessages = DB::table('migration_backup_outbound_messages')->orderBy('id')->get()->map(fn ($row) => (array) $row)->all();
        $legacyPreferences = DB::table('migration_backup_notification_preferences')->orderBy('program_member_id')->get()->map(fn ($row) => (array) $row)->all();
        $migration = require database_path('migrations/2026_12_01_000015_use_in_app_notifications_only.php');
        try {
            $migration->up();
            $this->assertFalse(Schema::hasColumn('notification_preferences', 'channel'));
            $this->assertFalse(Schema::hasColumn('notification_preferences', 'channel_consented_at'));
            $this->assertSame($inbox, DB::table('notifications')->orderBy('id')->get()->map(fn ($row) => (array) $row)->all());
            $this->assertSame($historyIds, DB::table('outbound_messages')->orderBy('id')->pluck('public_id')->all());
            $this->assertSame(4, DB::table('outbound_messages')->where('status', 'cancelled')->count());
            $this->assertSame(0, DB::table('outbound_messages')->whereNotNull('encrypted_payload')->count());
            $this->assertDatabaseHas('outbound_messages', ['event_key' => 'sent', 'status' => 'sent', 'attempts' => 1]);
            $this->assertDatabaseHas('outbound_messages', ['event_key' => 'expired', 'status' => 'expired']);
            foreach ($members as $member) {
                $this->assertDatabaseHas('notification_preferences', ['program_member_id' => $member->id,
                    'checkin_reminders' => true, 'mission_reminders' => false, 'reminder_hour' => 23]);
                $this->actingAs($member->user)->getJson('/api/member/programs/'.$member->public_id.'/notification-preferences')
                    ->assertOk()->assertExactJson(['data' => ['checkin_reminders' => true, 'mission_reminders' => false,
                        'channel' => 'in_app', 'reminder_hour' => 23, 'channel_consented' => false]]);
                InAppNotification::send($member->id, 'mission_status', 'preserved', ['status' => 'approved']);
            }
            $this->assertDatabaseCount('notifications', 3);
            $this->assertSame(300, (int) DB::table('point_transactions')->sum('points_delta'));
            $this->artisan('hai:maintenance')->assertSuccessful();
            $this->assertSame(4, DB::table('outbound_messages')->where('status', 'cancelled')->count());
            try {
                $migration->down();
                $this->fail('Migration rollback must reject restoration of retired delivery data.');
            } catch (RuntimeException $exception) {
                $this->assertSame('Retired delivery payloads and channel consent cannot be restored.', $exception->getMessage());
            }

            Schema::table('notification_preferences', function (Blueprint $table): void {
                $table->string('channel', 16)->default('in_app');
                $table->timestamp('channel_consented_at')->nullable();
            });
            foreach ($legacyPreferences as $preference) {
                DB::table('notification_preferences')->where('program_member_id', $preference['program_member_id'])
                    ->update(['channel' => $preference['channel'], 'channel_consented_at' => $preference['channel_consented_at']]);
            }
            foreach ($legacyMessages as $message) {
                DB::table('outbound_messages')->where('id', $message['id'])
                    ->update(['status' => $message['status'], 'encrypted_payload' => $message['encrypted_payload']]);
            }
            $this->assertSame($legacyMessages, DB::table('outbound_messages')->whereIn('event_key', array_column($legacyMessages, 'event_key'))
                ->orderBy('id')->get(['id', 'event_key', 'status', 'encrypted_payload'])->map(fn ($row) => (array) $row)->all());
            $this->assertSame($legacyPreferences, DB::table('notification_preferences')->orderBy('program_member_id')
                ->get(['program_member_id', 'channel', 'channel_consented_at'])->map(fn ($row) => (array) $row)->all());

            $migration->up();
            $this->assertFalse(Schema::hasColumn('notification_preferences', 'channel'));
            $this->assertSame(0, DB::table('outbound_messages')->whereNotNull('encrypted_payload')->count());
        } finally {
            if (Schema::hasColumn('notification_preferences', 'channel')) {
                $migration->up();
            }
            Schema::dropIfExists('migration_backup_outbound_messages');
            Schema::dropIfExists('migration_backup_notification_preferences');
        }
    }
}
