<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('shop_products', function (Blueprint $table): void {
            $table->string('base_unit_label', 40)->nullable()->after('size_with_dimension');
            $table->boolean('allow_sub_unit_sale')->default(false)->after('discount_per_item');
            $table->string('sub_unit_name', 40)->nullable()->after('allow_sub_unit_sale');
            $table->decimal('sub_units_per_unit', 12, 2)->default(1)->after('sub_unit_name');
            $table->decimal('sub_unit_retail_price', 12, 2)->default(0)->after('sub_units_per_unit');
            $table->decimal('sub_unit_discount', 12, 2)->default(0)->after('sub_unit_retail_price');
        });

        Schema::table('shop_sale_items', function (Blueprint $table): void {
            $table->boolean('sold_as_sub_unit')->default(false)->after('product_name');
            $table->string('unit_label', 40)->nullable()->after('sold_as_sub_unit');
            $table->decimal('base_quantity', 14, 4)->nullable()->after('quantity');
        });

        // Increase decimal precision to 4 decimal places on MySQL so fractional sub-units
        // (e.g., 1/12 Card = 0.0833, 1g = 0.0010 kg) never drift.
        if (Schema::getConnection()->getDriverName() !== 'sqlite') {
            Schema::table('shop_products', function (Blueprint $table): void {
                $table->decimal('stock_quantity', 14, 4)->default(0)->change();
            });

            Schema::table('shop_stock_batches', function (Blueprint $table): void {
                $table->decimal('received_quantity', 14, 4)->change();
                $table->decimal('remaining_quantity', 14, 4)->change();
            });

            Schema::table('shop_stock_movements', function (Blueprint $table): void {
                $table->decimal('quantity_change', 14, 4)->change();
            });

            Schema::table('shop_sale_items', function (Blueprint $table): void {
                $table->decimal('quantity', 14, 4)->change();
            });
        }
    }

    public function down(): void
    {
        Schema::table('shop_sale_items', function (Blueprint $table): void {
            $table->dropColumn(['sold_as_sub_unit', 'unit_label', 'base_quantity']);
        });

        Schema::table('shop_products', function (Blueprint $table): void {
            $table->dropColumn([
                'base_unit_label',
                'allow_sub_unit_sale',
                'sub_unit_name',
                'sub_units_per_unit',
                'sub_unit_retail_price',
                'sub_unit_discount',
            ]);
        });
    }
};
