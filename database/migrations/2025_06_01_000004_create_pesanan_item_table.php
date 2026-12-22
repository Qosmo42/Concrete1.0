<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('pesanan_item', function (Blueprint $table) {
            $table->id();
            $table->unsignedBigInteger('pesanan_id');
            $table->unsignedBigInteger('produk_id');
            $table->unsignedBigInteger('toko_id');
            $table->string('nama_produk'); // snapshot nama saat transaksi
            $table->double('harga_satuan'); // snapshot harga saat transaksi
            $table->unsignedInteger('qty');
            $table->double('subtotal');
            $table->enum('status_item', ['diproses', 'dikirim', 'selesai', 'dibatalkan'])->default('diproses');
            $table->timestamps();

            $table->foreign('pesanan_id')->references('id')->on('pesanan')->cascadeOnDelete();
            $table->foreign('produk_id')->references('id')->on('produk');
            $table->foreign('toko_id')->references('id')->on('toko');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('pesanan_item');
    }
};
