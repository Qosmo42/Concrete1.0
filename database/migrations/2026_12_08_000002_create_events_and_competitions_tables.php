<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('events', function (Blueprint $table) {
            $table->id();
            $table->string('name', 160);
            $table->string('slug', 180)->unique();
            $table->smallInteger('year')->unique();
            $table->string('organizer')->nullable();
            $table->text('description')->nullable();
            $table->string('venue')->nullable();
            $table->timestampTz('start_at')->nullable();
            $table->timestampTz('end_at')->nullable();
            $table->string('status', 20)->default('draft');
            $table->timestampTz('published_at')->nullable();
            $table->timestampsTz();

            $table->index(['status', 'published_at']);
        });

        DB::statement('ALTER TABLE events ADD CONSTRAINT events_year_check CHECK (year > 0)');
        DB::statement("ALTER TABLE events ADD CONSTRAINT events_status_check CHECK (status IN ('draft', 'published', 'completed', 'archived'))");
        DB::statement('ALTER TABLE events ADD CONSTRAINT events_date_range_check CHECK (start_at IS NULL OR end_at IS NULL OR end_at >= start_at)');
        DB::statement("ALTER TABLE events ADD CONSTRAINT events_published_at_check CHECK (status <> 'published' OR published_at IS NOT NULL)");

        Schema::create('competitions', function (Blueprint $table) {
            $table->id();
            $table->foreignId('event_id')->constrained()->restrictOnDelete();
            $table->string('name', 160);
            $table->string('slug', 120);
            $table->text('short_description')->nullable();
            $table->text('description')->nullable();
            $table->string('registration_type', 20)->nullable();
            $table->smallInteger('minimum_members')->nullable();
            $table->smallInteger('maximum_members')->nullable();
            $table->integer('quota')->nullable();
            $table->timestampTz('registration_opens_at')->nullable();
            $table->timestampTz('registration_closes_at')->nullable();
            $table->timestampTz('competition_starts_at')->nullable();
            $table->timestampTz('competition_ends_at')->nullable();
            $table->string('guidebook_path', 1024)->nullable();
            $table->string('status', 20)->default('draft');
            $table->smallInteger('sort_order')->default(0);
            $table->timestampsTz();

            $table->unique(['event_id', 'slug']);
            $table->unique(['id', 'event_id']);
            $table->index(['event_id', 'status', 'sort_order']);
            $table->index(['status', 'registration_opens_at', 'registration_closes_at']);
        });

        DB::statement("ALTER TABLE competitions ADD CONSTRAINT competitions_status_check CHECK (status IN ('draft', 'published', 'closed', 'cancelled'))");
        DB::statement("ALTER TABLE competitions ADD CONSTRAINT competitions_registration_type_check CHECK (registration_type IS NULL OR registration_type IN ('individual', 'team'))");
        DB::statement('ALTER TABLE competitions ADD CONSTRAINT competitions_minimum_members_check CHECK (minimum_members IS NULL OR minimum_members > 0)');
        DB::statement('ALTER TABLE competitions ADD CONSTRAINT competitions_maximum_members_check CHECK (maximum_members IS NULL OR maximum_members > 0)');
        DB::statement('ALTER TABLE competitions ADD CONSTRAINT competitions_member_range_check CHECK (minimum_members IS NULL OR maximum_members IS NULL OR minimum_members <= maximum_members)');
        DB::statement('ALTER TABLE competitions ADD CONSTRAINT competitions_quota_check CHECK (quota IS NULL OR quota > 0)');
        DB::statement('ALTER TABLE competitions ADD CONSTRAINT competitions_registration_range_check CHECK (registration_opens_at IS NULL OR registration_closes_at IS NULL OR registration_closes_at >= registration_opens_at)');
        DB::statement('ALTER TABLE competitions ADD CONSTRAINT competitions_schedule_range_check CHECK (competition_starts_at IS NULL OR competition_ends_at IS NULL OR competition_ends_at >= competition_starts_at)');
        DB::statement('ALTER TABLE competitions ADD CONSTRAINT competitions_sort_order_check CHECK (sort_order >= 0)');
    }

    public function down(): void
    {
        Schema::dropIfExists('competitions');
        Schema::dropIfExists('events');
    }
};
