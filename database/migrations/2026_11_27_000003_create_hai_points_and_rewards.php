<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('point_rules', function (Blueprint $table) {
            $table->id();
            $table->string('event_type', 64);
            $table->unsignedInteger('points');
            $table->boolean('ranking_eligible')->default(false);
            $table->timestamp('effective_from');
            $table->timestamp('effective_until')->nullable();
            $table->boolean('is_active')->default(false);
            $table->index(['event_type', 'effective_from']);
        });

        Schema::create('rewards', function (Blueprint $table) {
            $table->id();
            $table->string('name');
            $table->string('reward_type', 32);
            $table->unsignedInteger('point_cost');
            $table->unsignedInteger('stock');
            $table->unsignedInteger('stock_reserved')->default(0);
            $table->timestamp('starts_at')->nullable();
            $table->timestamp('expires_at')->nullable();
            $table->boolean('is_active')->default(false);
        });

        Schema::create('reward_claims', function (Blueprint $table) {
            $table->id();
            $table->foreignId('program_member_id')->constrained()->restrictOnDelete();
            $table->foreignId('reward_id')->constrained()->restrictOnDelete();
            $table->unsignedInteger('points_spent');
            $table->string('status', 32);
            $table->string('idempotency_key');
            $table->timestamp('claimed_at');
            $table->timestamp('verified_at')->nullable();
            $table->unique(['program_member_id', 'idempotency_key']);
        });

        Schema::create('point_transactions', function (Blueprint $table) {
            $table->id();
            $table->foreignId('program_member_id')->constrained()->restrictOnDelete();
            $table->foreignId('point_rule_id')->nullable()->constrained()->restrictOnDelete();
            $table->foreignId('reward_claim_id')->nullable()->constrained()->restrictOnDelete();
            $table->string('event_type', 64);
            $table->integer('points_delta');
            $table->boolean('ranking_eligible')->default(false);
            $table->string('idempotency_key')->unique();
            $table->timestamp('created_at');
            $table->index(['program_member_id', 'created_at']);
        });

        Schema::create('issued_vouchers', function (Blueprint $table) {
            $table->id();
            $table->foreignId('reward_claim_id')->constrained()->restrictOnDelete();
            $table->string('code')->unique();
            $table->enum('status', ['available', 'used', 'expired']);
            $table->timestamp('issued_at');
            $table->timestamp('used_at')->nullable();
            $table->timestamp('expires_at');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('issued_vouchers');
        Schema::dropIfExists('point_transactions');
        Schema::dropIfExists('reward_claims');
        Schema::dropIfExists('rewards');
        Schema::dropIfExists('point_rules');
    }
};
