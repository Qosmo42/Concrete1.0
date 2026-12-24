<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('retention_requests', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('event_id')->constrained()->restrictOnDelete();
            $table->foreignId('competition_id')->constrained()->restrictOnDelete();
            $table->foreignId('registration_id')->nullable()->constrained()->nullOnDelete();
            $table->string('requester_authority', 32);
            $table->string('channel_reference', 255);
            $table->timestampTz('received_at');
            $table->foreignId('identity_verified_by')->nullable()->constrained('users')->restrictOnDelete();
            $table->timestampTz('identity_verified_at')->nullable();
            $table->foreignId('assessed_by')->nullable()->constrained('users')->restrictOnDelete();
            $table->timestampTz('assessed_at')->nullable();
            $table->string('decision', 24)->default('pending');
            $table->text('decision_reason')->nullable();
            $table->string('registration_status_at_deletion', 24)->nullable();
            $table->timestampTz('processed_at')->nullable();
            $table->string('response_reference', 255)->nullable();
            $table->timestampsTz();
            $table->index(['event_id', 'decision', 'processed_at']);
        });
    }

    public function down(): void
    {
        throw new RuntimeException('Subject-request evidence requires a reviewed data-preserving rollback plan.');
    }
};
