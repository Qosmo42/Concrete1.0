<?php

namespace App\Support;

use App\Models\ProgramMember;
use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;

class RewardRedemption
{
    public static function claim(int $actorId, string $membershipPublicId, string $rewardPublicId, string $key): array
    {
        self::enabled();
        abort_unless(preg_match('/\A[a-z0-9_-]{1,128}\z/', $key), 422);
        $actor = User::query()->findOrFail($actorId);
        abort_unless($actor->role === User::MEMBER && $actor->status === 'active', 403);

        return DB::transaction(function () use ($actorId, $membershipPublicId, $rewardPublicId, $key): array {
            $member = ProgramMember::query()->where('user_id', $actorId)->accessible()
                ->where('public_id', $membershipPublicId)->lockForUpdate()->firstOrFail();
            $currentActor = User::query()->whereKey($actorId)->lockForUpdate()->firstOrFail();
            abort_unless($currentActor->role === User::MEMBER && $currentActor->status === 'active', 403);
            $reward = DB::table('rewards')->where('public_id', $rewardPublicId)
                ->where('program_id', $member->program_id)->lockForUpdate()->first();
            abort_if($reward === null, 404);
            $previous = DB::table('reward_claims')->where('program_member_id', $member->id)->where('idempotency_key', $key)->first();
            if ($previous) {
                abort_unless((int) $previous->reward_id === (int) $reward->id, 409, 'The idempotency key belongs to another claim.');

                return ['record' => $previous, 'created' => false];
            }
            $today = CarbonImmutable::today($member->program->timezone);
            $day = (int) CarbonImmutable::parse($member->start_date, $member->program->timezone)->diffInDays($today) + 1;
            abort_unless($member->status === 'active' && $today->toDateString() >= $member->start_date
                && $today->toDateString() <= $member->end_date && $day >= $reward->minimum_program_day, 409, 'Reward eligibility is not met.');
            abort_unless($reward->is_active && $reward->archived_at === null
                && ($reward->starts_at === null || CarbonImmutable::parse($reward->starts_at)->lte(now()))
                && ($reward->expires_at === null || CarbonImmutable::parse($reward->expires_at)->gt(now())), 409, 'Reward is unavailable.');
            if ($reward->reward_type === 'platform_voucher') {
                return ['record' => self::claimPlatformVoucher($actorId, $member, $reward, $key), 'created' => true];
            }
            abort_unless((int) $reward->point_cost > 0 && $reward->stock > $reward->stock_reserved, 409, 'Reward is unavailable.');
            $count = DB::table('reward_claims')->where('program_member_id', $member->id)->where('reward_id', $reward->id)
                ->whereNotIn('status', ['cancelled', 'rejected', 'reversed'])
                ->where(fn ($q) => $q->where('status', '<>', 'expired')->orWhereNotExists(fn ($refund) => $refund->selectRaw('1')
                    ->from('point_transactions')->whereColumn('reward_claim_id', 'reward_claims.id')->where('event_type', 'reward_refund')))->count();
            abort_if($count >= $reward->per_member_quota, 409, 'The reward quota is reached.');
            $balance = (int) DB::table('point_transactions')->where('program_member_id', $member->id)
                ->lockForUpdate()->get(['points_delta'])->sum('points_delta');
            abort_if($balance < $reward->point_cost, 409, 'Insufficient points.');
            $ttl = filter_var(config('hai_phase2.claim_ttl_hours'), FILTER_VALIDATE_INT, ['options' => ['min_range' => 1, 'max_range' => 8760]]);
            abort_unless($ttl !== false && is_bool(config('hai_phase2.approval_required'))
                && is_bool(config('hai_phase2.refund_expired')) && is_bool(config('hai_phase2.refund_pending_expired')), 503);
            $expires = CarbonImmutable::now()->addHours($ttl);
            if ($reward->expires_at !== null) {
                $expires = $expires->min(CarbonImmutable::parse($reward->expires_at));
            }
            $policy = ['reward_type' => $reward->reward_type, 'voucher_valid_days' => (int) $reward->voucher_valid_days,
                'fulfillment' => $reward->fulfillment, 'refund_expired' => config('hai_phase2.refund_expired'),
                'refund_pending_expired' => config('hai_phase2.refund_pending_expired'),
                'approval_required' => config('hai_phase2.approval_required'), 'name' => $reward->name, 'terms' => $reward->terms];
            $id = DB::table('reward_claims')->insertGetId([
                'program_member_id' => $member->id, 'reward_id' => $reward->id,
                'points_spent' => $reward->point_cost, 'status' => 'pending_verification',
                'idempotency_key' => $key, 'claimed_at' => now(), 'expires_at' => $expires,
                'policy_json' => json_encode($policy, JSON_THROW_ON_ERROR),
            ]);
            DB::table('point_transactions')->insert([
                'program_member_id' => $member->id, 'reward_claim_id' => $id, 'event_type' => 'reward_debit',
                'points_delta' => -$reward->point_cost, 'ranking_eligible' => false,
                'idempotency_key' => "reward-debit:{$id}", 'created_at' => now(),
                'snapshot_json' => json_encode(['event' => 'reward_debit', 'points' => -(int) $reward->point_cost,
                    'ranking_eligible' => false, 'policy' => $policy], JSON_THROW_ON_ERROR),
            ]);
            DB::table('rewards')->where('id', $reward->id)->increment('stock_reserved');
            AuditLog::record($actorId, 'reward_claim.created', 'reward_claim', $id, 'Member redemption.', [],
                ['status' => 'pending_verification', 'points_spent' => $reward->point_cost, 'policy' => $policy]);
            if (! $policy['approval_required']) {
                self::approve($id, $reward, $policy, $actorId, 'Automatic approval under configured policy.');
            }

            return ['record' => DB::table('reward_claims')->find($id), 'created' => true];
        }, 3);
    }

