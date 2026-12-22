<?php

namespace App\Console\Commands;

use App\Models\ProgramMember;
use App\Support\InAppNotification;
use App\Support\MemberConsent;
use App\Support\RewardRedemption;
use Carbon\CarbonImmutable;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;

class PhaseTwoTick extends Command
{
    protected $signature = 'hai:phase2-tick';

    protected $description = 'Expire Phase 2 claims and create opted-in in-app reminders.';

    public function handle(): int
    {
        if (config('hai_phase2.pic_approved') !== true) {
            return self::SUCCESS;
        }
        $failures = 0;
        if (config('hai_phase2.redemptions_enabled') === true) {
            $claims = DB::table('reward_claims')->whereNotNull('policy_json')->where(fn ($query) => $query
                ->where(fn ($query) => $query->where('status', 'pending_verification')->where('expires_at', '<=', now()))
                ->orWhere(fn ($query) => $query->where('status', 'issued')->whereIn('id',
                    DB::table('issued_vouchers')->select('reward_claim_id')->where('status', 'available')->where('expires_at', '<=', now()))
                    ->whereNotIn('id', DB::table('issued_vouchers')->select('reward_claim_id')
                        ->where(fn ($query) => $query->where('status', 'used')->orWhere('expires_at', '>', now())))));
            foreach ($claims->lazyById(100) as $claim) {
                try {
                    RewardRedemption::transition(null, $claim->public_id, 'expire', 'Scheduled expiry.');
                } catch (\Throwable) {
                    logger()->error('Phase 2 expiry requires reconciliation.', ['claim_id' => $claim->public_id]);
                    $failures++;
                }
            }
        }
        if (config('hai_phase2.notifications_enabled') !== true || config('hai_phase2.reminders_enabled') !== true) {
            return $failures > 0 ? self::FAILURE : self::SUCCESS;
        }
        $hour = filter_var(config('hai_phase2.checkin_reminder_hour'), FILTER_VALIDATE_INT,
            ['options' => ['min_range' => 0, 'max_range' => 23]]);
        $hours = filter_var(config('hai_phase2.mission_reminder_hours'), FILTER_VALIDATE_INT,
            ['options' => ['min_range' => 1, 'max_range' => 168]]);
        if ($hour === false || $hours === false) {
            $this->error('Reminder policy is unavailable.');

            return self::FAILURE;
        }
        $policy = MemberConsent::policy('program_terms');
        foreach (ProgramMember::query()->forKol()->where('status', 'active')->whereRelation('user', 'status', 'active')
            ->with(['program', 'user'])->lazyById(100) as $member) {
            $local = CarbonImmutable::now($member->program->timezone);
            $date = $local->toDateString();
            if ($date < $member->start_date || $date > $member->end_date || ! MemberConsent::accepted($member->user, 'program_terms', $policy['version'])) {
                continue;
            }
            $preferences = DB::table('notification_preferences')->where('program_member_id', $member->id)->first();
            if ($preferences?->checkin_reminders && $local->hour === (int) ($preferences->reminder_hour ?? $hour)
                && ! DB::table('daily_checkins')->where('program_member_id', $member->id)->where('checkin_date', $date)->exists()) {
                InAppNotification::send($member->id, 'checkin_reminder', 'checkin:'.$date, ['date' => $date]);
            }
            if ($preferences?->mission_reminders) {
                $missions = DB::table('mission_assignments as a')->join('missions as m', 'm.id', '=', 'a.mission_id')
                    ->where('a.program_member_id', $member->id)->where('m.program_id', $member->program_id)
                    ->whereIn('a.status', ['to_do', 'revision'])->where('a.due_at', '>', now())->where('a.due_at', '<=', now()->addHours($hours))
                    ->select(['a.public_id', 'a.due_at'])->orderBy('a.id')->lazy();
                foreach ($missions as $mission) {
                    InAppNotification::send($member->id, 'mission_reminder', 'mission-deadline:'.$mission->public_id.':'.sha1($mission->due_at),
                        ['resource_id' => $mission->public_id, 'due_at' => $mission->due_at]);
                }
            }
        }

        return $failures > 0 ? self::FAILURE : self::SUCCESS;
    }
}
