<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('shop_products', function (Blueprint $table): void {
            $table->string('product_code', 60)->nullable()->after('barcode');
            $table->unique(['user_id', 'product_code']);
        });

        // Backfill clean shop product codes (SHP-0001, SHP-0002, ...) for existing rows per shop owner
        $userIds = DB::table('shop_products')->distinct()->pluck('user_id');

        foreach ($userIds as $userId) {
            $rows = DB::table('shop_products')
                ->where('user_id', $userId)
                ->whereNull('product_code')
                ->orderBy('id')
                ->get(['id']);

            $seq = 1;
            foreach ($rows as $row) {
                $code = 'SHP-' . str_pad((string) $seq, 4, '0', STR_PAD_LEFT);
                while (
                    DB::table('shop_products')
                        ->where('user_id', $userId)
                        ->where('product_code', $code)
                        ->exists()
                ) {
                    $seq++;
                    $code = 'SHP-' . str_pad((string) $seq, 4, '0', STR_PAD_LEFT);
                }

                DB::table('shop_products')
                    ->where('id', $row->id)
                    ->update(['product_code' => $code]);

                $seq++;
            }
        }
    }

    public function down(): void
    {
        Schema::table('shop_products', function (Blueprint $table): void {
            $table->dropUnique(['user_id', 'product_code']);
            $table->dropColumn('product_code');
        });
    }
};
