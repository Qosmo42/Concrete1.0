<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('pesanan', function (Blueprint $table) {
            $table->unsignedBigInteger('kupon_id')->nullable()->after('catatan');
            $table->double('diskon_kupon')->default(0)->after('kupon_id');
            $table->foreign('kupon_id')->references('id')->on('kupon')->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('pesanan', function (Blueprint $table) {
            $table->dropForeign(['kupon_id']);
            $table->dropColumn(['kupon_id', 'diskon_kupon']);
        });
    }
};
