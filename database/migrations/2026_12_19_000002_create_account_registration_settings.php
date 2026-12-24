<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('account_registration_settings', function (Blueprint $table): void {
            $table->unsignedSmallInteger('id')->primary();
            $table->boolean('is_open')->default(true);
            $table->timestampsTz();
        });
        DB::statement('ALTER TABLE account_registration_settings ADD CONSTRAINT account_registration_singleton CHECK (id = 1)');
        DB::table('account_registration_settings')->insert(['id' => 1, 'is_open' => true, 'created_at' => now(), 'updated_at' => now()]);
    }

    public function down(): void
    {
        throw new RuntimeException('Account registration settings require a reviewed rollback.');
    }
};
