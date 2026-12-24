<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('announcements', function (Blueprint $table): void {
            $table->string('category', 20)->default('general')->after('content');
            $table->string('summary', 300)->nullable()->after('category');
            $table->boolean('is_important')->default(false)->after('summary');
            $table->boolean('is_pinned')->default(false)->after('is_important');
            $table->index(['event_id', 'category', 'status', 'published_at']);
            $table->index(['event_id', 'is_pinned', 'published_at']);
        });
    }

    public function down(): void
    {
        Schema::table('announcements', function (Blueprint $table): void {
            $table->dropIndex(['announcements_event_id_category_status_published_at_index']);
            $table->dropIndex(['announcements_event_id_is_pinned_published_at_index']);
            $table->dropColumn(['category', 'summary', 'is_important', 'is_pinned']);
        });
    }
};
