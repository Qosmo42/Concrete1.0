<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('point_transactions', function (Blueprint $table) {
            $table->date('ranking_date')->nullable();
            $table->index(['ranking_eligible', 'ranking_date']);
        });
    }

    public function down(): void
    {
        Schema::table('point_transactions', function (Blueprint $table) {
            $table->dropIndex(['ranking_eligible', 'ranking_date']);
            $table->dropColumn('ranking_date');
        });
    }
};
