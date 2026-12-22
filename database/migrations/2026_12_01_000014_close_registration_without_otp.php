<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('account_invitations', function (Blueprint $table): void {
            $table->timestamp('revoked_at')->nullable();
            $table->unsignedInteger('auth_version')->default(0);
        });
        DB::transaction(function (): void {
            DB::table('account_invitations')->whereNull('consumed_at')->update(['revoked_at' => now()]);
            DB::table('otp_challenges')->update(['code_hash' => null]);
            DB::table('outbound_messages')->whereIn('event_type', ['activation', 'recovery', 'phone_change', 'otp'])
                ->update(['encrypted_payload' => null]);
            DB::table('outbound_messages')->whereIn('event_type', ['activation', 'recovery', 'phone_change', 'otp'])
                ->whereIn('status', ['pending', 'failed', 'blocked_provider'])->update(['status' => 'cancelled']);
        });
    }

    public function down(): void
    {
        throw new RuntimeException('Revoked invitations and retired OTP secrets cannot be restored.');
    }
};
