<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('participant_consents', function (Blueprint $table): void {
            $table->unique(['user_id', 'privacy_policy_version', 'content_sha256'], 'participant_consents_user_version_hash_unique');
            $table->dropUnique(['user_id', 'privacy_policy_version']);
        });

        Schema::table('terms_acceptances', function (Blueprint $table): void {
            $table->unique(['user_id', 'terms_version', 'content_sha256'], 'terms_acceptances_user_version_hash_unique');
            $table->dropUnique(['user_id', 'terms_version']);
        });
    }

    public function down(): void
    {
        throw new RuntimeException('Historical legal acceptance records require a reviewed data-preserving rollback.');
    }
};
