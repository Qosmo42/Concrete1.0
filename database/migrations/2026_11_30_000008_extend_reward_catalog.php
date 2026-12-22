<?php

use App\Support\PublicId;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('rewards', function (Blueprint $table): void {
            $table->uuid('public_id')->nullable()->unique();
            $table->foreignId('program_id')->nullable()->constrained()->restrictOnDelete();
            $table->unsignedInteger('per_member_quota')->default(1);
            $table->unsignedSmallInteger('minimum_program_day')->default(1);
            $table->string('fulfillment', 32)->default('manual');
            $table->unsignedSmallInteger('voucher_valid_days')->default(7);
            $table->text('terms')->nullable();
            $table->timestamp('archived_at')->nullable();
        });

        DB::table('rewards')->whereNull('public_id')->select('id')->chunkById(500, function ($rows): void {
            foreach ($rows as $row) {
                DB::table('rewards')->where('id', $row->id)->whereNull('public_id')->update(['public_id' => (string) Str::uuid()]);
            }
        });

        Schema::table('rewards', fn (Blueprint $table) => $table->uuid('public_id')
            ->default(DB::raw(PublicId::databaseDefault()))->change());
    }

    public function down(): void
    {
        throw new RuntimeException('Retain Phase 2 data; disable feature flags to roll back application code.');
    }
};
