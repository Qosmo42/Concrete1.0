<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('partnership_categories', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('event_id')->constrained()->restrictOnDelete();
            $table->string('name', 120);
            $table->integer('display_order')->default(0);
            $table->smallInteger('visual_priority')->default(1);
            $table->boolean('is_active')->default(true);
            $table->timestamps();
            $table->unique(['event_id', 'name']);
            $table->unique(['event_id', 'id']);
        });
        Schema::create('event_partners', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('event_id')->constrained()->restrictOnDelete();
            $table->foreignId('partnership_category_id');
            $table->foreign(['event_id', 'partnership_category_id'], 'event_partner_category_fk')
                ->references(['event_id', 'id'])->on('partnership_categories')->restrictOnDelete();
            $table->string('name', 160);
            $table->string('logo_path');
            $table->string('website_url', 2048)->nullable();
            $table->text('description')->nullable();
            $table->integer('display_order')->default(0);
            $table->boolean('is_published')->default(false);
            $table->timestamps();
            $table->index(['event_id', 'partnership_category_id', 'is_published', 'display_order'], 'partner_showcase_idx');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('event_partners');
        Schema::dropIfExists('partnership_categories');
    }
};
