<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (DB::table('users')->whereNull('gender')->exists()) {
            throw new RuntimeException('Users with unknown gender must be resolved before enforcing the required gender column.');
        }

        Schema::table('users', function (Blueprint $table): void {
            $table->enum('gender', ['male', 'female'])->nullable(false)->change();
        });
    }

    public function down(): void
    {
        throw new RuntimeException('Stored gender must be preserved.');
    }
};
