<?php

namespace App\Support;

use App\Models\Program;
use App\Models\ProgramMember;
use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;

class ReferralWorkflow
{
    public static function contactHash(string $email): string
    {
        $key = config('hai_phase2.referral_hash_key');
        abort_unless(is_string($key) && strlen($key) >= 32, 503);

        return hash_hmac('sha256', User::normalizeEmail($email), $key);
    }

    public static function code(int $actorId, string $membership): string
    {
        self::enabled();

        return DB::transaction(function () use ($actorId, $membership): string {
            $member = self::member($actorId, $membership);
            if ($member->referral_code === null) {
                $code = strtoupper(bin2hex(random_bytes(12)));
                DB::table('program_members')->where('id', $member->id)->update(['referral_code' => $code]);
                AuditLog::record($actorId, 'referral_code.created', 'program_member', $member->id, 'Member referral code.', [], []);

                return $code;
            }

            return $member->referral_code;
        }, 3);
    }

    public static function submit(int $actorId, string $membership, string $email, string $code, string $key): array
    {
        self::enabled();
        abort_unless(preg_match('/\A[a-z0-9_-]{1,128}\z/', $key), 422);
        $lookup = ProgramMember::query()->where('user_id', $actorId)->where('public_id', $membership)->firstOrFail();

        return DB::transaction(function () use ($actorId, $membership, $email, $code, $key, $lookup): array {
            Program::query()->whereKey($lookup->program_id)->lockForUpdate()->firstOrFail();
            $member = self::member($actorId, $membership);
            abort_unless(is_string($member->referral_code) && hash_equals($member->referral_code, $code), 422);
            $hash = self::contactHash($email);
            abort_if(hash_equals(self::contactHash($member->user->email), $hash), 409, 'Candidate is not eligible.');
            $previous = DB::table('referral_invites')->where('referrer_program_member_id', $member->id)->where('idempotency_key', $key)->first();
            if ($previous) {
                abort_unless(hash_equals($previous->candidate_contact_hash, $hash), 409, 'The idempotency key belongs to another candidate.');

                return ['record' => $previous, 'created' => false];
            }
            abort_if(DB::table('referral_candidates')->where('program_id', $member->program_id)->where('candidate_contact_hash', $hash)->exists(),
                409, 'Candidate is not eligible.');
            abort_if(User::query()->whereEmailIgnoringCase($email)->whereHas('programMemberships',
                fn ($query) => $query->where('program_id', $member->program_id))->exists(), 409, 'Candidate is not eligible.');
            $cap = self::integerPolicy('referral_invite_cap', 1, 10000);
            abort_if(DB::table('referral_invites')->where('referrer_program_member_id', $member->id)->count() >= $cap,
                409, 'Referral invitation quota is reached.');
            $snapshot = PointRules::snapshot('referral_bonus');
            $policy = ['bonus' => $snapshot['points'], 'point_snapshot' => $snapshot,
                'data_notice_acknowledged' => true, 'hash_version' => 'hmac-sha256-referral-key-v1'];
            $id = DB::table('referral_invites')->insertGetId([
                'referrer_program_member_id' => $member->id, 'candidate_contact_hash' => $hash,
                'status' => 'submitted', 'idempotency_key' => $key,
                'policy_json' => json_encode($policy, JSON_THROW_ON_ERROR), 'created_at' => now(), 'updated_at' => now(),
            ]);
            DB::table('referral_candidates')->insert([
                'program_id' => $member->program_id, 'referral_invite_id' => $id, 'candidate_contact_hash' => $hash,
            ]);
            self::event($id, $actorId, 'submitted', 'Member candidate submission.', []);

            return ['record' => DB::table('referral_invites')->find($id), 'created' => true];
        }, 3);
    }

