<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Missions may now be open-ended: without an assignment window (assignment_end_at) there is no
     * derived deadline_at. Every KOL's personal due date stays assigned_at + mission_duration_days.
     */
    public function up(): void
    {
        Schema::table('missions', function (Blueprint $table): void {
            $table->timestamp('deadline_at')->nullable()->change();
        });
    }

    public function down(): void
    {
        throw new RuntimeException('Open-ended missions have no deadline_at; restoring NOT NULL would lose or invent data.');
    }
};
