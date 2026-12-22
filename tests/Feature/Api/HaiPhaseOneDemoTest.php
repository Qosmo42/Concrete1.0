<?php

namespace Tests\Feature\Api;

use App\Models\User;
use Database\Seeders\PhaseOneDemoSeeder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;

class HaiPhaseOneDemoTest extends HaiApiTestCase
{
    public function test_isolated_demo_seed_exposes_actual_phase_one_data_and_admin_review(): void
    {
        Storage::fake('local');
        $admin = $this->admin();
        $program = $this->program(['status' => 'active']);
        $day = now('Asia/Jakarta')->toDateString();
        config(['hai.demo_password' => 'SyntheticPassword123',
            'hai.registration' => ['program_id' => $program->public_id, 'start_date' => $day, 'end_date' => now('Asia/Jakarta')->addDays(89)->toDateString()],
            'hai.leaderboard' => ['week_start' => 'monday', 'tie_rule' => 'shared_rank', 'limit' => 25]]);
        $this->seed(PhaseOneDemoSeeder::class);
        $this->postJson('/api/login', ['email' => 'demo-kol@example.test', 'password' => 'SyntheticPassword123'])->assertOk();
        $member = User::query()->where('email', 'demo-kol@example.test')->sole()->programMemberships()->sole();
        $base = '/api/member/programs/'.$member->public_id;
        $this->getJson($base.'/home')->assertOk()->assertJsonPath('data.day', 1)->assertJsonCount(1, 'data.checkin_dates');
        $this->getJson($base.'/weights')->assertOk()->assertJsonCount(2, 'data');
        $this->getJson($base.'/activities')->assertOk()->assertJsonCount(1, 'data');
        $photo = $this->getJson($base.'/photos')->assertOk()->assertJsonCount(1, 'data')->json('data.0.download_url');
        $this->get($photo)->assertOk();
        $this->getJson($base.'/mission-assignments')->assertOk()->assertJsonCount(4, 'data');
        $this->getJson($base.'/wallet')->assertOk()->assertJsonCount(2, 'transactions.data');
        $this->getJson($base.'/leaderboard?period=weekly')->assertOk()->assertJsonPath('data.0.display_name', $member->user->name);
        $this->actingAs($admin)->getJson('/api/admin/kol-accounts')->assertOk()->assertJsonCount(1, 'data');
        $this->getJson('/api/admin/programs/'.$program->public_id.'/participation')->assertOk();
        $this->getJson('/api/admin/mission-submissions')->assertOk();
        $assignment = DB::table('mission_assignments')->where('status', 'submitted')->sole();
        $submission = DB::table('mission_submissions')->where('mission_assignment_id', $assignment->id)->sole();
        $this->postJson('/api/admin/mission-assignments/'.$assignment->public_id.'/submissions/'.$submission->public_id.'/review',
            ['decision' => 'approved', 'comment' => 'Synthetic review'])->assertNoContent();
        $this->assertDatabaseHas('mission_assignments', ['id' => $assignment->id, 'status' => 'approved']);
        $this->assertDatabaseCount('point_transactions', 3);
    }

    public function test_demo_seed_refuses_existing_members_and_preserves_them(): void
    {
        config(['hai.demo_password' => 'SyntheticPassword123']);
        $member = $this->member();
        $before = $member->user->getAttributes();
        try {
            $this->seed(PhaseOneDemoSeeder::class);
            $this->fail('Existing members must block demo seed.');
        } catch (\RuntimeException $exception) {
            $this->assertSame($before, $member->user->fresh()->getAttributes());
            $this->assertDatabaseEmpty('missions');
        }
    }
}
