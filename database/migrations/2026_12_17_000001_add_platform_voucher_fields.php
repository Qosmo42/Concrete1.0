<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('rewards', function (Blueprint $table): void {
            $table->string('brand', 255)->nullable()->after('name');
            $table->string('discount_label', 100)->nullable()->after('brand');
            $table->string('platform', 32)->nullable()->after('discount_label');
            $table->string('voucher_url', 2048)->nullable()->after('platform');
            $table->string('voucher_code', 64)->nullable()->after('voucher_url');
        });

        // Nullable and left unset for legacy rows, so a unique index allows every existing
        // claim to keep sharing NULL (MySQL treats each NULL as distinct) while a platform
        // voucher claim's fingerprint (reward_id:program_member_id) enforces one claim ever.
        Schema::table('reward_claims', function (Blueprint $table): void {
            $table->string('claim_fingerprint', 64)->nullable()->unique()->after('idempotency_key');
        });
    }

    public function down(): void
    {
        Schema::table('reward_claims', function (Blueprint $table): void {
            $table->dropColumn('claim_fingerprint');
        });
        Schema::table('rewards', function (Blueprint $table): void {
            $table->dropColumn(['brand', 'discount_label', 'platform', 'voucher_url', 'voucher_code']);
        });
    }
};
