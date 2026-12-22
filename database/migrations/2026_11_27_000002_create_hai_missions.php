<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('missions', function (Blueprint $table) {
            $table->id();
            $table->foreignId('program_id')->constrained()->restrictOnDelete();
            $table->string('title');
            $table->string('type', 32);
            $table->text('brief');
            $table->timestamp('deadline_at');
            $table->unsignedInteger('point_value');
            $table->string('status', 32);
            $table->json('evidence_requirements_json');
            $table->timestamps();
        });

        Schema::create('mission_assignments', function (Blueprint $table) {
            $table->id();
            $table->foreignId('mission_id')->constrained()->restrictOnDelete();
            $table->foreignId('program_member_id')->constrained()->restrictOnDelete();
            $table->enum('status', ['to_do', 'submitted', 'approved', 'revision'])->default('to_do');
            $table->timestamp('assigned_at');
            $table->timestamp('due_at');
            $table->unique(['mission_id', 'program_member_id']);
        });

        Schema::create('mission_submissions', function (Blueprint $table) {
            $table->id();
            $table->foreignId('mission_assignment_id')->constrained()->restrictOnDelete();
            $table->unsignedInteger('version');
            $table->text('content_url')->nullable();
            $table->enum('status', ['submitted', 'approved', 'revision'])->default('submitted');
            $table->timestamp('submitted_at');
            $table->unique(['mission_assignment_id', 'version']);
        });

        Schema::create('submission_assets', function (Blueprint $table) {
            $table->id();
            $table->foreignId('submission_id')->constrained('mission_submissions')->restrictOnDelete();
            $table->string('asset_type', 32);
            $table->string('private_file_key');
            $table->string('mime_type', 127);
            $table->unsignedBigInteger('size_bytes');
        });

        Schema::create('submission_reviews', function (Blueprint $table) {
            $table->id();
            $table->foreignId('submission_id')->constrained('mission_submissions')->restrictOnDelete();
            $table->foreignId('reviewer_id')->constrained('users')->restrictOnDelete();
            $table->enum('decision', ['approved', 'revision']);
            $table->text('comment')->nullable();
            $table->timestamp('reviewed_at');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('submission_reviews');
        Schema::dropIfExists('submission_assets');
        Schema::dropIfExists('mission_submissions');
        Schema::dropIfExists('mission_assignments');
        Schema::dropIfExists('missions');
    }
};
