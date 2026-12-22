<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        Schema::create('produk', function (Blueprint $table) {
            $table->id();
            $table->unsignedBigInteger('toko_id');
            $table->unsignedBigInteger('kategori_id');
            $table->unsignedBigInteger('user_id')->nullable(); // staff/seller yang terakhir input, audit trail
            $table->boolean('status'); // 0 = draft/nonaktif, 1 = tayang
            $table->string('nama_produk');
            $table->string('slug')->unique();
            $table->text('detail');
            $table->double('harga');
            $table->integer('stok');
            $table->float('berat');
            $table->string('foto'); // Thumbnail image
            $table->timestamps();
            $table->foreign('toko_id')->references('id')->on('toko');
            $table->foreign('kategori_id')->references('id')->on('kategori');
            $table->foreign('user_id')->references('id')->on('user')->nullOnDelete();
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('produk');
    }
};
