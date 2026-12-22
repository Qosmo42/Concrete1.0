<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table): void {
            $table->timestamp('deactivated_at')->nullable();
            $table->index(['role', 'deactivated_at', 'id'], 'users_role_deactivated_index');
        });
        Schema::table('missions', function (Blueprint $table): void {
            $table->index(['program_id', 'status', 'id'], 'missions_program_status_index');
        });
        Schema::table('program_members', function (Blueprint $table): void {
            $table->index(['program_id', 'status', 'id'], 'program_members_program_status_index');
        });
    }

    public function down(): void
    {
        Schema::table('program_members', fn (Blueprint $table) => $table->dropIndex('program_members_program_status_index'));
        Schema::table('missions', fn (Blueprint $table) => $table->dropIndex('missions_program_status_index'));
        Schema::table('users', function (Blueprint $table): void {
            $table->dropIndex('users_role_deactivated_index');
            $table->dropColumn('deactivated_at');
        });
    }
};
