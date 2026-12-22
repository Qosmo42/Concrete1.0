<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('keranjang', function (Blueprint $table) {
            $table->id();
            $table->unsignedBigInteger('customer_id');
            $table->unsignedBigInteger('produk_id');
            $table->unsignedInteger('qty')->default(1);
            $table->timestamps();

            $table->foreign('customer_id')->references('id')->on('customer')->cascadeOnDelete();
            $table->foreign('produk_id')->references('id')->on('produk')->cascadeOnDelete();
            $table->unique(['customer_id', 'produk_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('keranjang');
    }
};
