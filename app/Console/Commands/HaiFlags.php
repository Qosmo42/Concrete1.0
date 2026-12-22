<?php

namespace App\Console\Commands;

use Illuminate\Console\Command;

class HaiFlags extends Command
{
    protected $signature = 'hai:flags';

    protected $description = 'Print every HAI_* feature flag and policy value currently resolved, so a forgotten .env entry is visible before it reaches a user as a 503.';

    private const KNOWN_ORPHAN_ENV = [
        'HAI_SUBMISSION_SCREENSHOT_MAX_KB' => 'not read anywhere; submission screenshot limits are hardcoded in config/hai.php and app/Support/PrivateMedia.php.',
        'HAI_SUBMISSION_SCREENSHOT_MIME_TYPES' => 'not read anywhere; submission screenshot limits are hardcoded in config/hai.php and app/Support/PrivateMedia.php.',
        'HAI_LEADERBOARD_WEEK_START' => 'not read anywhere; the leaderboard is lifecycle-based (no weekly/monthly period), so there is no week-start setting to wire.',
    ];

    public function handle(): int
    {
        $hai = config('hai');
        $phase2 = config('hai_phase2');

        $this->components->twoColumnDetail('<fg=yellow>Registration</>', '');
        $this->printRow('HAI_REGISTRATION_PROGRAM_ID', $hai['registration']['program_id']);
        $this->printRow('HAI_REGISTRATION_START_DATE', $hai['registration']['start_date']);
        $this->printRow('HAI_REGISTRATION_END_DATE', $hai['registration']['end_date']);

        $this->newLine();
        $this->components->twoColumnDetail('<fg=yellow>Tracker / mission / leaderboard</>', '');
        $this->printRow('HAI_LOCAL_DAY_CHECKINS_ENABLED', $hai['checkins_enabled'] ? 'true' : 'false');
        $this->printRow('HAI_OPERATIONAL_POINT_ADJUSTMENTS_ENABLED', $hai['point_adjustments_enabled'] ? 'true' : 'false');
        $this->printRow('HAI_OPERATIONAL_MISSION_POINTS_ENABLED', $hai['operational_mission_points_enabled'] ? 'true' : 'false');
        $this->printRow('HAI_MISSION_RANKING_ELIGIBLE', $hai['mission_ranking_eligible'] === null ? '(unset)' : ($hai['mission_ranking_eligible'] ? 'true' : 'false'));
        $leaderboardOk = filter_var($hai['leaderboard']['limit'], FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]])
            && in_array($hai['leaderboard']['tie_rule'], ['shared_rank', 'earliest_credit'], true);
        $this->printRow('HAI_LEADERBOARD_TIE_RULE / _LIMIT', ($hai['leaderboard']['tie_rule'] ?? '(unset)').' / '.($hai['leaderboard']['limit'] ?? '(unset)'),
            $leaderboardOk ? null : 'GET .../leaderboard returns 503 until both are set.');

        $this->newLine();
        $this->components->twoColumnDetail('<fg=yellow>Consent policies</>', '');
        foreach (['program_terms', 'progress_data'] as $type) {
            $policy = $hai['policies'][$type] ?? [];
            $ok = filled($policy['version'] ?? null) && filled($policy['url'] ?? null);
            $this->printRow("policies.{$type}", ($policy['version'] ?? '(unset)').' / '.($policy['url'] ?? '(unset)'),
                $ok ? null : "consent {$type} returns 503 until both version and url are set.");
        }
        if (! array_key_exists('leaderboard_display', $hai['policies'] ?? [])) {
            $this->warn('  leaderboard_display is not wired into config/hai.php; its consent route does not exist either (dead feature stub, no production impact).');
        }

        $this->newLine();
        $this->components->twoColumnDetail('<fg=yellow>Progress photo upload</>', '');
        $this->printRow('HAI_PROGRESS_PHOTO_MAX_KB', $hai['uploads']['progress']['max_kb'] ?? '(unset)',
            $hai['uploads']['progress']['max_kb'] ? null : 'photo upload returns 503 until this is set.');
        $this->printRow('HAI_PROGRESS_PHOTO_MIME_TYPES', $hai['uploads']['progress']['mime_types'] ?: '(unset)');

        $this->newLine();
        $this->components->twoColumnDetail('<fg=yellow>Phase 2 (rewards, vouchers, referrals, notifications)</>', '');
        $this->printRow('HAI_PHASE2_PIC_APPROVED', $phase2['pic_approved'] ? 'true' : 'false');
        foreach (['rewards', 'redemptions', 'vouchers', 'referrals'] as $domain) {
            $enabled = $phase2["{$domain}_enabled"];
            $effective = $phase2['pic_approved'] && $enabled;
            $this->printRow("HAI_PHASE2_".strtoupper($domain)."_ENABLED", $enabled ? 'true' : 'false',
                $effective ? null : 'routes under this domain return 503 (needs pic_approved=true too).');
        }
        $this->printRow('HAI_PHASE2_NOTIFICATIONS_ENABLED', $phase2['notifications_enabled'] ? 'true' : 'false',
            $phase2['notifications_enabled'] ? null : 'notification routes return 503 (does not need pic_approved).');
        $this->printRow('HAI_PHASE2_REMINDERS_ENABLED', $phase2['reminders_enabled'] ? 'true' : 'false',
            $phase2['notifications_enabled'] && $phase2['reminders_enabled'] ? null : 'hai:phase2-tick will not send check-in/mission reminders.');

        $orphans = array_filter(self::KNOWN_ORPHAN_ENV, fn ($note, $var) => filled(env($var)), ARRAY_FILTER_USE_BOTH);
        if ($orphans !== []) {
            $this->newLine();
            $this->components->twoColumnDetail('<fg=red>Set but unused in code</>', '');
            foreach ($orphans as $var => $note) {
                $this->warn("  {$var}: {$note}");
            }
        }

        return self::SUCCESS;
    }

    private function printRow(string $label, mixed $value, ?string $warning = null): void
    {
        $this->components->twoColumnDetail($label, (string) $value);
        if ($warning) {
            $this->warn("  {$warning}");
        }
    }
}
