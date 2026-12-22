<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('program_members', function (Blueprint $table) {
            $table->string('referral_code', 64)->nullable()->unique();
        });

        Schema::create('referral_invites', function (Blueprint $table) {
            $table->id();
            $table->foreignId('referrer_program_member_id')->constrained('program_members')->restrictOnDelete();
            $table->string('candidate_contact_hash', 128);
            $table->string('status', 32);
            $table->timestamp('candidate_joined_at')->nullable();
            $table->timestamps();
            $table->unique(['referrer_program_member_id', 'candidate_contact_hash'], 'referral_invites_referrer_candidate_unique');
        });

        Schema::create('referral_events', function (Blueprint $table) {
            $table->id();
            $table->foreignId('referral_invite_id')->constrained()->restrictOnDelete();
            $table->foreignId('actor_id')->nullable()->constrained('users')->restrictOnDelete();
            $table->string('event_type', 64);
            $table->timestamp('occurred_at');
            $table->text('reason')->nullable();
        });

        Schema::create('notifications', function (Blueprint $table) {
            $table->id();
            $table->foreignId('program_member_id')->constrained()->restrictOnDelete();
            $table->string('event_type', 64);
            $table->string('channel', 32);
            $table->json('payload_json');
            $table->string('status', 32);
            $table->timestamp('scheduled_at');
            $table->timestamp('sent_at')->nullable();
            $table->index(['status', 'scheduled_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('notifications');
        Schema::dropIfExists('referral_events');
        Schema::dropIfExists('referral_invites');

        Schema::table('program_members', function (Blueprint $table) {
            $table->dropUnique(['referral_code']);
            $table->dropColumn('referral_code');
        });
    }
};