    public static function transition(?int $actorId, string $claimPublicId, string $action, string $reason, bool $memberAction = false, ?string $fulfillmentReference = null): object
    {
        self::enabled();
        if ($actorId === null) {
            abort_unless($action === 'expire' && ! $memberAction, 403);
        } else {
            $actor = User::query()->findOrFail($actorId);
            abort_unless($actor->status === 'active' && $actor->role === ($memberAction ? User::MEMBER : User::OPERATIONAL_ADMIN), 403);
        }
        $lookup = DB::table('reward_claims as c')->join('program_members as pm', 'pm.id', '=', 'c.program_member_id')
            ->join('users as u', 'u.id', '=', 'pm.user_id')->where('u.role', User::MEMBER)->where('c.public_id', $claimPublicId)
            ->when($memberAction, fn ($query) => $query->where('pm.user_id', $actorId)->whereIn('pm.status', ['approved', 'active', 'completed']))
            ->first(['c.id', 'c.program_member_id', 'c.reward_id']);
        abort_if($lookup === null, 404);
        abort_unless(in_array($action, $memberAction ? ['cancel'] : ['approve', 'reject', 'cancel', 'reverse', 'fulfill', 'expire'], true), 422);

        return DB::transaction(function () use ($actorId, $lookup, $action, $reason, $memberAction, $fulfillmentReference): object {
            $member = ProgramMember::query()->forKol()->whereKey($lookup->program_member_id)
                ->when($memberAction, fn ($query) => $query->where('user_id', $actorId)->accessible())
                ->lockForUpdate()->firstOrFail();
            $users = User::query()->whereIn('id', array_filter([$actorId, $member->user_id]))->orderBy('id')->lockForUpdate()->get()->keyBy('id');
            $member->setRelation('user', $users->get($member->user_id));
            abort_if($member->status === 'deleted' && in_array($action, ['approve', 'fulfill'], true), 409);
            abort_unless($member->user?->role === User::MEMBER, 404);
            if ($actorId !== null) {
                $currentActor = $users->get($actorId);
                abort_if($currentActor === null, 403);
                abort_unless($currentActor->status === 'active' && $currentActor->role === ($memberAction ? User::MEMBER : User::OPERATIONAL_ADMIN), 403);
            }
            $reward = DB::table('rewards')->where('id', $lookup->reward_id)->lockForUpdate()->first();
            $claim = DB::table('reward_claims')->where('id', $lookup->id)->lockForUpdate()->first();
            if ($actorId === null && ! in_array($claim->status, ['pending_verification', 'issued'], true)) {
                return $claim;
            }
            $policy = json_decode($claim->policy_json ?? '{}', true, flags: JSON_THROW_ON_ERROR);
            // A platform voucher is issued the instant it's claimed and never enters review, so none
            // of these actions apply to it. The UI never offers them, but nothing below blocks a direct
            // API call, and without this check it would fall through to the legacy-shape guard, which is
            // meant for pre-policy_json migrated data and would report "Legacy claim requires reconciliation."
            abort_if(($policy['reward_type'] ?? null) === 'platform_voucher', 409,
                'A platform voucher claim is issued automatically and cannot be reviewed or reversed manually.');
            abort_unless(isset($policy['reward_type'], $policy['voucher_valid_days'], $policy['refund_expired']), 409, 'Legacy claim requires reconciliation.');
            $target = ['approve' => 'issued', 'reject' => 'rejected', 'cancel' => 'cancelled', 'reverse' => 'reversed', 'fulfill' => 'fulfilled', 'expire' => 'expired'][$action];
            if ($claim->status === $target) {
                abort_if($action === 'fulfill' && $claim->fulfillment_reference !== $fulfillmentReference, 409);

                return $claim;
            }
            $pending = $claim->status === 'pending_verification';
            $expired = $claim->expires_at !== null && CarbonImmutable::parse($claim->expires_at)->lte(now());
            abort_if($pending && $expired && $action !== 'expire', 409, 'Claim has expired.');
            if ($action === 'approve') {
                $today = CarbonImmutable::today($member->program->timezone)->toDateString();
                abort_unless($pending && ! $expired && $member->user->status === 'active'
                    && $member->status === 'active' && $today >= $member->start_date && $today <= $member->end_date,
                    409, 'Claim cannot be approved.');
                self::approve($claim->id, $reward, $policy, $actorId, $reason);
            } elseif ($action === 'fulfill') {
                abort_unless($claim->status === 'issued' && $policy['reward_type'] === 'gift', 409, 'Claim cannot be fulfilled.');
                abort_unless(is_string($fulfillmentReference) && trim($fulfillmentReference) !== '' && strlen($fulfillmentReference) <= 255, 422);
                DB::table('reward_claims')->where('id', $claim->id)->update(['fulfillment_reference' => $fulfillmentReference, 'fulfilled_at' => now()]);
                self::status($claim, 'fulfilled', $actorId, $reason);
            } elseif (in_array($action, ['cancel', 'reject', 'reverse', 'expire'], true)) {
                $vouchers = DB::table('issued_vouchers')->where('reward_claim_id', $claim->id)->lockForUpdate()->get();
                $voucherExpired = $action === 'expire' && $claim->status === 'issued' && $vouchers->isNotEmpty()
                    && $vouchers->every(fn ($voucher) => $voucher->status !== 'used' && CarbonImmutable::parse($voucher->expires_at)->lte(now()));
                $issuedReversal = $action === 'reverse' && $claim->status === 'issued'
                    && config('hai_phase2.allow_issued_reversal') === true;
                abort_unless($pending || $issuedReversal || $voucherExpired, 409, 'Claim cannot be reversed.');
                abort_if($action === 'expire' && ! ($pending && $expired) && ! $voucherExpired, 409, 'Claim is not expired.');
                abort_if($vouchers->contains('status', 'used'), 409, 'A used voucher cannot be reversed.');
                if ($pending) {
                    abort_unless($reward->stock_reserved > 0, 409, 'Reservation requires reconciliation.');
                    DB::table('rewards')->where('id', $reward->id)->decrement('stock_reserved');
                } elseif ($issuedReversal) {
                    DB::table('rewards')->where('id', $reward->id)->increment('stock');
                }
                DB::table('issued_vouchers')->where('reward_claim_id', $claim->id)->update(['status' => 'expired']);
                $refundExpiry = $pending ? ($policy['refund_pending_expired'] ?? $policy['refund_expired']) : $policy['refund_expired'];
                if ($action !== 'expire' || $refundExpiry === true) {
                    self::refund($claim, $actorId, $reason);
                }
                self::status($claim, $target, $actorId, $reason);
            }

            return DB::table('reward_claims')->find($claim->id);
        }, 3);
    }

