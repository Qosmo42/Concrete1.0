<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('participant_consents', function (Blueprint $table): void {
            $table->char('content_sha256', 64)->nullable();
        });
        Schema::table('terms_acceptances', function (Blueprint $table): void {
            $table->char('content_sha256', 64)->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('participant_consents', function (Blueprint $table): void {
            $table->dropColumn('content_sha256');
        });
        Schema::table('terms_acceptances', function (Blueprint $table): void {
            $table->dropColumn('content_sha256');
        });
    }
};
