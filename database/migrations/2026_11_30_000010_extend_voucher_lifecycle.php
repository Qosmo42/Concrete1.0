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
        Schema::table('issued_vouchers', function (Blueprint $table): void {
            $table->uuid('public_id')->nullable()->unique();
            $table->foreignId('used_by')->nullable()->constrained('users')->restrictOnDelete();
            $table->string('use_key', 128)->nullable();
            $table->index(['status', 'expires_at']);
        });
        DB::table('issued_vouchers')->whereNull('public_id')->select('id')->chunkById(500, function ($rows): void {
            foreach ($rows as $row) {
                DB::table('issued_vouchers')->where('id', $row->id)->whereNull('public_id')->update(['public_id' => (string) Str::uuid()]);
            }
        });
        Schema::table('issued_vouchers', fn (Blueprint $table) => $table->uuid('public_id')
            ->default(DB::raw(PublicId::databaseDefault()))->change());
    }

    public function down(): void
    {
        throw new RuntimeException('Retain voucher history; disable Phase 2 flags to roll back application code.');
    }
};
