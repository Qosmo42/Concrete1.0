<?php

namespace Tests\Feature\Api;

use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Route;

class HaiEndpointRoleMatrixTest extends HaiApiTestCase
{
    public function test_every_protected_route_denies_guest_and_opposite_role_before_payload_processing(): void
    {
        $member = $this->member();
        $admin = $this->admin();
        $count = 0;
        foreach (Route::getRoutes() as $route) {
            if (! str_starts_with($route->uri(), 'api/') || ! in_array('auth:web', $route->gatherMiddleware(), true)) {
                continue;
            }
            $path = '/'.preg_replace_callback('/\{([^}]+)\}/', fn ($match) => match ($match[1]) {
                'kind' => 'weights', 'type' => 'program_terms', default => $member->public_id,
            }, $route->uri());
            $method = $route->methods()[0];
            Auth::guard('web')->logout();
            $this->json($method, $path)->assertUnauthorized();
            $middleware = $route->gatherMiddleware();
            if (in_array('can:manage-program-members', $middleware, true)) {
                $this->actingAs($member->user)->json($method, $path)->assertForbidden();
            } elseif (in_array('can:access-member', $middleware, true) || in_array('can:access-own-privacy', $middleware, true)) {
                $this->actingAs($admin)->json($method, $path)->assertForbidden();
            }
            $count++;
        }
        $this->assertGreaterThanOrEqual(95, $count);
    }
}
