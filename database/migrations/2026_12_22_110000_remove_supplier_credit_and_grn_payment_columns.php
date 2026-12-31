<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('grns', function (Blueprint $table) {
            if (Schema::hasColumn('grns', 'payment_method')) {
                $table->dropIndex(['payment_method']);
            }
            if (Schema::hasColumn('grns', 'payment_status')) {
                $table->dropIndex(['payment_status']);
            }
            $columns = array_filter(
                ['payment_method', 'payment_status', 'due_date'],
                fn (string $col) => Schema::hasColumn('grns', $col),
            );
            if ($columns !== []) {
                $table->dropColumn($columns);
            }
        });

        Schema::table('suppliers', function (Blueprint $table) {
            $columns = array_filter(
                ['credit_limit', 'credit_balance'],
                fn (string $col) => Schema::hasColumn('suppliers', $col),
            );
            if ($columns !== []) {
                $table->dropColumn($columns);
            }
        });
    }

    public function down(): void
    {
        Schema::table('suppliers', function (Blueprint $table) {
            $table->decimal('credit_limit', 14, 2)->default(0)->after('address');
            $table->decimal('credit_balance', 14, 2)->default(0)->after('credit_limit');
        });

        Schema::table('grns', function (Blueprint $table) {
            $table->string('payment_method', 20)->default('cash')->after('received_date')->index();
            $table->string('payment_status', 20)->default('paid')->after('payment_method')->index();
            $table->date('due_date')->nullable()->after('payment_status');
        });
    }
};
