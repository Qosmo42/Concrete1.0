<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('pesanan', function (Blueprint $table) {
            $table->id();
            $table->unsignedBigInteger('customer_id');
            $table->string('kode_pesanan')->unique();
            $table->text('alamat_kirim');
            $table->text('catatan')->nullable();
            $table->double('total');
            $table->enum('status_pembayaran', ['menunggu', 'dibayar', 'gagal'])->default('menunggu');
            $table->enum('status_pesanan', ['diproses', 'dikirim', 'selesai', 'dibatalkan'])->default('diproses');
            $table->timestamps();

            $table->foreign('customer_id')->references('id')->on('customer');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('pesanan');
    }
};
