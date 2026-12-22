<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->string('display_name')->nullable();
            $table->string('phone', 32)->nullable();
        });

        Schema::table('programs', function (Blueprint $table) {
            $table->string('status', 32)->nullable();
            $table->json('settings_json')->nullable();
        });

        Schema::create('agreements', function (Blueprint $table) {
            $table->id();
            $table->foreignId('program_member_id')->constrained()->restrictOnDelete();
            $table->string('private_file_key');
            $table->string('document_version', 64);
            $table->string('status', 32);
            $table->timestamps();
        });

        Schema::create('daily_checkins', function (Blueprint $table) {
            $table->id();
            $table->foreignId('program_member_id')->constrained()->restrictOnDelete();
            $table->date('checkin_date');
            $table->timestamp('checked_in_at');
            $table->string('source', 32);
            $table->unique(['program_member_id', 'checkin_date']);
        });

        Schema::create('weight_entries', function (Blueprint $table) {
            $table->id();
            $table->foreignId('program_member_id')->constrained()->restrictOnDelete();
            $table->date('measured_on');
            $table->decimal('weight_kg', 6, 2);
            $table->timestamp('created_at');
            $table->index(['program_member_id', 'measured_on']);
        });

        Schema::create('progress_photos', function (Blueprint $table) {
            $table->id();
            $table->foreignId('program_member_id')->constrained()->restrictOnDelete();
            $table->date('captured_on');
            $table->enum('angle', ['front', 'side']);
            $table->string('private_file_key');
            $table->timestamp('uploaded_at');
            $table->index(['program_member_id', 'captured_on']);
        });

        Schema::create('activity_logs', function (Blueprint $table) {
            $table->id();
            $table->foreignId('program_member_id')->constrained()->restrictOnDelete();
            $table->string('activity_type', 32);
            $table->date('activity_date');
            $table->unsignedSmallInteger('duration_minutes')->nullable();
            $table->text('notes')->nullable();
            $table->timestamps();
            $table->index(['program_member_id', 'activity_date']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('activity_logs');
        Schema::dropIfExists('progress_photos');
        Schema::dropIfExists('weight_entries');
        Schema::dropIfExists('daily_checkins');
        Schema::dropIfExists('agreements');

        Schema::table('programs', fn (Blueprint $table) => $table->dropColumn(['status', 'settings_json']));
        Schema::table('users', fn (Blueprint $table) => $table->dropColumn(['display_name', 'phone']));
    }
};
