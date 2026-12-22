<?php

namespace Tests\Feature\Api;

use App\Models\User;
use Database\Seeders\OperationalAdminSeeder;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Schema;
use Illuminate\Database\Schema\Blueprint;
use RuntimeException;

class OperationalAdminSeederTest extends HaiApiTestCase
{
    private function bootstrapAdmin(): void
    {
        $previous = getenv('HAI_LOCAL_ADMIN_PASSWORD');
        $previousGender = getenv('HAI_LOCAL_ADMIN_GENDER');
        putenv('HAI_LOCAL_ADMIN_PASSWORD=SyntheticAdminPassword123');
        putenv('HAI_LOCAL_ADMIN_GENDER=male');
        try {
            $this->seed(OperationalAdminSeeder::class);
        } finally {
            putenv($previous === false ? 'HAI_LOCAL_ADMIN_PASSWORD' : 'HAI_LOCAL_ADMIN_PASSWORD='.$previous);
            putenv($previousGender === false ? 'HAI_LOCAL_ADMIN_GENDER' : 'HAI_LOCAL_ADMIN_GENDER='.$previousGender);
        }
    }

    public function test_seeded_admin_can_login_read_identity_and_access_operational_pages_without_an_enrollment(): void
    {
        $this->bootstrapAdmin();
        $admin = User::query()->sole();
        $this->assertSame(User::OPERATIONAL_ADMIN, $admin->role);
        $this->assertSame('active', $admin->status);
        $this->assertSame('male', $admin->gender);
        $this->assertMatchesRegularExpression('/\A[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}\z/', $admin->public_id);
        $this->assertTrue(Hash::check('SyntheticAdminPassword123', $admin->password));
        $this->assertDatabaseCount('program_members', 0);

        $this->postJson('/api/login', ['email' => 'admin@haiplus.com', 'password' => 'SyntheticAdminPassword123'])
            ->assertOk()->assertJsonPath('data.role', User::OPERATIONAL_ADMIN)
            ->assertJsonMissingPath('data.password')->assertJsonPath('data.id', $admin->public_id);
        $this->getJson('/api/me')->assertOk()->assertJsonPath('data.role', User::OPERATIONAL_ADMIN);
        $this->getJson('/api/admin/programs')->assertOk();
        $this->getJson('/api/admin/program-members')->assertOk();
        $this->getJson('/api/member/profile')->assertForbidden();
        $this->deleteJson('/api/session')->assertNoContent();
    }

    public function test_rerunning_preserves_existing_admin_password_identity_and_other_accounts(): void
    {
        $other = User::factory()->create();
        $admin = User::factory()->create(['email' => 'ADMIN@HAIPLUS.COM', 'role' => User::OPERATIONAL_ADMIN, 'status' => 'active']);
        $before = hash('sha256', serialize($admin->fresh()->getAttributes()));
        $otherBefore = hash('sha256', serialize($other->fresh()->getAttributes()));
        $this->bootstrapAdmin();
        $this->bootstrapAdmin();
        $this->assertSame($before, hash('sha256', serialize($admin->fresh()->getAttributes())));
        $this->assertSame($otherBefore, hash('sha256', serialize($other->fresh()->getAttributes())));
        $this->assertDatabaseCount('users', 2);
    }

    public function test_existing_member_is_never_promoted_or_reactivated(): void
    {
        $member = User::factory()->create(['email' => 'admin@haiplus.com', 'role' => User::MEMBER, 'status' => 'inactive']);
        $before = hash('sha256', serialize($member->fresh()->getAttributes()));
        try {
            $this->bootstrapAdmin();
            $this->fail('Conflicting account must be preserved.');
        } catch (RuntimeException $error) {
            $this->assertStringContainsString('Existing account preserved', $error->getMessage());
        }
        $this->assertSame($before, hash('sha256', serialize($member->fresh()->getAttributes())));
        $this->assertDatabaseCount('users', 1);
    }

    public function test_production_and_missing_password_are_rejected_without_creating_accounts(): void
    {
        $previous = getenv('HAI_LOCAL_ADMIN_PASSWORD');
        putenv('HAI_LOCAL_ADMIN_PASSWORD');
        try {
            foreach (['production', 'testing'] as $environment) {
                $this->app->instance('env', $environment);
                try {
                    $this->app->make(OperationalAdminSeeder::class)->run();
                    $this->fail('Unsafe bootstrap must be rejected.');
                } catch (RuntimeException $error) {
                    $this->assertStringContainsString($environment === 'production' ? 'requires local' : 'Set HAI_LOCAL_ADMIN_PASSWORD', $error->getMessage());
                }
            }
            $this->assertDatabaseCount('users', 0);
        } finally {
            $this->app->instance('env', 'testing');
            putenv($previous === false ? 'HAI_LOCAL_ADMIN_PASSWORD' : 'HAI_LOCAL_ADMIN_PASSWORD='.$previous);
        }
    }

    public function test_outdated_schema_is_rejected_before_creating_an_account(): void
    {
        Schema::table('users', fn (Blueprint $table) => $table->dropColumn('auth_version'));
        try {
            $this->bootstrapAdmin();
            $this->fail('Outdated account schema must be rejected.');
        } catch (RuntimeException $error) {
            $this->assertStringContainsString('existing backend migrations', $error->getMessage());
        }
        $this->assertDatabaseCount('users', 0);
    }
}
