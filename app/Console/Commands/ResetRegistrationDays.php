<?php

namespace App\Console\Commands;

use App\Models\ProgramMember;
use App\Support\AuditLog;
use Carbon\CarbonImmutable;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;

class ResetRegistrationDays extends Command
{
    protected $signature = 'hai:reset-registration-days {--apply : Reset affected memberships instead of previewing}';

    protected $description = 'Restart self-registered members whose cohort began before they joined.';

    public function handle(): int
    {
        $count = DB::transaction(function (): int {
            $count = 0;
            $members = ProgramMember::query()->forKol()->whereNotNull('self_registered_at')->whereNotNull('joined_at')
                ->where('status', 'active')->whereRelation('user', 'status', 'active')
                ->with('program')->orderBy('id')->lockForUpdate()->get();
            foreach ($members as $member) {
                $today = CarbonImmutable::today($member->program->timezone);
                $joined = CarbonImmutable::parse($member->joined_at, 'UTC')->setTimezone($member->program->timezone)->toDateString();
                if ($member->program->status !== 'active' || $member->start_date >= $joined
                    || $member->end_date < $today->toDateString()) {
                    continue;
                }
                $count++;
                if ($this->option('apply')) {
                    $before = $member->only(['start_date', 'end_date']);
                    $member->forceFill(['start_date' => $today->toDateString(),
                        'end_date' => $today->addDays($member->program->duration_days - 1)->toDateString()])->save();
                    AuditLog::record(null, 'program_member.registration_days_reset', 'program_member', $member->id,
                        'Correct cohort dates for self-registration.', $before, $member->only(['start_date', 'end_date']));
                }
            }

            return $count;
        }, 3);
        $this->info(($this->option('apply') ? 'Reset' : 'Would reset').": {$count} memberships. Check-ins and points preserved.");

        return self::SUCCESS;
    }
}
