<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('registrations', function (Blueprint $table): void {
            $table->text('school_address')->nullable();
            $table->string('province_code', 2)->nullable();
            $table->string('regency_code', 4)->nullable();
            $table->string('audition_drive_url', 2048)->nullable();
            $table->foreignId('audition_drive_reviewed_by')->nullable()->constrained('users')->restrictOnDelete();
            $table->timestampTz('audition_drive_reviewed_at')->nullable();
            $table->timestampTz('participation_agreed_at')->nullable();
        });
        Schema::table('registration_members', function (Blueprint $table): void {
            $table->string('game_nickname', 100)->nullable();
            $table->string('advisor_school_status', 16)->nullable();
            $table->string('advisor_phone', 32)->nullable();
        });
    }

    public function down(): void
    {
        throw new RuntimeException('Registration wizard data requires a reviewed data-preserving rollback.');
    }
};
