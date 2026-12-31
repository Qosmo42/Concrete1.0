<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('shop_sales', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('user_id')->constrained('users')->cascadeOnDelete();
            $table->string('bill_number', 60);
            $table->string('customer_name', 120)->nullable();
            $table->string('customer_phone', 30)->nullable();
            $table->string('payment_method', 30)->default('cash');
            $table->decimal('subtotal', 12, 2)->default(0);
            $table->decimal('discount_amount', 12, 2)->default(0);
            $table->decimal('total_amount', 12, 2)->default(0);
            $table->decimal('cost_total', 12, 2)->default(0);
            $table->decimal('profit_total', 12, 2)->default(0);
            $table->decimal('amount_tendered', 12, 2)->default(0);
            $table->decimal('change_amount', 12, 2)->default(0);
            $table->string('status', 20)->default('completed');
            $table->text('notes')->nullable();
            $table->timestamp('sold_at')->useCurrent();
            $table->timestamps();

            $table->unique(['user_id', 'bill_number']);
            $table->index(['user_id', 'sold_at']);
            $table->index(['user_id', 'status']);
        });

        Schema::create('shop_sale_items', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('shop_sale_id')->constrained('shop_sales')->cascadeOnDelete();
            $table->foreignId('shop_product_id')->nullable()->constrained('shop_products')->nullOnDelete();
            $table->string('product_code', 60)->nullable();
            $table->string('barcode', 100)->nullable();
            $table->string('product_name');
            $table->decimal('quantity', 12, 2);
            $table->decimal('unit_price', 12, 2);
            $table->decimal('unit_cost', 12, 2)->default(0);
            $table->decimal('discount_amount', 12, 2)->default(0);
            $table->decimal('line_total', 12, 2);
            $table->decimal('line_cost', 12, 2)->default(0);
            $table->decimal('line_profit', 12, 2)->default(0);
            $table->timestamps();
        });

        Schema::create('shop_expenses', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('user_id')->constrained('users')->cascadeOnDelete();
            $table->string('expense_ref', 60);
            $table->string('category', 60);
            $table->string('title', 160);
            $table->decimal('amount', 12, 2);
            $table->string('payment_method', 30)->default('cash');
            $table->date('expense_date');
            $table->text('notes')->nullable();
            $table->timestamps();

            $table->index(['user_id', 'expense_date']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('shop_expenses');
        Schema::dropIfExists('shop_sale_items');
        Schema::dropIfExists('shop_sales');
    }
};
