<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('reward_platforms', function (Blueprint $table): void {
            $table->id();
            $table->string('name', 100);
            // The exact value stored on rewards.platform (varchar(32)), kept separate from the
            // admin-facing display name so renaming a platform never touches old reward rows.
            $table->string('slug', 32)->unique();
            $table->timestamps();
        });

        $now = now();
        DB::table('reward_platforms')->insert([
            ['name' => 'Shopee', 'slug' => 'shopee', 'created_at' => $now, 'updated_at' => $now],
            ['name' => 'TikTok Shop', 'slug' => 'tiktok_shop', 'created_at' => $now, 'updated_at' => $now],
        ]);
    }

    public function down(): void
    {
        Schema::dropIfExists('reward_platforms');
    }
};
