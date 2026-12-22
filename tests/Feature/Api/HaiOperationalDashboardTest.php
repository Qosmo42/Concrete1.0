<?php

namespace Tests\Feature\Api;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class HaiOperationalDashboardTest extends HaiApiTestCase
{
    public function test_chart_periods_use_rolling_wib_days_and_do_not_change_other_dashboard_sections(): void
    {
        $this->travelTo(\Carbon\CarbonImmutable::parse('2026-12-07 17:05:00', 'UTC'));
        $program = $this->program();
        $member = $this->member($program, ['start_date' => '2026-10-01', 'end_date' => '2026-12-31']);
        $other = $this->member();
        $today = now('Asia/Jakarta')->startOfDay();
        foreach ([0, 6, 7, 29, 30, -1] as $offset) {
            DB::table('daily_checkins')->insert(['program_member_id' => $member->id,
                'checkin_date' => $today->copy()->subDays($offset)->toDateString(), 'checked_in_at' => now(), 'source' => 'member']);
        }
        DB::table('daily_checkins')->insert(['program_member_id' => $other->id,
            'checkin_date' => $today->toDateString(), 'checked_in_at' => now(), 'source' => 'member']);
        $path = '/api/admin/programs/'.$program->public_id.'/dashboard';
        $this->actingAs($this->admin());
        $week = $this->getJson($path)->assertOk()->assertJsonCount(7, 'data.checkin_trend')
            ->assertJsonPath('data.checkin_trend.0.date', '2026-12-02')
            ->assertJsonPath('data.checkin_trend.0.checkins', 1)
            ->assertJsonPath('data.checkin_trend.1.checkins', 0)
            ->assertJsonPath('data.checkin_trend.6.date', '2026-12-08')
            ->assertJsonPath('data.checkin_trend.6.checkins', 1)->json('data');
        $month = $this->getJson($path.'?period=month')->assertOk()->assertJsonCount(30, 'data.checkin_trend')
            ->assertJsonPath('data.checkin_trend.0.date', '2026-11-09')->json('data');
        $this->assertSame(4, array_sum(array_column($month['checkin_trend'], 'checkins')));
        unset($week['checkin_trend'], $month['checkin_trend']);
        $this->assertSame($week, $month);
        $partial = $this->getJson($path.'?period=month&only=checkin_trend')->assertOk()
            ->assertJsonCount(30, 'data.checkin_trend')->json('data');
        $this->assertSame(['checkin_trend'], array_keys($partial));
        $this->getJson($path.'?period=year')->assertUnprocessable()->assertJsonValidationErrors('period');
        $this->getJson($path.'?only=all')->assertUnprocessable()->assertJsonValidationErrors('only');
    }

    public function test_dashboard_is_role_guarded_scoped_and_has_empty_states(): void
    {
        $program = $this->program();
        $path = '/api/admin/programs/'.$program->public_id.'/dashboard';
        $this->getJson($path)->assertUnauthorized();
        $this->actingAs($this->member()->user)->getJson($path)->assertForbidden();
        $this->actingAs($this->admin())->getJson($path)->assertOk()
            ->assertJsonPath('data.active_kols', 0)->assertJsonPath('data.pending_submissions', 0)
            ->assertJsonPath('data.checkins_today', 0)->assertJsonPath('data.missions_due', 0)
            ->assertJsonPath('data.summary.total_points_issued', 0)->assertJsonPath('data.summary.checkin_compliance', fn ($value) => $value === null || is_numeric($value))
            ->assertJsonCount(7, 'data.checkin_trend')->assertJsonCount(0, 'data.review_queue');
        foreach ([$program->id, 'invalid', (string) Str::uuid()] as $id) {
            $this->getJson('/api/admin/programs/'.$id.'/dashboard')->assertNotFound();
        }
    }

