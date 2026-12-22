<?php

namespace Tests\MySql;

use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;

final class ReminderConcurrencyTest extends PhaseTwoTestCase
{
    private function reminder(): array
    {
        $this->travelTo(CarbonImmutable::parse('2026-11-30 11:15:00', 'UTC'));
        $member = $this->member();
        DB::table('user_consents')->insert([
            'user_id' => $member->user_id, 'consent_type' => 'program_terms',
            'policy_version' => config('hai.policies.program_terms.version'), 'accepted_at' => now(),
        ]);
        DB::table('notification_preferences')->insert([
            'program_member_id' => $member->id, 'checkin_reminders' => true, 'mission_reminders' => false,
        ]);
        $job = ['operation' => 'notify', 'arguments' => [$member->id, 'checkin_reminder',
            'checkin:'.$member->public_id.':2026-11-30', ['date' => '2026-11-30']]];

        return [$member, $job];
    }

    public function test_eligible_concurrent_checkin_reminders_deliver_once(): void
    {
        [$member, $job] = $this->reminder();
        $results = $this->race([$job, $job], 'program_members', $member->id);

        $this->assertOutcomes($results, [200, 200]);
        $this->assertSame(1, DB::table('notifications')->where('program_member_id', $member->id)
            ->where('event_type', 'checkin_reminder')->count());
        $record = DB::table('notifications')->where('program_member_id', $member->id)->first();
        $this->assertSame(['date' => '2026-11-30'], json_decode($record->payload_json, true, flags: JSON_THROW_ON_ERROR));
        $this->assertSame('2026-11-30 11:15:00', $record->sent_at);
    }

    public function test_opt_out_committed_while_reminders_wait_prevents_delivery(): void
    {
        [$member, $job] = $this->reminder();
        $results = $this->race([$job, $job], 'program_members', $member->id, function () use ($member): void {
            DB::table('notification_preferences')->where('program_member_id', $member->id)
                ->update(['checkin_reminders' => false]);
        });

        $this->assertOutcomes($results, [200, 200]);
        $this->assertSame(0, DB::table('notification_preferences')->where('program_member_id', $member->id)->value('checkin_reminders'));
        $this->assertSame(0, DB::table('notifications')->where('program_member_id', $member->id)->count());
    }

    public function test_checkin_committed_while_reminders_wait_prevents_delivery(): void
    {
        [$member, $job] = $this->reminder();
        $results = $this->race([$job, $job], 'program_members', $member->id, function () use ($member): void {
            DB::table('daily_checkins')->insert([
                'program_member_id' => $member->id, 'checkin_date' => '2026-11-30',
                'checked_in_at' => now(), 'source' => 'member',
            ]);
        });

        $this->assertOutcomes($results, [200, 200]);
        $this->assertSame(1, DB::table('daily_checkins')->where('program_member_id', $member->id)
            ->where('checkin_date', '2026-11-30')->count());
        $this->assertSame(0, DB::table('notifications')->where('program_member_id', $member->id)->count());
    }
}
