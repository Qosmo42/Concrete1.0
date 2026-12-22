<?php

namespace Tests\Feature;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

class HaiClosedRegistrationMigrationTest extends TestCase
{
    public function test_forward_migration_revokes_legacy_auth_and_erases_secrets_without_deleting_history(): void
    {
        $migration = 'database/migrations/2026_12_01_000014_close_registration_without_otp.php';
        $previous = array_values(array_filter(glob('database/migrations/*.php'), fn ($path) => $path < $migration));
        $this->artisan('migrate', ['--path' => $previous])->assertSuccessful();
        $user = DB::table('users')->insertGetId(['name' => 'Legacy inactive KOL', 'email' => 'legacy@example.test', 'password' => 'fixture']);
        $invitation = DB::table('account_invitations')->insertGetId(['user_id' => $user, 'token_hash' => hash('sha256', 'retired-token'),
            'purpose' => 'recovery', 'phone_e164' => '+6281234567890', 'expires_at' => now()->addHours(48), 'created_at' => now()]);
        DB::table('otp_challenges')->insert(['account_invitation_id' => $invitation, 'code_hash' => 'retired-hash',
            'expires_at' => now()->addMinutes(5), 'last_sent_at' => now()]);
        foreach (['otp', 'activation', 'recovery', 'phone_change', 'notification'] as $event) {
            DB::table('outbound_messages')->insert(['user_id' => $user, 'channel' => 'sms', 'event_type' => $event,
                'event_key' => $event, 'encrypted_payload' => 'synthetic-encrypted-payload', 'scheduled_at' => now(), 'expires_at' => now()->addDay()]);
        }
        $this->artisan('migrate', ['--path' => [$migration]])->assertSuccessful();
        $this->assertTrue(Schema::hasColumn('account_invitations', 'revoked_at'));
        $this->assertTrue(Schema::hasColumn('account_invitations', 'auth_version'));
        $this->assertNotNull(DB::table('account_invitations')->where('id', $invitation)->value('revoked_at'));
        $this->assertDatabaseCount('account_invitations', 1);
        $this->assertDatabaseCount('otp_challenges', 1);
        $this->assertNull(DB::table('otp_challenges')->value('code_hash'));
        $this->assertSame(4, DB::table('outbound_messages')->where('status', 'cancelled')->whereNull('encrypted_payload')->count());
        $this->assertDatabaseHas('outbound_messages', ['event_type' => 'notification', 'status' => 'pending', 'encrypted_payload' => 'synthetic-encrypted-payload']);
        $this->assertSame('inactive', DB::table('users')->where('id', $user)->value('status'));
        $this->assertDatabaseCount('users', 1);
    }
}
