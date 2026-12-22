<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('produk', function (Blueprint $table) {
            $table->double('harga_promo')->nullable()->after('harga');
            $table->timestamp('promo_mulai')->nullable()->after('harga_promo');
            $table->timestamp('promo_selesai')->nullable()->after('promo_mulai');
            $table->boolean('is_flash_sale')->default(false)->after('promo_selesai');
        });
    }

    public function down(): void
    {
        Schema::table('produk', function (Blueprint $table) {
            $table->dropColumn(['harga_promo', 'promo_mulai', 'promo_selesai', 'is_flash_sale']);
        });
    }
};
