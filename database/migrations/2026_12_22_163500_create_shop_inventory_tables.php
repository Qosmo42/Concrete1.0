<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('shop_products', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('user_id')->constrained('users')->cascadeOnDelete();
            $table->string('barcode', 100)->nullable();
            $table->string('name');
            $table->string('category_name', 120)->nullable();
            $table->string('brand_name', 120)->nullable();
            $table->string('size_with_dimension', 100)->nullable();
            $table->string('image')->nullable();
            $table->decimal('stock_quantity', 12, 2)->default(0);
            $table->decimal('retail_price', 12, 2)->default(0);
            $table->decimal('last_buying_cost', 12, 2)->default(0);
            $table->decimal('low_stock_alert', 12, 2)->default(5);
            $table->text('notes')->nullable();
            $table->timestamps();

            $table->unique(['user_id', 'barcode']);
            $table->index(['user_id', 'name']);
        });

        Schema::create('shop_product_links', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('user_id')->constrained('users')->cascadeOnDelete();
            $table->foreignId('shop_product_id')->constrained('shop_products')->cascadeOnDelete();
            $table->foreignId('distributor_id')->constrained('distributors')->cascadeOnDelete();
            $table->foreignId('distributor_product_id')->constrained('products')->cascadeOnDelete();
            $table->timestamps();

            $table->unique(['user_id', 'distributor_product_id']);
            $table->index(['user_id', 'shop_product_id']);
        });

        Schema::create('shop_stock_batches', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('user_id')->constrained('users')->cascadeOnDelete();
            $table->foreignId('shop_product_id')->constrained('shop_products')->cascadeOnDelete();
            $table->foreignId('distributor_id')->nullable()->constrained('distributors')->nullOnDelete();
            $table->foreignId('order_id')->nullable()->constrained('orders')->nullOnDelete();
            $table->foreignId('order_item_id')->nullable()->constrained('order_items')->nullOnDelete();
            $table->string('order_number', 60)->nullable();
            $table->string('distributor_name')->nullable();
            $table->decimal('received_quantity', 12, 2);
            $table->decimal('remaining_quantity', 12, 2);
            $table->decimal('unit_cost', 12, 2)->default(0);
            $table->date('received_date');
            $table->date('expiry_date')->nullable();
            $table->timestamps();

            $table->index(['user_id', 'shop_product_id']);
            $table->index('order_id');
        });

        Schema::create('shop_stock_movements', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('user_id')->constrained('users')->cascadeOnDelete();
            $table->foreignId('shop_product_id')->constrained('shop_products')->cascadeOnDelete();
            $table->string('type', 30);
            $table->decimal('quantity_change', 12, 2);
            $table->decimal('unit_price', 12, 2)->default(0);
            $table->string('reference', 100)->nullable();
            $table->string('notes')->nullable();
            $table->timestamps();

            $table->index(['user_id', 'shop_product_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('shop_stock_movements');
        Schema::dropIfExists('shop_stock_batches');
        Schema::dropIfExists('shop_product_links');
        Schema::dropIfExists('shop_products');
    }
};
