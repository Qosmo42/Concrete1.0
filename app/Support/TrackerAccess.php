<?php

namespace App\Support;

use App\Models\ProgramMember;
use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

final class TrackerAccess
{
    public static function write(ProgramMember $member, User $actor, \Closure $write, array $entry = []): void
    {
        DB::transaction(function () use ($member, $actor, $write, $entry): void {
            $member = ProgramMember::query()->where('user_id', $actor->id)->whereKey($member->id)->lockForUpdate()->firstOrFail();
            $user = User::query()->whereKey($actor->id)->lockForUpdate()->firstOrFail();
            abort_unless($user->role === User::MEMBER && $user->status === 'active', 403);
            foreach (['program_terms', 'progress_data'] as $type) {
                abort_unless(MemberConsent::accepted($user, $type, MemberConsent::policy($type)['version']), 403);
            }
            $date = CarbonImmutable::today($entry === [] ? $member->program->timezone : 'Asia/Jakarta')->toDateString();
            abort_unless($member->status === 'active' && $date >= $member->start_date && $date <= $member->end_date, 409);
            foreach ($entry as $field => $entryDate) {
                self::validateDate($member, $field, $entryDate);
            }
            $write();
        }, 3);
    }

    public static function validateDate(ProgramMember $member, string $field, string $date): void
    {
        $today = CarbonImmutable::today('Asia/Jakarta')->toDateString();
        $end = min($member->end_date, CarbonImmutable::parse($member->start_date, 'Asia/Jakarta')->addDays(89)->toDateString());
        abort_unless($member->status === 'active' && $today >= $member->start_date && $today <= $end,
            409, 'Tracker input is only available on program days 1-90.');
        if ($date < $member->start_date || $date > $end || ($field === 'measured_on' && $date !== $today)) {
            throw ValidationException::withMessages([$field => $field === 'measured_on'
                ? 'Weight can only be recorded for today in Asia/Jakarta.'
                : 'The photo date must be within program days 1-90.']);
        }
    }
}
