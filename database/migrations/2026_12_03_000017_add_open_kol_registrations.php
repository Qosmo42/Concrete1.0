<?php

use App\Support\PublicId;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('kol_registrations', function (Blueprint $table): void {
            $table->id();
            $table->uuid('public_id')->default(DB::raw(PublicId::databaseDefault()))->unique();
            $table->foreignId('user_id')->unique()->constrained()->restrictOnDelete();
            $table->foreignId('program_member_id')->nullable()->unique()->constrained()->restrictOnDelete();
            $table->decimal('initial_weight_kg', 5, 2)->nullable();
            $table->decimal('initial_height_cm', 5, 2)->nullable();
            $table->timestamp('created_at')->index();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('kol_registrations');
    }
};
