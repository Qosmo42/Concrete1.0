<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('purchase_order_items', function (Blueprint $table) {
            $table->string('packaging_type', 30)->default('unit')->after('measurement_label');
            $table->decimal('pack_quantity', 12, 2)->default(1)->after('packaging_type');
            $table->decimal('items_per_pack', 12, 2)->default(1)->after('pack_quantity');
        });

        Schema::table('grn_items', function (Blueprint $table) {
            $table->string('packaging_type', 30)->default('unit')->after('measurement_label');
            $table->decimal('pack_quantity', 12, 2)->default(1)->after('packaging_type');
            $table->decimal('items_per_pack', 12, 2)->default(1)->after('pack_quantity');
            $table->decimal('pack_price', 12, 2)->default(0)->after('items_per_pack');
        });

        Schema::table('stock_batches', function (Blueprint $table) {
            $table->string('packaging_type', 30)->default('unit')->after('expiry_date');
            $table->decimal('pack_quantity', 12, 2)->default(1)->after('packaging_type');
            $table->decimal('items_per_pack', 12, 2)->default(1)->after('pack_quantity');
            $table->decimal('pack_cost', 12, 2)->default(0)->after('items_per_pack');
        });
    }

    public function down(): void
    {
        Schema::table('stock_batches', function (Blueprint $table) {
            $table->dropColumn(['packaging_type', 'pack_quantity', 'items_per_pack', 'pack_cost']);
        });

        Schema::table('grn_items', function (Blueprint $table) {
            $table->dropColumn(['packaging_type', 'pack_quantity', 'items_per_pack', 'pack_price']);
        });

        Schema::table('purchase_order_items', function (Blueprint $table) {
            $table->dropColumn(['packaging_type', 'pack_quantity', 'items_per_pack']);
        });
    }
};
