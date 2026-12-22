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
        Schema::table('referral_invites', function (Blueprint $table): void {
            $table->uuid('public_id')->nullable()->unique();
            $table->foreignId('candidate_program_member_id')->nullable()->unique()->constrained('program_members')->restrictOnDelete();
            $table->string('idempotency_key', 128)->nullable();
            $table->unsignedInteger('bonus_points')->default(0);
            $table->json('policy_json')->nullable();
            $table->unique(['referrer_program_member_id', 'idempotency_key'], 'referral_request_unique');
        });
        DB::table('referral_invites')->whereNull('public_id')->select('id')->chunkById(500, function ($rows): void {
            foreach ($rows as $row) {
                DB::table('referral_invites')->where('id', $row->id)->whereNull('public_id')->update(['public_id' => (string) Str::uuid()]);
            }
        });
        Schema::table('referral_invites', fn (Blueprint $table) => $table->uuid('public_id')
            ->default(DB::raw(PublicId::databaseDefault()))->change());
        Schema::create('referral_candidates', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('program_id')->constrained()->restrictOnDelete();
            $table->foreignId('referral_invite_id')->constrained()->restrictOnDelete();
            $table->string('candidate_contact_hash', 128);
            $table->unique(['program_id', 'candidate_contact_hash'], 'referral_candidate_program_unique');
            $table->unique('referral_invite_id');
        });
        DB::table('referral_invites as r')->join('program_members as pm', 'pm.id', '=', 'r.referrer_program_member_id')
            ->select(['r.id', 'pm.program_id', 'r.candidate_contact_hash'])->orderBy('r.id')->chunkById(500, function ($rows): void {
                foreach ($rows as $row) {
                    DB::table('referral_candidates')->insertOrIgnore([
                        'program_id' => $row->program_id, 'referral_invite_id' => $row->id,
                        'candidate_contact_hash' => $row->candidate_contact_hash,
                    ]);
                }
            }, 'r.id', 'id');
    }

    public function down(): void
    {
        throw new RuntimeException('Retain referral history; disable Phase 2 flags to roll back application code.');
    }
};