    public static function enabled(): void
    {
        abort_unless(config('hai_phase2.pic_approved') === true && config('hai_phase2.redemptions_enabled') === true, 503);
    }

    /**
     * A digital voucher claim: point_cost is spent from the wallet (a reward_debit, which the
     * leaderboard never counts), there is no approval step, and the code lives on the reward itself rather than a
     * per-claim issued_vouchers row. The member row is already locked by the caller, so a repeat
     * request from the same member serializes here; claim_fingerprint is the DB-level backstop.
     */
    private static function claimPlatformVoucher(int $actorId, ProgramMember $member, object $reward, string $key): object
    {
        abort_if(DB::table('reward_claims')->where('program_member_id', $member->id)
            ->where('reward_id', $reward->id)->exists(), 409, 'The reward quota is reached.');
        $balance = (int) DB::table('point_transactions')->where('program_member_id', $member->id)->sum('points_delta');
        abort_if($balance < $reward->point_cost, 409, 'Insufficient points.');
        $updated = DB::table('rewards')->where('id', $reward->id)->where('stock', '>', 0)->update(['stock' => DB::raw('stock - 1')]);
        abort_unless($updated === 1, 409, 'Reward is unavailable.');
        // Unique mode: the reward row is already locked, so two members can't pick the same code.
        $code = $reward->voucher_code;
        if ($reward->code_mode === 'unique') {
            $slot = DB::table('reward_voucher_codes')->where('reward_id', $reward->id)->whereNull('reward_claim_id')
                ->orderBy('id')->lockForUpdate()->first();
            abort_if($slot === null, 409, 'Reward is unavailable.');
            $code = $slot->code;
        }
        $policy = ['reward_type' => 'platform_voucher', 'name' => $reward->name, 'brand' => $reward->brand,
            'discount_label' => $reward->discount_label, 'platform' => $reward->platform, 'points_spent' => (int) $reward->point_cost,
            'voucher_code' => $code, 'voucher_url' => $reward->voucher_url,
            'terms' => $reward->terms, 'how_to_use' => $reward->how_to_use];
        $id = DB::table('reward_claims')->insertGetId([
            'program_member_id' => $member->id, 'reward_id' => $reward->id, 'points_spent' => $reward->point_cost,
            'status' => 'issued', 'idempotency_key' => $key, 'claim_fingerprint' => $reward->id.':'.$member->id,
            'claimed_at' => now(), 'verified_at' => now(), 'expires_at' => $reward->expires_at,
            'policy_json' => json_encode($policy, JSON_THROW_ON_ERROR),
        ]);
        if ($reward->point_cost > 0) {
            DB::table('point_transactions')->insert([
                'program_member_id' => $member->id, 'reward_claim_id' => $id, 'event_type' => 'reward_debit',
                'points_delta' => -$reward->point_cost, 'ranking_eligible' => false,
                'idempotency_key' => "reward-debit:{$id}", 'created_at' => now(),
                'snapshot_json' => json_encode(['event' => 'reward_debit', 'points' => -(int) $reward->point_cost,
                    'ranking_eligible' => false, 'policy' => $policy], JSON_THROW_ON_ERROR),
            ]);
        }
        if (isset($slot)) {
            DB::table('reward_voucher_codes')->where('id', $slot->id)->update(['reward_claim_id' => $id, 'assigned_at' => now()]);
        }
        AuditLog::record($actorId, 'reward_claim.created', 'reward_claim', $id, 'Member claimed platform voucher.', [],
            ['status' => 'issued', 'policy' => $policy]);
        $claim = DB::table('reward_claims')->find($id);
        InAppNotification::send($member->id, 'reward_claim_status', 'claim:'.$claim->public_id.':issued',
            ['resource_id' => $claim->public_id, 'status' => 'issued', 'reward_type' => 'platform_voucher']);

        return $claim;
    }

