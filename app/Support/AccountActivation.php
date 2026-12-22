<?php

namespace App\Support;

use App\Models\ProgramMember;
use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;

final class AccountActivation
{
    public static function invite(ProgramMember $member, int $actor, string $reason): array
    {
        return DB::transaction(function () use ($member, $actor, $reason): array {
            $member = ProgramMember::query()->forKol()->whereKey($member->id)->lockForUpdate()->firstOrFail();
            $user = User::query()->whereKey($member->user_id)->lockForUpdate()->firstOrFail();
            abort_unless($member->status === 'approved' && $member->joined_at === null
                && $user->role === User::MEMBER && $user->status === 'inactive'
                && $user->onboarded_at === null && $user->deactivated_at === null && $user->phone_e164 !== null, 409);
            self::revoke($user->id);
            $token = bin2hex(random_bytes(32));
            $id = DB::table('account_invitations')->insertGetId([
                'user_id' => $user->id, 'program_member_id' => $member->id,
                'token_hash' => hash('sha256', $token), 'purpose' => 'activation',
                'phone_e164' => $user->phone_e164, 'auth_version' => $user->auth_version,
                'expires_at' => now()->addHours(24), 'created_at' => now(),
            ]);
            $invitation = DB::table('account_invitations')->find($id);
            AuditLog::record($actor, 'account.invitation_created', 'account_invitation', $id, $reason, [], []);

            return ['id' => $invitation->public_id, 'status' => 'pending_manual_delivery',
                'expires_at' => $invitation->expires_at,
                'invitation_url' => rtrim(config('app.url'), '/').'/activation#invitation_token='.$token];
        }, 3);
    }

    public static function revoke(int $user): void
    {
        DB::table('account_invitations')->where('user_id', $user)->whereNull('consumed_at')->whereNull('revoked_at')
            ->update(['revoked_at' => now()]);
    }

    public static function valid(?object $invitation): bool
    {
        return $invitation && $invitation->purpose === 'activation' && $invitation->revoked_at === null
            && $invitation->consumed_at === null && now()->lt($invitation->expires_at);
    }

    public static function eligible(object $invitation, User $user, ProgramMember $member): bool
    {
        return self::valid($invitation) && $user->role === User::MEMBER && $user->status === 'inactive'
            && $user->onboarded_at === null && $user->deactivated_at === null && $user->phone_e164 !== null
            && $user->phone_e164 === $invitation->phone_e164
            && (int) $user->auth_version === (int) $invitation->auth_version
            && (int) $invitation->user_id === $user->id && (int) $invitation->program_member_id === $member->id
            && $member->user_id === $user->id && $member->status === 'approved' && $member->joined_at === null;
    }

    public static function grant(string $token): ?array
    {
        $invitation = DB::table('account_invitations')->where('token_hash', hash('sha256', $token))->first();
        if (! self::valid($invitation)) {
            return null;
        }
        $user = User::query()->find($invitation->user_id);
        $member = ProgramMember::query()->find($invitation->program_member_id);
        if (! $user || ! $member || ! self::eligible($invitation, $user, $member)) {
            return null;
        }

        return ['invitation_id' => $invitation->id, 'user_id' => $user->id, 'membership_id' => $member->id,
            'auth_version' => $user->auth_version,
            'expires' => min(now()->addMinutes(15)->timestamp, CarbonImmutable::parse($invitation->expires_at, 'UTC')->timestamp)];
    }
}
