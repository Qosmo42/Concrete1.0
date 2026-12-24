<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table): void {
            $table->timestampTz('school_prerequisite_confirmed_at')->nullable();
            $table->char('school_prerequisite_sop_sha256', 64)->nullable();
        });
        DB::statement('ALTER TABLE users ADD CONSTRAINT users_school_prerequisite_check CHECK ((school_prerequisite_confirmed_at IS NULL AND school_prerequisite_sop_sha256 IS NULL) OR (school_prerequisite_confirmed_at IS NOT NULL AND school_prerequisite_sop_sha256 IS NOT NULL))');
    }

    public function down(): void
    {
        throw new RuntimeException('School prerequisite evidence needs a reviewed data-preserving rollback.');
    }
};