    public static function review(int $actorId, string $referral, string $decision, string $reason, ?string $candidate = null): object
    {
        self::enabled();
        $actor = User::query()->findOrFail($actorId);
        abort_unless($actor->role === User::OPERATIONAL_ADMIN && $actor->status === 'active', 403);
        $lookup = DB::table('referral_invites as r')->join('program_members as pm', 'pm.id', '=', 'r.referrer_program_member_id')
            ->where('r.public_id', $referral)->first(['r.id', 'pm.program_id', 'pm.id as referrer_id']);
        abort_if($lookup === null, 404);
        abort_unless(in_array($decision, ['under_review', 'approved', 'rejected', 'joined'], true), 422);

        return DB::transaction(function () use ($actorId, $lookup, $decision, $reason, $candidate): object {
            Program::query()->whereKey($lookup->program_id)->lockForUpdate()->firstOrFail();
            $candidateLookup = $candidate === null ? null : ProgramMember::query()->forKol()->where('public_id', $candidate)
                ->where('program_id', $lookup->program_id)->firstOrFail();
            $members = ProgramMember::query()->forKol()->whereIn('id', array_filter([$lookup->referrer_id, $candidateLookup?->id]))
                ->orderBy('id')->lockForUpdate()->get()->keyBy('id');
            $users = User::query()->whereIn('id', [$actorId, ...$members->pluck('user_id')->all()])->orderBy('id')->lockForUpdate()->get()->keyBy('id');
            abort_unless($users->get($actorId)?->role === User::OPERATIONAL_ADMIN && $users->get($actorId)?->status === 'active', 403);
            foreach ($members as $member) {
                $member->setRelation('user', $users->get($member->user_id));
            }
            $referrer = $members->get($lookup->referrer_id);
            abort_if($referrer === null, 404);
            $record = DB::table('referral_invites')->where('id', $lookup->id)->lockForUpdate()->first();
            abort_if($record->contact_erased_at !== null, 409, 'Referral contact retention has elapsed.');
            if ($record->status === $decision) {
                abort_if($decision === 'joined' && (int) $record->candidate_program_member_id !== $candidateLookup?->id,
                    409, 'Referral already belongs to another candidate.');

                return $record;
            }
            $allowed = ['submitted' => ['under_review', 'approved', 'rejected'],
                'under_review' => ['approved', 'rejected'], 'approved' => ['joined', 'rejected']];
            abort_unless(in_array($decision, $allowed[$record->status] ?? [], true), 409, 'Invalid referral transition.');
            $update = ['status' => $decision, 'updated_at' => now()];
            if ($decision === 'joined') {
                abort_if($candidateLookup === null, 422);
                $joined = $members->get($candidateLookup->id);
                self::eligible($referrer);
                self::eligible($joined);
                abort_unless($joined->user_id !== $referrer->user_id && $joined->joined_at !== null
                    && CarbonImmutable::parse($joined->joined_at)->lte(now())
                    && CarbonImmutable::parse($joined->joined_at)->gte(CarbonImmutable::parse($record->created_at))
                    && hash_equals($record->candidate_contact_hash, self::contactHash($joined->user->email)),
                    409, 'Candidate is not eligible.');
                abort_unless((int) DB::table('referral_candidates')->where('program_id', $lookup->program_id)
                    ->where('candidate_contact_hash', $record->candidate_contact_hash)->value('referral_invite_id') === (int) $record->id,
                    409, 'Candidate attribution requires reconciliation.');
                abort_if(DB::table('referral_invites')->where('candidate_program_member_id', $joined->id)->where('id', '<>', $record->id)->exists(),
                    409, 'Candidate is not eligible.');
                $policy = json_decode($record->policy_json ?? '{}', true, flags: JSON_THROW_ON_ERROR);
                abort_unless(isset($policy['bonus'], $policy['hash_version']), 409, 'Legacy referral requires reconciliation.');
                $bonus = (int) $policy['bonus'];
                $cap = self::integerPolicy('referral_bonus_cap', 0, 2147483647);
                $credited = (int) DB::table('point_transactions')->where('program_member_id', $referrer->id)
                    ->where('event_type', 'referral_bonus')->lockForUpdate()->get(['points_delta'])->sum('points_delta');
                $award = $credited + $bonus <= $cap ? $bonus : 0;
                if ($award > 0) {
                    PointRules::credit($referrer->id, $policy['point_snapshot'] ?? ['event' => 'referral_bonus',
                        'points' => $award, 'ranking_eligible' => false], 'referral-bonus:'.$record->id, null, $actorId);
                }
                $update += ['candidate_program_member_id' => $joined->id, 'candidate_joined_at' => $joined->joined_at, 'bonus_points' => $award];
            }
            DB::table('referral_invites')->where('id', $record->id)->update($update);
            self::event($record->id, $actorId, $decision, $reason,
                ['previous_status' => $record->status, 'bonus_points' => $update['bonus_points'] ?? 0]);

            return DB::table('referral_invites')->find($record->id);
        }, 3);
    }

    private static function member(int $actorId, string $membership): ProgramMember
    {
        $member = ProgramMember::query()->forKol()->where('user_id', $actorId)->where('public_id', $membership)
            ->lockForUpdate()->firstOrFail();
        $member->setRelation('user', User::query()->whereKey($actorId)->lockForUpdate()->firstOrFail());
        self::eligible($member);

        return $member;
    }

    private static function eligible(ProgramMember $member): void
    {
        $today = CarbonImmutable::today($member->program->timezone)->toDateString();
        abort_unless($member->status === 'active' && $member->user->status === 'active'
            && $member->user->role === User::MEMBER
            && $today >= $member->start_date && $today <= $member->end_date, 409, 'Referral eligibility is not met.');
    }

    private static function event(int $id, int $actorId, string $event, string $reason, array $details): void
    {
        DB::table('referral_events')->insert(['referral_invite_id' => $id, 'actor_id' => $actorId,
            'event_type' => $event, 'occurred_at' => now(), 'reason' => $reason]);
        AuditLog::record($actorId, 'referral.'.$event, 'referral_invite', $id, $reason, [], ['status' => $event] + $details);
        if (in_array($event, ['approved', 'rejected', 'joined'], true)) {
            $invite = DB::table('referral_invites')->find($id);
            InAppNotification::send($invite->referrer_program_member_id, 'referral_status', 'referral:'.$invite->public_id.':'.$event,
                ['resource_id' => $invite->public_id, 'status' => $event]);
        }
    }

    private static function integerPolicy(string $name, int $minimum, int $maximum): int
    {
        $value = filter_var(config('hai_phase2.'.$name), FILTER_VALIDATE_INT,
            ['options' => ['min_range' => $minimum, 'max_range' => $maximum]]);
        abort_if($value === false, 503);

        return $value;
    }

    private static function enabled(): void
    {
        abort_unless(config('hai_phase2.pic_approved') === true && config('hai_phase2.referrals_enabled') === true, 503);
    }
}