    private static function approve(int $claimId, object $reward, array $policy, int $actorId, string $reason): void
    {
        $claim = DB::table('reward_claims')->find($claimId);
        abort_unless($reward->stock_reserved >= 0 && $reward->stock > 0, 409, 'Stock requires reconciliation.');
        $updated = DB::table('rewards')->where('id', $reward->id)->where('stock_reserved', '>', 0)->where('stock', '>', 0)
            ->update(['stock' => DB::raw('stock - 1'), 'stock_reserved' => DB::raw('stock_reserved - 1')]);
        abort_unless($updated === 1, 409, 'Stock requires reconciliation.');
        if (in_array($policy['reward_type'], ['voucher', 'discount'], true)) {
            abort_unless(config('hai_phase2.vouchers_enabled') === true, 503);
            DB::table('issued_vouchers')->insert([
                'reward_claim_id' => $claimId, 'code' => strtoupper(bin2hex(random_bytes(16))),
                'status' => 'available', 'issued_at' => now(),
                'expires_at' => CarbonImmutable::now()->addDays($policy['voucher_valid_days']),
            ]);
        }
        DB::table('reward_claims')->where('id', $claimId)->update(['verified_at' => now()]);
        self::status($claim, 'issued', $actorId, $reason);
    }

    private static function refund(object $claim, ?int $actorId, string $reason): void
    {
        $debit = DB::table('point_transactions')->where('reward_claim_id', $claim->id)->where('event_type', 'reward_debit')->first();
        abort_unless($debit && (int) $debit->points_delta === -(int) $claim->points_spent, 409, 'Debit requires reconciliation.');
        $id = DB::table('point_transactions')->insertGetId([
            'program_member_id' => $claim->program_member_id, 'reward_claim_id' => $claim->id,
            'reversal_of_id' => $debit->id, 'event_type' => 'reward_refund', 'points_delta' => $claim->points_spent,
            'ranking_eligible' => false, 'idempotency_key' => "reward-refund:{$claim->id}", 'created_at' => now(),
            'snapshot_json' => $debit->snapshot_json,
        ]);
        AuditLog::record($actorId, 'point_transaction.reversed', 'point_transaction', $id, $reason,
            ['debit_id' => $debit->id], ['points_delta' => $claim->points_spent]);
    }

    private static function status(object $claim, string $status, ?int $actorId, string $reason): void
    {
        DB::table('reward_claims')->where('id', $claim->id)->update(['status' => $status]);
        AuditLog::record($actorId, 'reward_claim.'.$status, 'reward_claim', $claim->id, $reason,
            ['status' => $claim->status], ['status' => $status]);
        InAppNotification::send($claim->program_member_id, 'reward_claim_status', 'claim:'.$claim->public_id.':'.$status,
            ['resource_id' => $claim->public_id, 'status' => $status]);
    }
}
