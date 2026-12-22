<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('missions', function (Blueprint $table): void {
            $table->timestamp('publish_at')->nullable();
            $table->timestamp('assignment_end_at')->nullable();
            $table->unsignedSmallInteger('mission_duration_days')->nullable();
        });
    }

    public function down(): void
    {
        throw new RuntimeException('Mission schedules must be retained when rolling back application code.');
    }
};
