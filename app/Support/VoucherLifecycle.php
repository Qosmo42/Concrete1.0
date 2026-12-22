<?php

namespace App\Support;

use App\Models\ProgramMember;
use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;

class VoucherLifecycle
{
    public static function useVoucher(int $actorId, string $voucherPublicId, string $key, string $reason): object
    {
        abort_unless(config('hai_phase2.pic_approved') === true && config('hai_phase2.vouchers_enabled') === true, 503);
        abort_unless(preg_match('/\A[a-z0-9_-]{1,128}\z/', $key), 422);
        $actor = User::query()->findOrFail($actorId);
        abort_unless($actor->role === User::OPERATIONAL_ADMIN && $actor->status === 'active', 403);
        $lookup = DB::table('issued_vouchers as v')->join('reward_claims as c', 'c.id', '=', 'v.reward_claim_id')
            ->where('v.public_id', $voucherPublicId)->first(['v.id', 'c.id as claim_id', 'c.program_member_id', 'c.reward_id']);
        abort_if($lookup === null, 404);

        return DB::transaction(function () use ($actorId, $lookup, $key, $reason): object {
            $member = ProgramMember::query()->forKol()->whereKey($lookup->program_member_id)->lockForUpdate()->firstOrFail();
            $users = User::query()->whereIn('id', [$actorId, $member->user_id])->orderBy('id')->lockForUpdate()->get()->keyBy('id');
            $currentActor = $users->get($actorId);
            abort_if($currentActor === null, 403);
            $member->setRelation('user', $users->get($member->user_id));
            abort_unless($member->user?->role === User::MEMBER, 404);
            abort_unless($currentActor->role === User::OPERATIONAL_ADMIN && $currentActor->status === 'active', 403);
            DB::table('rewards')->where('id', $lookup->reward_id)->lockForUpdate()->first();
            $claim = DB::table('reward_claims')->where('id', $lookup->claim_id)->lockForUpdate()->first();
            $voucher = DB::table('issued_vouchers')->where('id', $lookup->id)->lockForUpdate()->first();
            if ($voucher->status === 'used') {
                $previousReason = DB::table('audit_logs')->where('entity_type', 'issued_voucher')
                    ->where('entity_id', $voucher->id)->where('action', 'voucher.used')->value('reason');
                abort_unless($voucher->use_key === $key && $previousReason === $reason, 409, 'Voucher was already used.');

                return $voucher;
            }
            abort_unless($voucher->status === 'available' && CarbonImmutable::parse($voucher->expires_at)->gt(now())
                && $claim->status === 'issued' && $member->user->status === 'active'
                && in_array($member->status, ['active', 'completed'], true), 409, 'Voucher is unavailable.');
            DB::table('issued_vouchers')->where('id', $voucher->id)->update([
                'status' => 'used', 'used_at' => now(), 'used_by' => $actorId, 'use_key' => $key,
            ]);
            AuditLog::record($actorId, 'voucher.used', 'issued_voucher', $voucher->id, $reason,
                ['status' => 'available'], ['status' => 'used']);
            if (! DB::table('issued_vouchers')->where('reward_claim_id', $claim->id)
                ->where('status', 'available')->where('expires_at', '>', now())->exists()) {
                DB::table('reward_claims')->where('id', $claim->id)->update(['status' => 'fulfilled']);
                AuditLog::record($actorId, 'reward_claim.fulfilled', 'reward_claim', $claim->id, $reason,
                    ['status' => 'issued'], ['status' => 'fulfilled']);
                InAppNotification::send($member->id, 'reward_claim_status', 'claim:'.$claim->public_id.':fulfilled',
                    ['resource_id' => $claim->public_id, 'status' => 'fulfilled']);
            }

            return DB::table('issued_vouchers')->find($voucher->id);
        }, 3);
    }

    public static function effectiveStatus(object $voucher): string
    {
        return $voucher->status === 'available' && CarbonImmutable::parse($voucher->expires_at)->lte(now())
            ? 'expired' : $voucher->status;
    }
}
