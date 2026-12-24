<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('events', function (Blueprint $table): void {
            $table->string('closure_authority_name', 160)->nullable();
            $table->text('closure_confirmation_reference')->nullable();
        });

        Schema::create('retention_cases', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('event_id')->unique()->constrained()->restrictOnDelete();
            $table->string('status', 24)->default('preparing');
            $table->jsonb('preview')->nullable();
            $table->timestampTz('previewed_at')->nullable();
            $table->foreignId('approved_by')->nullable()->constrained('users')->restrictOnDelete();
            $table->timestampTz('approved_at')->nullable();
            $table->timestampTz('started_at')->nullable();
            $table->timestampTz('finished_at')->nullable();
            $table->jsonb('report')->nullable();
            $table->text('failure')->nullable();
            $table->timestampsTz();
        });

        Schema::create('retention_holds', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('event_id')->constrained()->restrictOnDelete();
            $table->foreignId('registration_id')->nullable()->constrained()->nullOnDelete();
            $table->text('reason');
            $table->text('legal_basis');
            $table->string('custodian', 160);
            $table->timestampTz('review_at');
            $table->foreignId('created_by')->constrained('users')->restrictOnDelete();
            $table->timestampTz('released_at')->nullable();
            $table->foreignId('released_by')->nullable()->constrained('users')->restrictOnDelete();
            $table->timestampsTz();
            $table->index(['event_id', 'released_at', 'review_at']);
        });

        Schema::create('retention_statistics', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('event_id')->constrained()->restrictOnDelete();
            $table->foreignId('competition_id')->constrained()->restrictOnDelete();
            $table->unsignedInteger('registration_count');
            $table->unsignedInteger('approved_count');
            $table->unsignedInteger('rejected_count');
            $table->timestampsTz();
            $table->unique(['event_id', 'competition_id']);
        });
    }

    public function down(): void
    {
        throw new RuntimeException('Retention evidence requires a reviewed data-preserving rollback plan.');
    }
};
