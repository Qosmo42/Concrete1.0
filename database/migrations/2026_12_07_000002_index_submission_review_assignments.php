<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('mission_assignments', function (Blueprint $table): void {
            $table->index(['status', 'due_at', 'id'], 'assignments_review_order');
            $table->index(['program_member_id', 'due_at', 'id'], 'assignments_member_order');
        });
    }

    public function down(): void
    {
        Schema::table('mission_assignments', function (Blueprint $table): void {
            $table->dropIndex('assignments_review_order');
            $table->dropIndex('assignments_member_order');
        });
    }
};
