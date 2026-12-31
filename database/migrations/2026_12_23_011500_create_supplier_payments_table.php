<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('grns', function (Blueprint $table): void {
            $table->decimal('paid_amount', 12, 2)->default(0)->after('total_amount');
            $table->string('payment_status', 20)->default('unpaid')->after('paid_amount');
        });

        Schema::create('supplier_payments', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('distributor_id')->constrained('distributors')->cascadeOnDelete();
            $table->foreignId('supplier_id')->constrained('suppliers')->cascadeOnDelete();
            $table->foreignId('grn_id')->nullable()->constrained('grns')->nullOnDelete();
            $table->string('payment_reference', 60);
            $table->decimal('amount', 12, 2);
            $table->string('payment_method', 30)->default('bank_transfer');
            $table->string('cheque_or_slip_ref', 80)->nullable();
            $table->string('payment_slip')->nullable();
            $table->date('payment_date');
            $table->text('notes')->nullable();
            $table->foreignId('recorded_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();

            $table->index(['distributor_id', 'supplier_id']);
            $table->index(['distributor_id', 'grn_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('supplier_payments');

        Schema::table('grns', function (Blueprint $table): void {
            $table->dropColumn(['paid_amount', 'payment_status']);
        });
    }
};
