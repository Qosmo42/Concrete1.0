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
        Schema::table('reward_claims', function (Blueprint $table): void {
            $table->uuid('public_id')->nullable()->unique();
            $table->timestamp('expires_at')->nullable();
            $table->json('policy_json')->nullable();
            $table->index(['status', 'expires_at']);
        });
        DB::table('reward_claims')->whereNull('public_id')->select('id')->chunkById(500, function ($rows): void {
            foreach ($rows as $row) {
                DB::table('reward_claims')->where('id', $row->id)->whereNull('public_id')->update(['public_id' => (string) Str::uuid()]);
            }
        });
        Schema::table('reward_claims', fn (Blueprint $table) => $table->uuid('public_id')
            ->default(DB::raw(PublicId::databaseDefault()))->change());
        Schema::table('point_transactions', function (Blueprint $table): void {
            $table->foreignId('reversal_of_id')->nullable()->unique()->constrained('point_transactions')->restrictOnDelete();
        });
    }

    public function down(): void
    {
        throw new RuntimeException('Retain redemption history; disable Phase 2 flags to roll back application code.');
    }
};
