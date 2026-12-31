<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('shop_sales', function (Blueprint $table): void {
            $table->decimal('credit_paid_amount', 12, 2)->default(0)->after('change_amount');
            $table->timestamp('credit_settled_at')->nullable()->after('credit_paid_amount');
            $table->string('credit_payment_method', 30)->nullable()->after('credit_settled_at');
        });
    }

    public function down(): void
    {
        Schema::table('shop_sales', function (Blueprint $table): void {
            $table->dropColumn(['credit_paid_amount', 'credit_settled_at', 'credit_payment_method']);
        });
    }
};
