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
        Schema::create('registration_links', function (Blueprint $table): void {
            $table->id();
            $table->uuid('public_id')->default(DB::raw(PublicId::databaseDefault()))->unique();
            $table->foreignId('program_id')->constrained()->restrictOnDelete();
            $table->string('token_hash', 64)->unique();
            $table->date('start_date');
            $table->date('end_date');
            $table->timestamp('expires_at')->index();
            $table->timestamp('revoked_at')->nullable();
            $table->timestamp('created_at');
        });
        Schema::table('program_members', function (Blueprint $table): void {
            $table->timestamp('self_registered_at')->nullable();
            $table->decimal('initial_weight_kg', 5, 2)->nullable();
            $table->decimal('initial_height_cm', 5, 2)->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('program_members', fn (Blueprint $table) => $table->dropColumn([
            'self_registered_at', 'initial_weight_kg', 'initial_height_cm',
        ]));
        Schema::dropIfExists('registration_links');
    }
};
