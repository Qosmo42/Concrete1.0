<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('participant_consents', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('user_id')->constrained()->restrictOnDelete();
            $table->string('privacy_policy_version', 80);
            $table->timestampTz('accepted_at');
            $table->timestampsTz();
            $table->unique(['user_id', 'privacy_policy_version']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('participant_consents');
    }
};
