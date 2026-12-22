<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('kupon', function (Blueprint $table) {
            $table->id();
            $table->string('kode')->unique();
            $table->enum('tipe', ['persen', 'tetap']);
            $table->double('nilai');
            $table->double('minimum_belanja')->default(0);
            $table->unsignedInteger('kuota_total');
            $table->unsignedInteger('kuota_terpakai')->default(0);
            $table->timestamp('mulai')->nullable();
            $table->timestamp('selesai')->nullable();
            $table->boolean('aktif')->default(true);
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('kupon');
    }
};
