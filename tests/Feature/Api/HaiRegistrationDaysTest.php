<?php

namespace Tests\Feature\Api;

use App\Support\SelfRegistration;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;

class HaiRegistrationDaysTest extends HaiApiTestCase
{
    private function selfRegistered(\App\Models\Program $program, array $attributes = []): \App\Models\ProgramMember
    {
        $member = $this->member($program, $attributes);
        $member->forceFill($attributes + ['self_registered_at' => now(), 'joined_at' => now()])->save();

        return $member;
    }

    public function test_reset_previews_repairs_two_affected_accounts_once_and_preserves_history(): void
    {
        $program = $this->program(['status' => 'active']);
        $attributes = ['self_registered_at' => now(), 'joined_at' => now(), 'start_date' => '2026-11-26', 'end_date' => '2027-02-23'];
        $first = $this->selfRegistered($program, $attributes);
        $second = $this->selfRegistered($program, $attributes);
        $legacy = $this->member($program);
        $suspended = $this->selfRegistered($program, ['status' => 'suspended'] + $attributes);
        $correct = $this->selfRegistered($program, ['start_date' => '2026-11-28', 'end_date' => '2027-02-25'] + $attributes);
        $this->insert('daily_checkins', ['program_member_id' => $first->id, 'checkin_date' => '2026-11-27',
            'checked_in_at' => now(), 'source' => 'member']);
        $this->insert('point_transactions', ['program_member_id' => $first->id, 'event_type' => 'daily_checkin',
            'points_delta' => 7, 'idempotency_key' => 'reset-preserved-checkin', 'created_at' => now()]);
        $this->artisan('hai:reset-registration-days')->expectsOutput('Would reset: 2 memberships. Check-ins and points preserved.')->assertSuccessful();
        $this->assertSame('2026-11-26', $first->fresh()->start_date);
        $this->assertDatabaseCount('audit_logs', 0);
        $this->artisan('hai:reset-registration-days --apply')->assertSuccessful();
        foreach ([$first, $second] as $member) {
            $this->assertSame('2026-11-28', $member->fresh()->start_date);
            $this->assertSame('2027-02-25', $member->fresh()->end_date);
        }
        $this->assertSame('2026-11-01', $legacy->fresh()->start_date);
        $this->assertSame('2026-11-26', $suspended->fresh()->start_date);
        $this->assertSame('2026-11-28', $correct->fresh()->start_date);
        $this->assertDatabaseCount('daily_checkins', 1);
        $this->assertDatabaseCount('point_transactions', 1);
        $this->assertDatabaseCount('audit_logs', 2);
        $this->artisan('hai:reset-registration-days --apply')->expectsOutput('Reset: 0 memberships. Check-ins and points preserved.')->assertSuccessful();
        $this->consent($first, 'program_terms');
        $this->actingAs($first->user)->getJson('/api/member/programs/'.$first->public_id.'/home')->assertOk()
            ->assertJsonPath('data.day', 1)->assertJsonPath('data.checkin_dates', [])->assertJsonPath('data.wallet_balance', 7);
    }

    public function test_reset_rolls_back_dates_when_audit_fails(): void
    {
        $member = $this->selfRegistered($this->program(['status' => 'active']));
        $this->rejectDatabaseInsert('fail_reset_audit', 'audit_logs', 'program_member.registration_days_reset');
        try {
            $this->artisan('hai:reset-registration-days --apply')->run();
            $this->fail('The audit failure must abort the reset.');
        } catch (\Illuminate\Database\QueryException) {
            $this->assertSame('2026-11-01', $member->fresh()->start_date);
            $this->assertDatabaseCount('audit_logs', 0);
        }
    }

    public function test_delayed_registration_completion_starts_on_local_activation_day_once(): void
    {
        $member = $this->selfRegistered($this->program(['status' => 'active']), ['status' => 'approved',
            'self_registered_at' => now()->subDays(2), 'joined_at' => null]);
        $this->consent($member, 'program_terms', 'progress_data');
        SelfRegistration::complete($member);
        $this->assertSame('2026-11-28', $member->fresh()->start_date);
        $this->assertSame('2027-02-25', $member->fresh()->end_date);
        $this->travel(2)->days();
        SelfRegistration::complete($member);
        $this->assertSame('2026-11-28', $member->fresh()->start_date);
        $this->assertDatabaseCount('point_transactions', 1);
    }

    public function test_home_returns_only_real_checkins_within_personal_ninety_day_period(): void
    {
        $start = CarbonImmutable::parse('2026-11-28', 'Asia/Jakarta');
        $member = $this->member(attributes: ['start_date' => $start->toDateString(), 'end_date' => $start->addDays(89)->toDateString()]);
        $peer = $this->member($member->program);
        $this->consent($member, 'program_terms');
        $this->consent($peer, 'program_terms');
        $url = '/api/member/programs/'.$member->public_id.'/home';
        $this->getJson($url)->assertUnauthorized();
        $this->actingAs($this->admin())->getJson($url)->assertForbidden();
        $this->actingAs($peer->user)->getJson($url)->assertNotFound();
        $this->actingAs($member->user)->getJson($url)->assertOk()->assertJsonPath('data.day', 1)->assertJsonCount(0, 'data.checkin_dates');
        for ($day = -1; $day <= 90; $day++) {
            $this->insert('daily_checkins', ['program_member_id' => $member->id,
                'checkin_date' => $start->addDays($day)->toDateString(), 'checked_in_at' => now(), 'source' => 'member']);
        }
        $this->travelTo($start->addDays(2)->setTime(12, 0));
        $this->getJson($url)->assertOk()->assertJsonPath('data.day', 3)->assertJsonCount(3, 'data.checkin_dates');
        $this->travelTo($start->addDays(89)->setTime(12, 0));
        $this->getJson($url)->assertOk()->assertJsonPath('data.day', 90)->assertJsonCount(90, 'data.checkin_dates');
        DB::table('daily_checkins')->where('program_member_id', $member->id)->where('checkin_date', $start->addDay()->toDateString())->delete();
        $this->getJson($url)->assertOk()->assertJsonCount(89, 'data.checkin_dates');
        $this->travelTo($start->addDays(90)->setTime(12, 0));
        $this->getJson($url)->assertOk()->assertJsonPath('data.day', null)->assertJsonCount(89, 'data.checkin_dates');
    }
}
