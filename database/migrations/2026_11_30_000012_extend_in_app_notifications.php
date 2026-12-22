<?php

use App\Support\PublicId;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('notifications', function (Blueprint $table): void {
            $table->uuid('public_id')->nullable()->unique();
            $table->string('event_key', 191)->nullable();
            $table->timestamp('read_at')->nullable();
            $table->unique(['program_member_id', 'event_key'], 'notification_event_unique');
        });
        DB::table('notifications')->whereNull('public_id')->select('id')->chunkById(500, function ($rows): void {
            foreach ($rows as $row) {
                DB::table('notifications')->where('id', $row->id)->whereNull('public_id')->update(['public_id' => (string) Str::uuid()]);
            }
        });
        Schema::table('notifications', fn (Blueprint $table) => $table->uuid('public_id')
            ->default(DB::raw(PublicId::databaseDefault()))->change());
        Schema::create('notification_preferences', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('program_member_id')->unique()->constrained()->restrictOnDelete();
            $table->boolean('checkin_reminders')->default(false);
            $table->boolean('mission_reminders')->default(false);
        });
    }

    public function down(): void
    {
        throw new RuntimeException('Retain notification history; disable Phase 2 flags to roll back application code.');
    }
};
