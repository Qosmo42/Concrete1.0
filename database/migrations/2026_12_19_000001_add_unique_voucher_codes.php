<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('rewards', function (Blueprint $table): void {
            // shared: one rewards.voucher_code for every member. unique: each member gets their own row
            // from reward_voucher_codes (codes created on the marketplace, imported by admin).
            $table->string('code_mode', 16)->default('shared')->after('voucher_code');
            // What rewards.voucher_url points at: a product page (member checks out and types the code)
            // or the marketplace's own voucher page. Legacy rows were labelled "URL voucher".
            $table->string('voucher_url_type', 16)->default('voucher')->after('voucher_url');
        });

        Schema::create('reward_voucher_codes', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('reward_id')->constrained()->cascadeOnDelete();
            $table->string('code', 64);
            // Unique: a claim can only ever own one code; null means the code is still available.
            $table->foreignId('reward_claim_id')->nullable()->unique()->constrained()->nullOnDelete();
            $table->timestamp('assigned_at')->nullable();
            $table->timestamp('created_at')->useCurrent();
            $table->unique(['reward_id', 'code']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('reward_voucher_codes');
        Schema::table('rewards', function (Blueprint $table): void {
            $table->dropColumn(['code_mode', 'voucher_url_type']);
        });
    }
};
