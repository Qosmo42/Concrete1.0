<?php

namespace App\Support;

use App\Models\Program;
use App\Models\ProgramMember;
use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;

final class SelfRegistration
{
    public static function approve(ProgramMember $member, int $actor, string $reason): void
    {
        DB::transaction(function () use ($member, $actor, $reason): void {
            $member = ProgramMember::query()->forKol()->whereKey($member->id)->lockForUpdate()->firstOrFail();
            if ($member->self_registered_at !== null && in_array($member->status, ['approved', 'active'], true)) {
                return;
            }
            abort_unless($member->status === 'invited', 409);
            if ($member->self_registered_at !== null) {
                abort_unless($member->program->status === 'active'
                    && CarbonImmutable::today($member->program->timezone)->toDateString() <= $member->end_date, 409);
                $user = User::query()->whereKey($member->user_id)->lockForUpdate()->firstOrFail();
                $user->forceFill(['status' => 'active'])->save();
            }
            $member->forceFill(['status' => 'approved'])->save();
            AuditLog::record($actor, 'program_member.approved', 'program_member', $member->id,
                $reason, ['status' => 'invited'], ['status' => 'approved']);
            self::complete($member);
        }, 3);
    }

    public static function cohort(bool $lock = false): ?object
    {
        $settings = config('hai.registration');
        if (! is_array($settings) || ! preg_match('/\A'.PublicId::PATTERN.'\z/', (string) ($settings['program_id'] ?? ''))) {
            return null;
        }
        $query = Program::query()->where('public_id', $settings['program_id'])->where('status', 'active');
        $program = ($lock ? $query->lockForUpdate() : $query)->first();
        if (! $program) {
            return null;
        }
        foreach (['start_date', 'end_date'] as $field) {
            $value = $settings[$field] ?? '';
            if (! is_string($value) || ! preg_match('/\A(\d{4})-(\d{2})-(\d{2})\z/', $value, $parts)
                || ! checkdate((int) $parts[2], (int) $parts[3], (int) $parts[1])) {
                return null;
            }
        }
        $today = CarbonImmutable::today($program->timezone)->toDateString();
        $days = CarbonImmutable::parse($settings['start_date'], 'UTC')->diffInDays(CarbonImmutable::parse($settings['end_date'], 'UTC'), false) + 1;
        if ($today < $settings['start_date'] || $today > $settings['end_date'] || (int) $days !== (int) $program->duration_days) {
            return null;
        }

        return (object) ['program' => $program, 'start_date' => $today,
            'end_date' => CarbonImmutable::parse($today, $program->timezone)->addDays($program->duration_days - 1)->toDateString()];
    }

    public static function enroll(User $user): void
    {
        DB::transaction(function () use ($user): void {
            $user = User::query()->whereKey($user->id)->lockForUpdate()->firstOrFail();
            $registration = DB::table('kol_registrations')->where('user_id', $user->id)->lockForUpdate()->first();
            if (! $registration || $user->role !== User::MEMBER || $user->status !== 'active'
                || $registration->program_member_id !== null || $user->programMemberships()->exists()) {
                return;
            }
            $cohort = self::cohort(true);
            if (! $cohort) {
                return;
            }
            $member = $user->programMemberships()->create(['program_id' => $cohort->program->id, 'start_date' => $cohort->start_date,
                'end_date' => $cohort->end_date, 'status' => 'approved']);
            self::attach($user, $member);
        }, 3);
    }

    public static function attach(User $user, ProgramMember $member): void
    {
        $registration = DB::table('kol_registrations')->where('user_id', $user->id)->lockForUpdate()->first();
        if (! $registration || $registration->program_member_id !== null) {
            return;
        }
        $member->forceFill(['status' => 'approved', 'self_registered_at' => $registration->created_at,
            'initial_weight_kg' => $registration->initial_weight_kg, 'initial_height_cm' => $registration->initial_height_cm])->save();
        DB::table('kol_registrations')->where('id', $registration->id)->update(['program_member_id' => $member->id,
            'initial_weight_kg' => null, 'initial_height_cm' => null]);
        self::complete($member);
    }

    public static function complete(ProgramMember $member): void
    {
        DB::transaction(function () use ($member): void {
            $member = ProgramMember::query()->whereKey($member->id)->lockForUpdate()->firstOrFail();
            if ($member->self_registered_at === null || $member->status !== 'approved' || $member->joined_at !== null) {
                return;
            }
            $user = User::query()->whereKey($member->user_id)->lockForUpdate()->firstOrFail();
            abort_unless($user->role === User::MEMBER && $user->status === 'active', 409);
            foreach (['program_terms', 'progress_data'] as $type) {
                if (! MemberConsent::accepted($user, $type, MemberConsent::policy($type)['version'])) {
                    return;
                }
            }
            if (DB::table('agreements')->where('program_member_id', $member->id)->where('status', 'pending')->exists()) {
                return;
            }
            abort_unless($member->program->status === 'active', 409);
            $start = CarbonImmutable::today($member->program->timezone);
            $member->forceFill(['status' => 'active', 'joined_at' => now(), 'start_date' => $start->toDateString(),
                'end_date' => $start->addDays($member->program->duration_days - 1)->toDateString()])->save();
            AutomaticMissionAssignment::forMember($member, $user->id);
            if ($user->onboarded_at === null) {
                PointRules::credit($member->id, PointRules::snapshot('onboarding'), 'onboarding:user:'.$user->id,
                    CarbonImmutable::today($member->program->timezone)->toDateString(), $user->id);
                $user->forceFill(['onboarded_at' => now()])->save();
            }
            AuditLog::record($user->id, 'account.self_registration_completed', 'program_member', $member->id,
                'Registration requirements completed.', [], []);
        }, 3);
    }
}
