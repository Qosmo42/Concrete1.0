<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('events', function (Blueprint $table): void {
            $table->timestampTz('officially_closed_at')->nullable();
            $table->foreignId('officially_closed_by')->nullable()->constrained('users')->restrictOnDelete();
        });
        Schema::table('registrations', function (Blueprint $table): void {
            $table->timestampTz('retention_processed_at')->nullable();
            $table->timestampTz('legal_hold_until')->nullable();
            $table->text('legal_hold_reason')->nullable();
            $table->index(['legal_hold_until', 'retention_processed_at']);
        });
        DB::statement('ALTER TABLE events ADD CONSTRAINT events_official_closure_pair_check CHECK ((officially_closed_at IS NULL) = (officially_closed_by IS NULL))');
        DB::statement('ALTER TABLE registrations ADD CONSTRAINT registrations_legal_hold_pair_check CHECK ((legal_hold_until IS NULL) = (legal_hold_reason IS NULL))');
        DB::statement('ALTER TABLE registrations ADD CONSTRAINT registrations_legal_hold_reason_check CHECK (legal_hold_reason IS NULL OR length(trim(legal_hold_reason)) > 0)');
    }

    public function down(): void
    {
        throw new RuntimeException('Retention history requires a reviewed data-preserving rollback plan.');
    }
};
