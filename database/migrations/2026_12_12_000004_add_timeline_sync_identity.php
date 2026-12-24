<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('timelines', function (Blueprint $table): void {
            $table->string('sync_key', 80)->nullable();
            $table->string('sync_fingerprint', 64)->nullable();
            $table->unique(['event_id', 'sync_key']);
        });
    }

    public function down(): void
    {
        Schema::table('timelines', function (Blueprint $table): void {
            $table->dropUnique(['event_id', 'sync_key']);
            $table->dropColumn(['sync_key', 'sync_fingerprint']);
        });
    }
};
