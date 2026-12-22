<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        DB::transaction(function (): void {
            DB::table('outbound_messages')->whereIn('status', ['pending', 'failed', 'blocked_provider'])
                ->update(['status' => 'cancelled']);
            DB::table('outbound_messages')->whereNotNull('encrypted_payload')->update(['encrypted_payload' => null]);
        });
        Schema::table('notification_preferences', function (Blueprint $table): void {
            $table->dropColumn(['channel', 'channel_consented_at']);
        });
    }

    public function down(): void
    {
        throw new RuntimeException('Retired delivery payloads and channel consent cannot be restored.');
    }
};
