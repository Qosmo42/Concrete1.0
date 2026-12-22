<?php

namespace Tests\Feature\Api;

use App\Models\User;
use App\Support\InAppNotification;
use Database\Seeders\PhaseTwoDemoSeeder;
use Illuminate\Foundation\Http\Middleware\PreventRequestForgery;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpKernel\Exception\HttpException;

class HaiPhaseTwoSecurityTest extends HaiPhaseTwoTestCase
{
    public function test_all_phase_two_routes_require_authentication_and_exact_role(): void
    {
        $member = $this->fundedMember();
        $uuid = $member->public_id;
        $memberBase = '/api/member/programs/'.$uuid;
        $memberRoutes = [['GET', '/rewards'], ['GET', '/reward-claims'], ['POST', '/reward-claims'],
            ['GET', '/reward-claims/'.$uuid], ['POST', '/reward-claims/'.$uuid.'/cancellation'],
            ['GET', '/vouchers'], ['GET', '/vouchers/'.$uuid], ['POST', '/referral-code'],
            ['GET', '/referrals'], ['GET', '/referrals/'.$uuid], ['POST', '/referrals'],
            ['GET', '/notifications'], ['PATCH', '/notifications/'.$uuid], ['GET', '/notification-preferences'],
            ['PATCH', '/notification-preferences']];
        $adminRoutes = [['GET', '/rewards'], ['POST', '/rewards'], ['GET', '/rewards/'.$uuid],
            ['PUT', '/rewards/'.$uuid], ['DELETE', '/rewards/'.$uuid], ['GET', '/reward-claims'],
            ['GET', '/reward-claims/'.$uuid], ['POST', '/reward-claims/'.$uuid.'/transitions'],
            ['GET', '/vouchers'], ['GET', '/vouchers/'.$uuid], ['POST', '/vouchers/'.$uuid.'/verification'],
            ['GET', '/referrals'], ['GET', '/referrals/'.$uuid], ['POST', '/referrals/'.$uuid.'/review']];
        foreach ($memberRoutes as [$method, $path]) {
            $this->json($method, $memberBase.$path)->assertUnauthorized();
        }
        foreach ($adminRoutes as [$method, $path]) {
            $this->json($method, '/api/admin'.$path)->assertUnauthorized();
        }
        $this->actingAs($member->user);
        foreach ($adminRoutes as [$method, $path]) {
            $this->json($method, '/api/admin'.$path)->assertForbidden();
        }
        $this->actingAs($this->admin());
        foreach ($memberRoutes as [$method, $path]) {
            $this->json($method, $memberBase.$path)->assertForbidden();
        }
        $this->actingAs(User::factory()->create(['role' => User::OPERATIONAL_ADMIN, 'status' => 'inactive']));
        foreach ($adminRoutes as [$method, $path]) {
            $this->json($method, '/api/admin'.$path)->assertForbidden();
        }
    }

    public function test_write_rate_limiter_and_uuid_path_rejection(): void
    {
        $member = $this->fundedMember();
        $this->actingAs($member->user);
        $url = '/api/member/programs/'.$member->public_id;
        foreach (range(1, 20) as $attempt) {
            $this->postJson($url.'/referral-code')->assertOk();
        }
        $this->postJson($url.'/referral-code')->assertTooManyRequests()->assertHeader('Retry-After');
        foreach (['1', 'invalid', strtoupper($member->public_id), '00000000-0000-7000-8000-000000000000'] as $id) {
            $this->getJson($url.'/reward-claims/'.$id)->assertNotFound();
            $this->getJson($url.'/vouchers/'.$id)->assertNotFound();
            $this->getJson($url.'/referrals/'.$id)->assertNotFound();
            $this->patchJson($url.'/notifications/'.$id, ['read' => true])->assertNotFound();
        }
    }

    public function test_demo_seeder_keeps_rewards_inactive_and_does_not_enable_flags(): void
    {
        config(['hai_phase2.pic_approved' => false]);
        if (DB::getDriverName() === 'mysql') {
            $this->expectException(\RuntimeException::class);
            $this->expectExceptionMessage('Phase 2 demo data requires every SQL connection to use SQLite memory.');
        }
        $this->seed(PhaseTwoDemoSeeder::class);
        $this->assertDatabaseCount('rewards', 3);
        $this->assertSame(0, DB::table('rewards')->where('is_active', true)->count());
        $this->assertFalse(config('hai_phase2.pic_approved'));
        $this->assertSame(100, (int) DB::table('point_transactions')->sum('points_delta'));
    }

    public function test_demo_seeder_rejects_persisted_configuration_before_any_writes(): void
    {
        config(['database.connections.mysql.driver' => 'mysql', 'database.connections.mysql.database' => 'not-disposable']);
        try {
            (new PhaseTwoDemoSeeder)->run();
            $this->fail('Demo seeding must reject non-memory connections.');
        } catch (\RuntimeException $exception) {
            $this->assertSame('Phase 2 demo data requires every SQL connection to use SQLite memory.', $exception->getMessage());
        }
        $this->assertDatabaseCount('programs', 0);
        $this->assertDatabaseCount('users', 0);
        $this->assertDatabaseCount('rewards', 0);
    }

    public function test_notification_payload_rejects_private_fields_before_storage(): void
    {
        $member = $this->fundedMember();
        try {
            InAppNotification::send($member->id, 'mission_status', 'private', ['weight_kg' => '70']);
            $this->fail('Sensitive notification payload must be rejected.');
        } catch (HttpException $exception) {
            $this->assertSame(500, $exception->getStatusCode());
        }
        $this->assertDatabaseCount('notifications', 0);
    }

    public function test_phase_two_mutations_preserve_browser_csrf_protection(): void
    {
        $member = $this->fundedMember();
        $this->actingAs($member->user);
        $this->app->bind(PreventRequestForgery::class,
            fn ($app) => new class($app, $app['encrypter']) extends PreventRequestForgery
            {
                protected function runningUnitTests(): bool
                {
                    return false;
                }
            });
        $url = '/api/member/programs/'.$member->public_id.'/referral-code';
        $this->postJson($url)->assertStatus(419);
        $this->withSession(['_token' => 'phase-two-token'])->postJson($url, [], ['X-CSRF-TOKEN' => 'phase-two-token'])->assertOk();
    }
}
