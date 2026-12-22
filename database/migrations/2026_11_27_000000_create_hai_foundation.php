<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->enum('role', ['member', 'operational_admin'])->default('member');
            $table->enum('status', ['inactive', 'active'])->default('inactive');
        });

        Schema::create('programs', function (Blueprint $table) {
            $table->id();
            $table->string('name');
            $table->unsignedSmallInteger('duration_days')->default(90);
            $table->string('timezone');
            $table->timestamps();
        });

        Schema::create('program_members', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->restrictOnDelete();
            $table->foreignId('program_id')->constrained()->restrictOnDelete();
            $table->date('start_date');
            $table->date('end_date');
            $table->enum('status', ['invited', 'approved', 'active', 'completed', 'suspended', 'rejected'])->default('invited');
            $table->timestamp('joined_at')->nullable();
            $table->timestamps();
            $table->unique(['user_id', 'program_id']);
        });

        Schema::create('user_consents', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->restrictOnDelete();
            $table->string('consent_type');
            $table->string('policy_version');
            $table->timestamp('accepted_at');
            $table->timestamp('withdrawn_at')->nullable();
            $table->index(['user_id', 'consent_type', 'policy_version']);
        });

        Schema::create('audit_logs', function (Blueprint $table) {
            $table->id();
            $table->foreignId('actor_id')->nullable()->constrained('users')->restrictOnDelete();
            $table->string('action');
            $table->string('entity_type');
            $table->unsignedBigInteger('entity_id');
            $table->json('before_json');
            $table->json('after_json');
            $table->text('reason');
            $table->timestamp('created_at');
            $table->index(['entity_type', 'entity_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('audit_logs');
        Schema::dropIfExists('user_consents');
        Schema::dropIfExists('program_members');
        Schema::dropIfExists('programs');

        Schema::table('users', fn (Blueprint $table) => $table->dropColumn(['role', 'status']));
    }
};
