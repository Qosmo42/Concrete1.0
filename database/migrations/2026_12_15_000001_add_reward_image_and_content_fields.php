<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('rewards', function (Blueprint $table): void {
            $table->text('info')->nullable()->after('terms');
            $table->text('how_to_use')->nullable()->after('info');
            $table->string('image_path')->nullable()->after('how_to_use');
        });
    }

    public function down(): void
    {
        Schema::table('rewards', function (Blueprint $table): void {
            $table->dropColumn(['info', 'how_to_use', 'image_path']);
        });
    }
};
