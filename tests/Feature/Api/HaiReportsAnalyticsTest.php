<?php

namespace Tests\Feature\Api;

class HaiReportsAnalyticsTest extends HaiApiTestCase
{
    public function test_reports_aggregate_wib_dates_unique_assignments_valid_credits_and_deleted_history(): void
    {
        $this->travelTo(\Carbon\CarbonImmutable::parse('2026-11-28 01:00:00', 'UTC'));
        $owner = $this->member(attributes: ['start_date' => '2026-11-26']);
        $owner->forceFill(['joined_at' => '2026-11-25 17:00:00', 'initial_weight_kg' => 63.25])->save();
        $owner->user->forceFill(['name' => '=Member', 'phone' => '+6281234567890'])->save();
        $deleted = $this->member($owner->program, ['start_date' => '2026-11-26', 'status' => 'deleted']);
        $deleted->forceFill(['joined_at' => '2026-11-25 17:00:00'])->save();
        $deleted->user->forceFill(['status' => 'deleted', 'name' => 'KOL Deleted fixture', 'deleted_at' => '2026-11-27 09:00:00'])->save();
        $this->member($owner->program, ['status' => 'invited']);
        foreach ([[$owner, '2026-11-26', '2026-11-26 01:00:00'], [$owner, '2026-11-28', '2026-11-28 01:00:00'],
            [$deleted, '2026-11-27', '2026-11-27 01:00:00']] as [$member, $day, $time]) {
            $this->insert('daily_checkins', ['program_member_id' => $member->id, 'checkin_date' => $day, 'checked_in_at' => $time, 'source' => 'member']);
        }
        foreach ([[$owner, 'story', 'approved'], [$owner, 'tiktok', 'revision'], [$deleted, 'story', 'cancelled']] as $i => [$member, $type, $state]) {
            $mission = $this->insert('missions', ['program_id' => $owner->program_id, 'title' => 'Fixture '.$i, 'type' => $type,
                'brief' => 'Fixture brief', 'deadline_at' => now()->addDay(), 'point_value' => 50, 'status' => 'published', 'evidence_requirements_json' => '{}']);
            $assignment = $this->insert('mission_assignments', ['mission_id' => $mission->id, 'program_member_id' => $member->id,
                'status' => $state, 'assigned_at' => '2026-11-25 17:00:00', 'due_at' => now()->addDay()]);
            for ($version = 1; $version <= ($i === 1 ? 2 : 1); $version++) {
                $this->insert('mission_submissions', ['mission_assignment_id' => $assignment->id, 'version' => $version,
                    'status' => $state === 'cancelled' ? 'submitted' : $state, 'submitted_at' => '2026-11-27 01:00:00']);
            }
        }
        // ranking_date mirrors what PointRules::credit() would stamp (the WIB calendar date of created_at); the
        // 999-point row is dated before the owner's start_date on purpose, so it stays excluded from the
        // leaderboard total the same way the old period filter used to exclude it.
        foreach ([[$owner, 40, '2026-11-25 17:00:00', '2026-11-26'], [$deleted, 10, '2026-11-27 01:00:00', '2026-11-27'],
            [$owner, 999, '2026-11-25 16:59:59', '2026-11-25']] as $i => [$member, $points, $time, $rankingDate]) {
            $this->insert('point_transactions', ['program_member_id' => $member->id, 'event_type' => 'daily_checkin',
                'points_delta' => $points, 'ranking_eligible' => true, 'ranking_date' => $rankingDate, 'idempotency_key' => 'report-credit-'.$i, 'created_at' => $time]);
        }
        $credit = $this->insert('point_transactions', ['program_member_id' => $owner->id, 'event_type' => 'mission_approved',
            'points_delta' => 90, 'ranking_eligible' => true, 'ranking_date' => '2026-11-28', 'idempotency_key' => 'report-reversed', 'created_at' => now()]);
        $this->insert('point_transactions', ['program_member_id' => $owner->id, 'event_type' => 'participation_reversal',
            'points_delta' => -90, 'ranking_eligible' => true, 'ranking_date' => '2026-11-28', 'reversal_of_id' => $credit->id, 'idempotency_key' => 'report-reversal', 'created_at' => now()]);
        $this->insert('point_transactions', ['program_member_id' => $owner->id, 'event_type' => 'reward_refund',
            'points_delta' => 20, 'ranking_eligible' => false, 'idempotency_key' => 'report-refund', 'created_at' => now()]);
        $base = '/api/admin/programs/'.$owner->program->public_id.'/participation';
        $query = '?only=analytics&range=custom&from=2026-11-26&to=2026-11-28';
        $this->getJson($base.$query)->assertUnauthorized();
        $this->actingAs($owner->user)->getJson($base.$query)->assertForbidden();
        $admin = $this->admin();
        $submission = \Illuminate\Support\Facades\DB::table('mission_submissions')->orderBy('id')->first();
        $this->insert('submission_reviews', ['submission_id' => $submission->id, 'reviewer_id' => $admin->id,
            'decision' => 'approved', 'reviewed_at' => '2026-11-27 01:10:00']);
        $response = $this->actingAs($admin)->getJson($base.$query)->assertOk()
            ->assertJsonPath('data.timezone', 'Asia/Jakarta')->assertJsonPath('data.summary.total_members', 3)
            ->assertJsonPath('data.summary.eligible_days', 5)->assertJsonPath('data.summary.valid_checkins', 3)->assertJsonPath('data.summary.previous_valid_checkins', 0)
            ->assertJsonPath('data.summary.checkin_compliance', 60)->assertJsonPath('data.summary.mission_completion_rate', 33.3)
            // Now mirrors the leaderboard total (see ParticipationAnalytics::leaderboardPointsTotal): only the
            // owner's 40-point checkin counts, since the deleted member is excluded and the 999-point row and
            // the mission_approved/reversal pair are excluded or net to zero (see the fixture comment above).
            ->assertJsonPath('data.summary.total_points_issued', 40)->assertJsonCount(3, 'data.checkin_trend')
            ->assertJsonCount(2, 'data.content_types');
        $this->assertSame(3, array_sum(array_column($response->json('data.submission_statuses'), 'total')));
        $this->assertSame(['reviews' => 1, 'average_seconds' => 600], $response->json('data.review_sla'));
        foreach ($response->json('data.mission_performance.data') as $row) {
            $this->assertSame($row['assigned'], $row['approved'] + $row['submitted'] + $row['rejected'] + $row['overdue'] + $row['pending']);
            $this->assertSame($row['overdue_rejected'], $row['rejected'] + $row['overdue']);
            $this->assertGreaterThanOrEqual(0, $row['pending']);
        }
        foreach ($response->json('data.content_types') as $row) {
            $this->assertLessThanOrEqual($row['assignments'], $row['approved']);
        }
        $this->assertSame(3, $response->json('data.mission_performance.total'));
        $this->assertSame(1, $response->json('data.mission_performance.page'));
        foreach (['most_assigned', 'fewest_assigned', 'highest_completion', 'lowest_completion', 'most_overdue', 'needs_review'] as $sort) {
            $this->getJson($base.$query.'&mission_sort='.$sort)->assertOk()
                ->assertJsonCount(count($response->json('data.mission_performance.data')), 'data.mission_performance.data');
        }
        foreach (['not_started', 'in_progress', 'completed', 'overdue', 'rejected'] as $status) {
            $this->getJson($base.$query.'&mission_status='.$status)->assertOk();
        }
        $this->getJson($base.$query.'&mission_status=bogus')->assertUnprocessable();
        $this->getJson($base.$query.'&mission_page=0')->assertUnprocessable();
        $this->getJson($base.$query.'&mission_page=2')->assertOk()->assertJsonCount(0, 'data.mission_performance.data');
        $this->getJson($base.$query.'&mission_sort=bogus')->assertUnprocessable();
        $this->assertStringNotContainsString('63.25', $response->getContent());
        $this->assertStringNotContainsString('+6281234567890', $response->getContent());
        $this->getJson($base.'?only=analytics&range=7')->assertOk()->assertJsonCount(7, 'data.checkin_trend');
        $this->getJson($base.'?only=analytics&range=14')->assertOk()->assertJsonCount(14, 'data.checkin_trend');
        $this->getJson($base.'?only=analytics&range=30')->assertOk()->assertJsonCount(30, 'data.checkin_trend');
        $this->getJson($base.'?only=analytics&range=custom&from=2020-01-01&to=2026-11-28')->assertUnprocessable();
        $this->getJson($base.'?only=analytics&range=custom&from=2026-11-28&to=2026-11-26')->assertUnprocessable();
        $this->getJson($base.'?only=analytics&range=custom&from=2026-11-26&to[]=bad')->assertUnprocessable();
        $csv = $this->get($base.'/export?q=%3DMember&status=active')->assertOk()->streamedContent();
        $rows = array_map(fn ($line) => str_getcsv($line, escape: ''), preg_split('/\r?\n/', trim($csv)));
        $this->assertCount(2, $rows);
        $this->assertSame("'=Member", $rows[1][2]);
        $analyticsCsv = $this->get($base.'/export?only=analytics&range=custom&from=2026-11-26&to=2026-11-28')->assertOk()->streamedContent();
        foreach (['Ringkasan Program', 'Tren Check-in Harian', 'Distribusi Jenis Konten', 'Status Submission', 'Performa Misi', 'Fixture 0'] as $needle) {
            $this->assertStringContainsString($needle, $analyticsCsv);
        }
        $this->get('/admin/participation?program='.$owner->program->public_id)->assertRedirect('/admin/reports?program='.$owner->program->public_id);
    }
}
