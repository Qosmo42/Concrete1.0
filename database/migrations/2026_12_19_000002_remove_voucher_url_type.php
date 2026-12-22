<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * The product/voucher URL distinction is retired: voucher_url now always accepts any http(s)
     * destination and every platform voucher always carries a code (shared or unique). Past claims
     * keep the old key inside their own policy_json snapshot, which this does not touch.
     */
    public function up(): void
    {
        Schema::table('rewards', function (Blueprint $table): void {
            $table->dropColumn('voucher_url_type');
        });
    }

    public function down(): void
    {
        Schema::table('rewards', function (Blueprint $table): void {
            $table->string('voucher_url_type', 16)->default('product')->after('voucher_url');
        });
    }
};
