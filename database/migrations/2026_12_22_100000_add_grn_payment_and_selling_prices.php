<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('suppliers', function (Blueprint $table) {
            $table->decimal('credit_limit', 14, 2)->default(0)->after('address');
            $table->decimal('credit_balance', 14, 2)->default(0)->after('credit_limit');
        });

        Schema::table('products', function (Blueprint $table) {
            $table->string('selling_packaging_type', 30)->default('unit')->after('wholesale_price');
            $table->decimal('items_per_pack', 12, 2)->default(1)->after('selling_packaging_type');
            $table->decimal('pack_selling_price', 12, 2)->default(0)->after('items_per_pack');
        });

        Schema::table('grns', function (Blueprint $table) {
            $table->string('payment_method', 20)->default('cash')->after('received_date')->index();
            $table->string('payment_status', 20)->default('paid')->after('payment_method')->index();
            $table->date('due_date')->nullable()->after('payment_status');
        });

        Schema::table('grn_items', function (Blueprint $table) {
            $table->decimal('selling_pack_price', 12, 2)->default(0)->after('total_price');
            $table->decimal('selling_unit_price', 12, 2)->default(0)->after('selling_pack_price');
        });

        Schema::table('stock_batches', function (Blueprint $table) {
            $table->decimal('selling_pack_price', 12, 2)->default(0)->after('unit_cost');
            $table->decimal('selling_unit_price', 12, 2)->default(0)->after('selling_pack_price');
        });
    }

    public function down(): void
    {
        Schema::table('stock_batches', function (Blueprint $table) {
            $table->dropColumn(['selling_pack_price', 'selling_unit_price']);
        });

        Schema::table('grn_items', function (Blueprint $table) {
            $table->dropColumn(['selling_pack_price', 'selling_unit_price']);
        });

        Schema::table('grns', function (Blueprint $table) {
            $table->dropColumn(['payment_method', 'payment_status', 'due_date']);
        });

        Schema::table('products', function (Blueprint $table) {
            $table->dropColumn(['selling_packaging_type', 'items_per_pack', 'pack_selling_price']);
        });

        Schema::table('suppliers', function (Blueprint $table) {
            $table->dropColumn(['credit_limit', 'credit_balance']);
        });
    }
};
