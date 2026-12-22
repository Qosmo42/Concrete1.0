<?php

namespace Tests\Feature\Api;

use App\Models\User;
use Illuminate\Foundation\Http\Middleware\PreventRequestForgery;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\Support\RefreshIsolatedDatabase as RefreshDatabase;
use Tests\TestCase;

class HaiFoundationTest extends TestCase
{
    use RefreshDatabase;

    public function test_guest_gets_json_and_can_bootstrap_csrf_protection(): void
    {
        config(['session.driver' => 'database', 'session.secure' => true]);
        $this->get('/api/me')->assertUnauthorized()->assertJsonStructure(['message']);

        $this->app->bind(PreventRequestForgery::class, fn ($app) => new class($app, $app['encrypter']) extends PreventRequestForgery
        {
            protected function runningUnitTests(): bool
            {
                return false;
            }
        });

        $origin = 'https://hai.test';
        $bootstrap = $this->get("{$origin}/api/csrf-cookie")->assertNoContent()
            ->assertCookie(config('session.cookie'))->assertCookie('XSRF-TOKEN');
        $session = $bootstrap->getCookie(config('session.cookie'), false);
        $xsrf = $bootstrap->getCookie('XSRF-TOKEN', false);
        $this->assertTrue($session->isSecure());
        $this->assertTrue($session->isHttpOnly());
        $this->assertSame('lax', $session->getSameSite());
        $this->assertTrue($xsrf->isSecure());
        $this->assertFalse($xsrf->isHttpOnly());
        $this->assertSame('lax', $xsrf->getSameSite());

        $this->withCredentials()->withUnencryptedCookie($session->getName(), $session->getValue());
        $this->postJson("{$origin}/api/login")->assertStatus(419);
        $this->postJson("{$origin}/api/login", [], ['X-XSRF-TOKEN' => 'invalid'])->assertStatus(419);
        $this->postJson("{$origin}/api/login", [], ['X-XSRF-TOKEN' => $xsrf->getValue()])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['email', 'password']);
    }

    public function test_approved_member_can_log_in_and_end_the_session(): void
    {
        $user = User::factory()->create(['status' => 'active']);
        $this->enroll($user, 'approved');
        $sessionCookie = config('session.cookie');
        $previousSession = $this->get('/api/csrf-cookie')->getCookie($sessionCookie)->getValue();

        $response = $this->withCredentials()->withCookie($sessionCookie, $previousSession)
            ->postJson('/api/login', ['email' => $user->email, 'password' => 'password']);

        $user->refresh();
        $response->assertOk()->assertExactJson(['data' => ['id' => $user->public_id] + $user->only(['name', 'email', 'role'])]);
        $session = $response->getCookie($sessionCookie)->getValue();
        $this->assertNotSame($previousSession, $session);

        Auth::forgetGuards();
        $this->withCookie($sessionCookie, $session)->getJson('/api/me')
            ->assertOk()->assertJsonPath('data.id', $user->fresh()->public_id);

        $this->deleteJson('/api/session')->assertNoContent();
        Auth::forgetGuards();
        $this->getJson('/api/me')->assertUnauthorized();
    }

    #[DataProvider('restrictedMemberStates')]
    public function test_member_login_requires_account_activation_and_approved_membership(string $accountStatus, ?string $membershipStatus): void
    {
        $user = User::factory()->create(['status' => $accountStatus]);

        if ($membershipStatus !== null) {
            $this->enroll($user, $membershipStatus);
        }

        $this->postJson('/api/login', ['email' => $user->email, 'password' => 'password'])
            ->assertUnprocessable()->assertJsonValidationErrors('email');
        $this->assertGuest('web');
    }

    public static function restrictedMemberStates(): array
    {
        return [
            'inactive account' => ['inactive', 'approved'],
            'no enrollment' => ['active', null],
            'awaiting approval' => ['active', 'invited'],
            'suspended' => ['active', 'suspended'],
            'rejected' => ['active', 'rejected'],
        ];
    }

    public function test_staff_can_log_in_and_access_is_rechecked_on_each_request(): void
    {
        $user = User::factory()->create(['role' => User::OPERATIONAL_ADMIN, 'status' => 'active']);
        $this->postJson('/api/login', ['email' => $user->email, 'password' => 'password'])
            ->assertOk()->assertJsonPath('data.role', User::OPERATIONAL_ADMIN);

        $user->forceFill(['status' => 'inactive'])->save();
        $this->actingAs($user)->getJson('/api/me')->assertForbidden();
        $this->getJson('/api/admin/program-members')->assertForbidden();
        $this->deleteJson('/api/session')->assertNoContent();
    }

    public function test_login_resolves_case_variants_without_rewriting_a_legacy_email(): void
    {
        $legacy = User::factory()->create([
            'role' => User::OPERATIONAL_ADMIN, 'status' => 'active', 'email' => 'Legacy.Case@example.test',
        ])->refresh();

        $this->postJson('/api/login', ['email' => ' LEGACY.case@EXAMPLE.TEST ', 'password' => 'password'])
            ->assertOk()->assertJsonPath('data.id', $legacy->public_id)->assertJsonPath('data.email', $legacy->email);

        if (DB::getDriverName() === 'sqlite') {
            User::factory()->create(['email' => 'legacy.case@example.test']);
            $this->deleteJson('/api/session')->assertNoContent();
            $this->postJson('/api/login', ['email' => 'LEGACY.CASE@example.test', 'password' => 'password'])
                ->assertUnprocessable()->assertJsonValidationErrors('email');
            $this->postJson('/api/login', ['email' => $legacy->email, 'password' => 'password'])
                ->assertOk()->assertJsonPath('data.id', $legacy->public_id);
        }
    }

    public function test_login_preserves_legacy_international_addresses_without_accepting_accent_aliases(): void
    {
        $legacy = User::factory()->create([
            'role' => User::OPERATIONAL_ADMIN, 'status' => 'active', 'email' => 'josé@example.test',
        ])->refresh();

        $this->postJson('/api/login', ['email' => 'jose@example.test', 'password' => 'password'])
            ->assertUnprocessable()->assertJsonValidationErrors('email');
        $this->assertGuest('web');
        $this->postJson('/api/login', ['email' => $legacy->email, 'password' => 'password'])
            ->assertOk()->assertJsonPath('data.id', $legacy->public_id);
    }

    public function test_login_is_throttled_after_five_attempts(): void
    {
        $user = User::factory()->create(['role' => User::OPERATIONAL_ADMIN, 'status' => 'active']);

        for ($attempt = 0; $attempt < 5; $attempt++) {
            $this->postJson('/api/login', ['email' => $user->email, 'password' => 'invalid'])
                ->assertUnprocessable()->assertJsonValidationErrors('email');
        }

        $this->postJson('/api/login', ['email' => $user->email, 'password' => 'password'])->assertTooManyRequests();
        $this->assertGuest('web');
    }

    public function test_enrollment_routes_require_operational_admin(): void
    {
        $member = User::factory()->create(['status' => 'active']);
        $id = $this->enroll($member);
        $url = '/api/admin/program-members/'.$this->publicMembershipId($id).'/approval';
        $payload = ['reason' => 'Verified by the program team'];

        $this->getJson('/api/admin/program-members')->assertUnauthorized();
        $this->patchJson($url, $payload)->assertUnauthorized();

        foreach ([User::MEMBER, User::OPERATIONAL_ADMIN] as $role) {
            $user = User::factory()->create(['role' => $role, 'status' => $role === User::MEMBER ? 'active' : 'inactive']);

            if ($role === User::MEMBER) {
                $this->enroll($user, 'approved');
            }

            $response = $this->actingAs($user)->getJson('/api/me');
            $role === User::MEMBER ? $response->assertOk() : $response->assertForbidden();
            $this->getJson('/api/admin/program-members')->assertForbidden();
            $this->patchJson($url, $payload)->assertForbidden();
        }

        $this->assertDatabaseHas('program_members', ['id' => $id, 'status' => 'invited']);
        $this->assertDatabaseEmpty('audit_logs');
    }

    public function test_operational_admin_lists_members_and_approves_once_with_audit(): void
    {
        $admin = User::factory()->create(['role' => User::OPERATIONAL_ADMIN, 'status' => 'active']);
        $member = User::factory()->create();
        $id = $this->enroll($member);
        $staffEnrollment = $this->enroll($admin);
        $url = '/api/admin/program-members/'.$this->publicMembershipId($id).'/approval';

        $this->actingAs($admin)->getJson('/api/admin/program-members')->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.user.name', $member->name)
            ->assertJsonPath('data.0.program.timezone', 'Asia/Jakarta')
            ->assertJsonMissingPath('data.0.user.email')
            ->assertJsonMissingPath('data.0.user.password');

        $this->patchJson($url, [])->assertUnprocessable()->assertJsonValidationErrors('reason');
        $this->patchJson('/api/admin/program-members/'.$this->publicMembershipId($staffEnrollment).'/approval', ['reason' => 'Verified'])
            ->assertNotFound();
        $this->assertDatabaseEmpty('audit_logs');

        $this->patchJson($url, ['reason' => 'Verified', 'role' => 'unrecognized'])->assertNoContent();
        $this->patchJson($url, ['reason' => 'Retry'])->assertConflict();

        $this->assertDatabaseHas('program_members', ['id' => $id, 'status' => 'approved', 'joined_at' => null]);
        $this->assertDatabaseHas('users', ['id' => $member->id, 'role' => User::MEMBER, 'status' => 'inactive']);
        $this->assertDatabaseCount('audit_logs', 1);
        $audit = DB::table('audit_logs')->first();
        $this->assertEquals($admin->id, $audit->actor_id);
        $this->assertEquals($id, $audit->entity_id);
        $this->assertSame('program_member.approved', $audit->action);
        $this->assertSame('Verified', $audit->reason);
        $this->assertSame(['status' => 'invited'], json_decode($audit->before_json, true, flags: JSON_THROW_ON_ERROR));
        $this->assertSame(['status' => 'approved'], json_decode($audit->after_json, true, flags: JSON_THROW_ON_ERROR));
    }

    public function test_approval_is_rolled_back_if_the_audit_cannot_be_saved(): void
    {
        $admin = User::factory()->create(['role' => User::OPERATIONAL_ADMIN, 'status' => 'active']);
        $id = $this->enroll(User::factory()->create());
        $this->rejectDatabaseInsert('reject_audit_insert', 'audit_logs');

        $this->actingAs($admin)->patchJson('/api/admin/program-members/'.$this->publicMembershipId($id).'/approval', ['reason' => 'Verified'])
            ->assertServerError();

        $this->assertDatabaseHas('program_members', ['id' => $id, 'status' => 'invited']);
        $this->assertDatabaseEmpty('audit_logs');
    }

    private function enroll(User $user, string $status = 'invited'): int
    {
        $programId = DB::table('programs')->insertGetId([
            'name' => 'Haiping 90 Days',
            'timezone' => 'Asia/Jakarta',
        ]);

        return DB::table('program_members')->insertGetId([
            'user_id' => $user->id,
            'program_id' => $programId,
            'start_date' => '2026-11-27',
            'end_date' => '2027-02-24',
            'status' => $status,
        ]);
    }

    private function publicMembershipId(int $id): string
    {
        return DB::table('program_members')->where('id', $id)->value('public_id');
    }
}
