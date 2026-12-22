<?php

namespace Tests\Feature\Api;

use App\Models\Program;
use App\Models\ProgramMember;
use App\Models\User;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Tests\Support\RefreshIsolatedDatabase as RefreshDatabase;
use Tests\TestCase;

abstract class HaiApiTestCase extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        $this->travelTo(Carbon::parse('2026-11-27 18:00:00', 'UTC'));
        DB::table('point_rules')->update(['effective_from' => now()->subYear()]);
        DB::table('point_rules')->where('event_type', 'daily_checkin')->update(['is_active' => false]);
        foreach (['program_terms', 'progress_data', 'leaderboard_display'] as $type) {
            config(["hai.policies.{$type}" => ['version' => 'v1', 'url' => "https://example.test/{$type}"]]);
        }
        config([
            'hai.uploads.progress' => ['max_kb' => 32, 'mime_types' => 'image/png'],
            'hai.uploads.submission' => ['max_kb' => 32, 'mime_types' => 'image/png'],
        ]);
    }

    protected function program(array $attributes = []): Program
    {
        return Program::query()->findOrFail($this->insert('programs', $attributes + [
            'name' => 'Fixture program', 'timezone' => 'Asia/Jakarta',
        ])->id);
    }

    protected function member(?Program $program = null, array $attributes = [], ?User $user = null): ProgramMember
    {
        return ($user ?? User::factory()->create(['status' => 'active']))->programMemberships()->create($attributes + [
            'program_id' => ($program ?? $this->program())->id,
            'status' => 'active',
            'start_date' => '2026-11-01',
            'end_date' => '2027-01-29',
        ])->refresh();
    }

    protected function admin(): User
    {
        return User::factory()->create(['role' => User::OPERATIONAL_ADMIN, 'status' => 'active']);
    }

    protected function consent(ProgramMember $member, string ...$types): void
    {
        foreach ($types as $type) {
            DB::table('user_consents')->insert([
                'user_id' => $member->user_id,
                'consent_type' => $type,
                'policy_version' => config("hai.policies.{$type}.version"),
                'accepted_at' => now(),
            ]);
        }
    }

    protected function png(): UploadedFile
    {
        return UploadedFile::fake()->image('fixture.png', 1, 1);
    }

    protected function insert(string $table, array $attributes): object
    {
        $id = DB::table($table)->insertGetId($attributes);

        return DB::table($table)->find($id);
    }
}
