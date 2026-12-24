<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('account_registration_settings', function (Blueprint $table): void {
            $table->boolean('contacts_published')->default(false);
        });
    }

    public function down(): void
    {
        throw new RuntimeException('Contact publication settings require a reviewed rollback.');
    }
};