    public function test_dashboard_counts_all_rows_and_uses_program_local_days_without_health_data(): void
    {
        $program = $this->program();
        $today = now('Asia/Jakarta')->startOfDay();
        $mission = $this->insert('missions', ['program_id' => $program->id, 'title' => 'Due mission',
            'type' => 'instagram_story', 'brief' => 'Fixture', 'status' => 'published',
            'deadline_at' => $today->copy()->addDays(6)->utc(), 'point_value' => 50, 'evidence_requirements_json' => '{}']);
        for ($i = 0; $i < 26; $i++) {
            $member = $this->member($program);
            DB::table('daily_checkins')->insert(['program_member_id' => $member->id,
                'checkin_date' => $today->toDateString(), 'checked_in_at' => now(), 'source' => 'member']);
            DB::table('mission_assignments')->insert(['program_member_id' => $member->id,
                'mission_id' => $mission->id, 'status' => 'submitted', 'assigned_at' => now(), 'due_at' => $mission->deadline_at]);
        }
        $this->member($program, ['status' => 'suspended']);
        $inactive = $this->member($program);
        $inactive->user->forceFill(['status' => 'inactive'])->save();
        // missions_due counts only open (to_do/revision) assignments, so one open assignment keeps the mission due.
        DB::table('mission_assignments')->insert(['program_member_id' => $inactive->id,
            'mission_id' => $mission->id, 'status' => 'to_do', 'assigned_at' => now(), 'due_at' => $mission->deadline_at]);
        $adminEnrollment = $this->member($program, user: $this->admin());
        DB::table('daily_checkins')->insert(['program_member_id' => $adminEnrollment->id,
            'checkin_date' => $today->toDateString(), 'checked_in_at' => now(), 'source' => 'member']);
        DB::table('daily_checkins')->insert(['program_member_id' => $member->id,
            'checkin_date' => $today->copy()->subDays(6)->toDateString(), 'checked_in_at' => now(), 'source' => 'member']);
        DB::table('daily_checkins')->insert(['program_member_id' => $member->id,
            'checkin_date' => $today->copy()->subDays(7)->toDateString(), 'checked_in_at' => now(), 'source' => 'member']);
        foreach (['draft', 'published'] as $status) {
            DB::table('missions')->insert(['program_id' => $program->id, 'title' => 'Outside window',
                'type' => 'instagram_story', 'brief' => 'Fixture', 'status' => $status,
                'deadline_at' => $today->copy()->addDays($status === 'draft' ? 1 : 7)->utc(), 'point_value' => 0, 'evidence_requirements_json' => '{}']);
        }
        $this->member();
        $response = $this->actingAs($this->admin())->getJson('/api/admin/programs/'.$program->public_id.'/dashboard')
            ->assertOk()->assertJsonPath('data.today', $today->toDateString())
            ->assertJsonPath('data.timezone', 'Asia/Jakarta')->assertJsonPath('data.active_kols', 26)
            ->assertJsonPath('data.pending_submissions', 26)->assertJsonPath('data.checkins_today', 26)
            ->assertJsonPath('data.missions_due', 1)->assertJsonCount(1, 'data.due_missions')
            ->assertJsonCount(5, 'data.review_queue')->assertJsonPath('data.checkin_trend.0.checkins', 1)
            ->assertJsonPath('data.checkin_trend.6.checkins', 26);
        $this->assertStringContainsString('no-store', $response->headers->get('Cache-Control'));
        $this->assertSame(['id', 'title', 'due_at', 'status'], array_keys($response->json('data.review_queue.0')));
        $this->assertSame(['id', 'title', 'point_value', 'recipient_count', 'submitted_count', 'due_at'], array_keys($response->json('data.due_missions.0')));
        $this->assertTrue(Str::isUuid($response->json('data.review_queue.0.id')));
        $response->assertDontSee('initial_weight_kg')->assertDontSee('initial_height_cm')
            ->assertDontSee('email')->assertDontSee('phone')->assertDontSee('user_id')->assertDontSee('program_member_id');
    }
}
