<?php

namespace Tests\Feature\Api;

use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;

class HaiDailyInputTest extends HaiApiTestCase
{
    public function test_weight_uses_wib_today_and_rejects_a_second_submission_without_overwriting(): void
    {
        $member = $this->member($this->program(['timezone' => 'UTC']));
        $this->consent($member, 'program_terms', 'progress_data');
        $this->actingAs($member->user);
        $route = "/api/member/programs/{$member->public_id}/weights";

        foreach (['2026-11-27', '2026-11-29'] as $date) {
            $this->postJson($route, ['measured_on' => $date, 'weight_kg' => 70])
                ->assertUnprocessable()->assertJsonValidationErrors('measured_on');
        }
        $id = $this->postJson($route, ['measured_on' => '2026-11-28', 'weight_kg' => 70])
            ->assertCreated()->json('data.id');
        $this->postJson($route, ['measured_on' => '2026-11-28', 'weight_kg' => 80])
            ->assertUnprocessable()->assertJsonValidationErrors('measured_on');
        $this->assertDatabaseCount('weight_entries', 1);
        $this->assertDatabaseHas('weight_entries', ['public_id' => $id, 'weight_kg' => 70]);
    }

    public function test_trackers_allow_day_90_but_reject_before_start_and_day_91_while_history_remains_readable(): void
    {
        Storage::fake('local');
        $member = $this->member(null, ['start_date' => '2026-11-28', 'end_date' => '2027-03-01']);
        $this->consent($member, 'program_terms', 'progress_data');
        $this->actingAs($member->user);
        $base = "/api/member/programs/{$member->public_id}";

        foreach (['2026-11-27', '2027-02-25', '2027-02-26'] as $date) {
            $this->travelTo(Carbon::parse("{$date} 12:00:00", 'Asia/Jakarta'));
            $weight = $this->postJson("{$base}/weights", ['measured_on' => $date, 'weight_kg' => 70]);
            $photo = $this->postJson("{$base}/photos", ['captured_on' => $date, 'angle' => 'front', 'photo' => $this->png()]);
            if ($date === '2027-02-25') {
                $weight->assertCreated();
                $photo->assertCreated();
            } else {
                $weight->assertConflict();
                $photo->assertConflict();
            }
        }
        $this->getJson("{$base}/weights")->assertOk()->assertJsonCount(1, 'data');
        $this->getJson("{$base}/photos")->assertOk()->assertJsonCount(1, 'data');
    }

    public function test_checkin_validates_wib_date_and_credits_once_across_midnight_and_months(): void
    {
        $member = $this->member($this->program(['timezone' => 'UTC']));
        $this->consent($member, 'program_terms');
        $this->actingAs($member->user);
        config(['hai.checkins_enabled' => true]);
        DB::table('point_rules')->insert(['event_type' => 'daily_checkin', 'points' => 7,
            'ranking_eligible' => true, 'effective_from' => '2026-11-01 00:00:00', 'is_active' => true]);
        $base = "/api/member/programs/{$member->public_id}";
        $this->travelTo(Carbon::parse('2026-11-30 16:59:59', 'UTC'));
        foreach (['2026-11-29', '2026-12-01'] as $date) {
            $this->postJson("{$base}/checkins", ['checkin_date' => $date])
                ->assertUnprocessable()->assertJsonValidationErrors('checkin_date');
        }
        $id = $this->postJson("{$base}/checkins")->assertCreated()->assertJsonPath('data.checkin_date', '2026-11-30')->json('data.id');
        $this->postJson("{$base}/checkins")->assertOk()->assertJsonPath('data.id', $id);
        $this->travelTo(Carbon::parse('2026-11-30 17:00:00', 'UTC'));
        $this->postJson("{$base}/checkins", ['checkin_date' => '2026-11-30'])->assertUnprocessable();
        $this->postJson("{$base}/checkins", ['checkin_date' => '2026-12-01'])
            ->assertCreated()->assertJsonPath('data.checkin_date', '2026-12-01');
        $this->getJson("{$base}/home")->assertOk()->assertJsonPath('data.checkin_dates', ['2026-12-01', '2026-11-30']);
        $this->assertDatabaseCount('daily_checkins', 2);
        $this->assertDatabaseCount('point_transactions', 2);
        $this->assertSame(14, (int) DB::table('point_transactions')->where('program_member_id', $member->id)->sum('points_delta'));
    }
}
