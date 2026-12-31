<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('suppliers', function (Blueprint $table) {
            $table->id();
            $table->foreignId('distributor_id')->constrained('distributors')->cascadeOnDelete();
            $table->string('name', 120);
            $table->string('contact_person', 100)->nullable();
            $table->string('phone', 30);
            $table->string('email', 120)->nullable();
            $table->string('address', 255)->nullable();
            $table->text('notes')->nullable();
            $table->boolean('is_active')->default(true);
            $table->timestamps();
            $table->index(['distributor_id', 'is_active']);
        });

        Schema::create('measurements', function (Blueprint $table) {
            $table->id();
            $table->foreignId('distributor_id')->constrained('distributors')->cascadeOnDelete();
            $table->string('name', 60);
            $table->string('symbol', 20);
            $table->boolean('is_active')->default(true);
            $table->timestamps();
            $table->unique(['distributor_id', 'symbol']);
        });

        Schema::create('product_categories', function (Blueprint $table) {
            $table->id();
            $table->foreignId('distributor_id')->constrained('distributors')->cascadeOnDelete();
            $table->string('name', 100);
            $table->text('description')->nullable();
            $table->boolean('is_active')->default(true);
            $table->timestamps();
            $table->unique(['distributor_id', 'name']);
        });

        Schema::create('products', function (Blueprint $table) {
            $table->id();
            $table->foreignId('distributor_id')->constrained('distributors')->cascadeOnDelete();
            $table->foreignId('product_category_id')->nullable()->constrained('product_categories')->nullOnDelete();
            $table->foreignId('measurement_id')->nullable()->constrained('measurements')->nullOnDelete();
            $table->string('barcode', 80)->nullable();
            $table->string('product_code', 80)->nullable();
            $table->string('name', 150);
            $table->string('product_size', 50)->nullable();
            $table->json('images')->nullable();
            $table->text('description')->nullable();
            $table->decimal('wholesale_price', 12, 2)->default(0);
            $table->decimal('discount_percentage', 5, 2)->default(0);
            $table->decimal('stock_quantity', 12, 2)->default(0);
            $table->decimal('reorder_level', 12, 2)->default(10);
            $table->boolean('is_active')->default(true);
            $table->timestamps();

            $table->unique(['distributor_id', 'barcode']);
            $table->unique(['distributor_id', 'product_code']);
            $table->index(['distributor_id', 'is_active']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('products');
        Schema::dropIfExists('product_categories');
        Schema::dropIfExists('measurements');
        Schema::dropIfExists('suppliers');
    }
};
