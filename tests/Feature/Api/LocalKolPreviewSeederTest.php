<?php

namespace Tests\Feature\Api;

use App\Models\ProgramMember;
use App\Models\User;
use Database\Seeders\LocalKolPreviewSeeder;
use Illuminate\Support\Facades\Hash;
use RuntimeException;

class LocalKolPreviewSeederTest extends HaiApiTestCase
{
    private function preview(): void
    {
        $previous = [];
        foreach (['HAI_LOCAL_ADMIN_PASSWORD', 'HAI_LOCAL_KOL_PASSWORD', 'HAI_LOCAL_ADMIN_GENDER', 'HAI_LOCAL_KOL_GENDER'] as $name) {
            $previous[$name] = getenv($name);
            putenv($name.'='.(str_ends_with($name, '_GENDER') ? 'male' : 'SyntheticPreview123'));
        }
        try {
            $this->seed(LocalKolPreviewSeeder::class);
        } finally {
            foreach ($previous as $name => $value) {
                putenv($value === false ? $name : $name.'='.$value);
            }
        }
    }

    public function test_preview_member_can_login_and_open_profile_but_cannot_bypass_consent_or_admin_authorization(): void
    {
        $this->preview();
        $member = User::query()->whereEmailIgnoringCase('kol@haiplus.com')->sole();
        $membership = $member->programMemberships()->with('program')->sole();
        $this->assertTrue(Hash::check('SyntheticPreview123', $member->password));
        $this->assertSame('active', $member->status);
        $this->assertSame('DEMO LOKAL HAI+ - Preview KOL', $membership->program->name);
        $this->assertSame(90, (int) $membership->program->duration_days);
        $this->assertDatabaseCount('user_consents', 0);
        foreach (['point_transactions', 'daily_checkins', 'weight_entries', 'progress_photos', 'mission_assignments'] as $table) {
            $this->assertDatabaseCount($table, 0);
        }
        $this->postJson('/api/login', ['email' => 'kol@haiplus.com', 'password' => 'SyntheticPreview123'])
            ->assertOk()->assertJsonPath('data.role', User::MEMBER)->assertJsonMissingPath('data.password');
        $this->getJson('/api/me')->assertOk()->assertJsonPath('data.role', User::MEMBER);
        $this->getJson('/api/member/profile')->assertOk();
        $this->getJson('/api/member/programs')->assertOk()->assertJsonPath('data.0.id', $membership->public_id);
        $this->getJson('/api/member/programs/'.$membership->public_id.'/home')->assertForbidden();
        $this->getJson('/api/admin/program-members')->assertForbidden();
        $this->deleteJson('/api/session')->assertNoContent();
    }

    public function test_repeating_preview_preserves_accounts_program_period_and_credentials(): void
    {
        $this->preview();
        $before = hash('sha256', serialize([User::query()->orderBy('id')->get()->toArray(), ProgramMember::query()->get()->toArray(),
            User::query()->orderBy('id')->pluck('password')->all()]));
        $this->preview();
        $after = hash('sha256', serialize([User::query()->orderBy('id')->get()->toArray(), ProgramMember::query()->get()->toArray(),
            User::query()->orderBy('id')->pluck('password')->all()]));
        $this->assertSame($before, $after);
        $this->assertDatabaseCount('users', 2);
        $this->assertDatabaseCount('programs', 1);
        $this->assertDatabaseCount('program_members', 1);
    }

    public function test_existing_account_is_not_promoted_or_reactivated(): void
    {
        $existing = User::factory()->create(['email' => 'kol@haiplus.com', 'status' => 'inactive']);
        $before = hash('sha256', serialize($existing->fresh()->getAttributes()));
        try {
            $this->preview();
            $this->fail('Existing account must be preserved.');
        } catch (RuntimeException $error) {
            $this->assertStringContainsString('Existing KOL account preserved', $error->getMessage());
        }
        $this->assertSame($before, hash('sha256', serialize($existing->fresh()->getAttributes())));
        $this->assertDatabaseCount('program_members', 0);
    }
}
