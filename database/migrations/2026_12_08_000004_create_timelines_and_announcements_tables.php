<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('timelines', function (Blueprint $table) {
            $table->id();
            $table->foreignId('event_id')->constrained()->restrictOnDelete();
            $table->unsignedBigInteger('competition_id')->nullable();
            $table->string('title', 200);
            $table->text('description')->nullable();
            $table->timestampTz('starts_at')->nullable();
            $table->timestampTz('ends_at')->nullable();
            $table->string('location')->nullable();
            $table->smallInteger('sort_order')->default(0);
            $table->timestampsTz();

            $table->index(['event_id', 'starts_at', 'sort_order']);
            $table->index(['competition_id', 'starts_at']);
        });

        DB::statement('ALTER TABLE timelines ADD CONSTRAINT timelines_competition_event_fk FOREIGN KEY (competition_id, event_id) REFERENCES competitions (id, event_id) ON DELETE RESTRICT');
        DB::statement('ALTER TABLE timelines ADD CONSTRAINT timelines_date_range_check CHECK (starts_at IS NULL OR ends_at IS NULL OR ends_at >= starts_at)');
        DB::statement('ALTER TABLE timelines ADD CONSTRAINT timelines_sort_order_check CHECK (sort_order >= 0)');

        Schema::create('announcements', function (Blueprint $table) {
            $table->id();
            $table->foreignId('event_id')->constrained()->restrictOnDelete();
            $table->unsignedBigInteger('competition_id')->nullable();
            $table->string('title', 200);
            $table->string('slug', 180);
            $table->text('content');
            $table->string('status', 20)->default('draft');
            $table->timestampTz('published_at')->nullable();
            $table->timestampsTz();

            $table->unique(['event_id', 'slug']);
            $table->index(['event_id', 'status', 'published_at']);
            $table->index(['competition_id', 'status', 'published_at']);
        });

        DB::statement('ALTER TABLE announcements ADD CONSTRAINT announcements_competition_event_fk FOREIGN KEY (competition_id, event_id) REFERENCES competitions (id, event_id) ON DELETE RESTRICT');
        DB::statement("ALTER TABLE announcements ADD CONSTRAINT announcements_status_check CHECK (status IN ('draft', 'published', 'archived'))");
        DB::statement("ALTER TABLE announcements ADD CONSTRAINT announcements_published_at_check CHECK (status <> 'published' OR published_at IS NOT NULL)");
    }

    public function down(): void
    {
        Schema::dropIfExists('announcements');
        Schema::dropIfExists('timelines');
    }
};
