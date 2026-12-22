<?php

use App\Support\IndonesianPhone;
use App\Support\PublicId;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

return new class extends Migration
{
    public function up(): void
    {
        $phones = [];
        foreach (DB::table('users')->whereNotNull('phone')->get(['id', 'phone']) as $user) {
            try {
                $phone = IndonesianPhone::normalize($user->phone);
            } catch (ValidationException) {
                continue;
            }
            if (isset($phones[$phone])) {
                throw new RuntimeException('Canonical phone collision requires reconciliation before migration; no phone values are disclosed.');
            }
            $phones[$phone] = $user->id;
        }
        DB::transaction(function (): void {
            foreach (DB::table('users')->whereNotIn('role', ['member', 'operational_admin'])->lockForUpdate()->get() as $user) {
                DB::table('audit_logs')->insert(['actor_id' => null, 'action' => 'account.legacy_role_revoked',
                    'entity_type' => 'user', 'entity_id' => $user->id, 'before_json' => json_encode(['role' => $user->role, 'status' => $user->status]),
                    'after_json' => json_encode(['role' => 'member', 'status' => 'inactive']),
                    'reason' => 'Unsupported access revoked; operational privileges require a separate authorized process.', 'created_at' => now()]);
                DB::table('users')->where('id', $user->id)->update(['role' => 'member', 'status' => 'inactive', 'remember_token' => null]);
            }
        });
        Schema::table('users', function (Blueprint $table): void {
            $table->enum('role', ['member', 'operational_admin'])->default('member')->change();
            $table->string('phone_e164', 16)->nullable()->unique();
            $table->timestamp('phone_verified_at')->nullable();
            $table->timestamp('onboarded_at')->nullable();
            $table->unsignedInteger('auth_version')->default(0);
        });
        foreach ($phones as $phone => $id) {
            DB::table('users')->where('id', $id)->update(['phone_e164' => $phone]);
        }
        Schema::table('mission_assignments', fn (Blueprint $table) => $table->string('status', 32)->default('to_do')->change());
        Schema::table('mission_submissions', fn (Blueprint $table) => $table->string('status', 32)->change());
        Schema::table('submission_reviews', fn (Blueprint $table) => $table->string('decision', 32)->change());
        Schema::table('mission_assignments', function (Blueprint $table): void {
            $table->json('point_snapshot_json')->nullable();
        });
        Schema::table('missions', function (Blueprint $table): void {
            $table->string('point_event', 64)->nullable()->index();
            $table->foreignId('parent_mission_id')->nullable()->constrained('missions')->restrictOnDelete();
        });
        DB::table('mission_assignments as a')->join('missions as m', 'm.id', '=', 'a.mission_id')
            ->select('a.id', 'm.point_value')->orderBy('a.id')->chunkById(500, function ($rows): void {
                foreach ($rows as $row) {
                    DB::table('mission_assignments')->where('id', $row->id)->update(['point_snapshot_json' => json_encode([
                        'event' => 'mission_approved', 'points' => (int) $row->point_value,
                        'ranking_eligible' => config('hai.mission_ranking_eligible') === true, 'legacy_assignment' => true], JSON_THROW_ON_ERROR)]);
                }
            }, 'a.id', 'id');
        Schema::table('point_rules', function (Blueprint $table): void {
            $table->uuid('public_id')->nullable()->unique();
            $table->string('request_key', 191)->nullable()->unique();
            $table->string('request_hash', 64)->nullable();
        });
        DB::table('point_rules')->whereNull('public_id')->orderBy('id')->chunkById(500, function ($rows): void {
            foreach ($rows as $row) {
                DB::table('point_rules')->where('id', $row->id)->update(['public_id' => (string) Str::uuid()]);
            }
        });
        Schema::table('point_rules', fn (Blueprint $table) => $table->uuid('public_id')->default(DB::raw(PublicId::databaseDefault()))->change());
        Schema::table('point_transactions', function (Blueprint $table): void {
            $table->json('snapshot_json')->nullable();
        });
        DB::table('point_transactions')->orderBy('id')->chunkById(500, function ($rows): void {
            foreach ($rows as $row) {
                DB::table('point_transactions')->where('id', $row->id)->update(['snapshot_json' => json_encode([
                    'event' => $row->event_type, 'points' => (int) $row->points_delta,
                    'ranking_eligible' => (bool) $row->ranking_eligible, 'legacy_transaction' => true], JSON_THROW_ON_ERROR)]);
            }
        });
        DB::transaction(function (): void {
            $defaults = ['onboarding' => 50, 'daily_checkin' => 10, 'weekly_reflection' => 30,
                'healthy_habit_challenge' => 40, 'instagram_story' => 50, 'instagram_reels_tiktok' => 100,
                'content_insights' => 30, 'referral_bonus' => 100];
            foreach ($defaults as $event => $points) {
                DB::table('point_rules')->where('event_type', $event)->where('is_active', true)
                    ->update(['is_active' => false, 'effective_until' => now()]);
                DB::table('point_rules')->insert(['event_type' => $event, 'points' => $points,
                    'ranking_eligible' => ! in_array($event, ['onboarding', 'referral_bonus'], true),
                    'effective_from' => now(), 'is_active' => true]);
            }
        });
        Schema::create('account_invitations', function (Blueprint $table): void {
            $table->id();
            $table->uuid('public_id')->default(DB::raw(PublicId::databaseDefault()))->unique();
            $table->foreignId('user_id')->constrained()->restrictOnDelete();
            $table->foreignId('program_member_id')->nullable()->constrained()->restrictOnDelete();
            $table->string('token_hash', 64)->unique();
            $table->string('purpose', 32);
            $table->string('phone_e164', 16)->nullable();
            $table->timestamp('expires_at')->index();
            $table->timestamp('consumed_at')->nullable();
            $table->timestamp('created_at');
            $table->index(['user_id', 'purpose', 'expires_at']);
        });
        Schema::create('otp_challenges', function (Blueprint $table): void {
            $table->id();
            $table->uuid('public_id')->default(DB::raw(PublicId::databaseDefault()))->unique();
            $table->foreignId('account_invitation_id')->unique()->constrained()->restrictOnDelete();
            $table->string('code_hash')->nullable();
            $table->unsignedTinyInteger('attempts')->default(0);
            $table->unsignedTinyInteger('sends')->default(1);
            $table->timestamp('expires_at')->index();
            $table->timestamp('last_sent_at');
            $table->timestamp('consumed_at')->nullable();
        });
        Schema::create('outbound_messages', function (Blueprint $table): void {
            $table->id();
            $table->uuid('public_id')->default(DB::raw(PublicId::databaseDefault()))->unique();
            $table->foreignId('user_id')->constrained()->restrictOnDelete();
            $table->string('channel', 16);
            $table->string('event_type', 32);
            $table->string('event_key', 191)->unique();
            $table->text('encrypted_payload')->nullable();
            $table->string('status', 32)->default('pending');
            $table->unsignedTinyInteger('attempts')->default(0);
            $table->timestamp('scheduled_at');
            $table->timestamp('expires_at')->index();
            $table->timestamp('sent_at')->nullable();
            $table->index(['status', 'scheduled_at']);
        });
        Schema::create('privacy_requests', function (Blueprint $table): void {
            $table->id();
            $table->uuid('public_id')->default(DB::raw(PublicId::databaseDefault()))->unique();
            $table->foreignId('program_member_id')->constrained()->restrictOnDelete();
            $table->string('type', 32);
            $table->string('status', 32);
            $table->string('idempotency_key', 128);
            $table->timestamp('created_at');
            $table->timestamp('completed_at')->nullable();
            $table->unique(['program_member_id', 'idempotency_key']);
            $table->index(['status', 'type']);
        });
        Schema::create('private_file_deletions', function (Blueprint $table): void {
            $table->id();
            $table->string('file_key')->unique();
            $table->timestamp('created_at');
        });
        Schema::table('agreements', function (Blueprint $table): void {
            $table->timestamp('accepted_at')->nullable();
            $table->string('sha256', 64)->nullable();
        });
        Schema::table('reward_claims', function (Blueprint $table): void {
            $table->string('fulfillment_reference', 255)->nullable();
            $table->timestamp('fulfilled_at')->nullable();
        });
        Schema::table('referral_invites', function (Blueprint $table): void {
            $table->unsignedTinyInteger('resubmissions')->default(0);
            $table->timestamp('contact_erased_at')->nullable();
        });
        Schema::table('notification_preferences', function (Blueprint $table): void {
            $table->string('channel', 16)->default('in_app');
            $table->unsignedTinyInteger('reminder_hour')->default(18);
            $table->timestamp('channel_consented_at')->nullable();
        });
    }

    public function down(): void
    {
        throw new RuntimeException('Retain account, consent and financial history; roll back application code without dropping audit data.');
    }
};
