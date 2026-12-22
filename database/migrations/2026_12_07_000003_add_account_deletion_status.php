<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table): void {
            $table->string('status', 32)->default('inactive')->change();
            $table->timestamp('deleted_at')->nullable()->index();
        });
        Schema::table('program_members', fn (Blueprint $table) => $table->string('status', 32)->default('invited')->change());
    }

    public function down(): void
    {
        throw new RuntimeException('Deleted accounts and erased personal data cannot be restored.');
    }
};
