<?php

use App\Http\Middleware\RequireFreshSessionLogin;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Request;
use Illuminate\Session\DatabaseSessionHandler;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;

uses(RefreshDatabase::class);

it('expires the shared authenticated session after more than ten minutes of inactivity', function (): void {
    expect(config('session.lifetime'))->toBe(10);

    $handler = new DatabaseSessionHandler(DB::connection(), 'sessions', config('session.lifetime'));
    $handler->write('synthetic-session-id', 'synthetic-authenticated-payload');

    expect($handler->read('synthetic-session-id'))->toBe('synthetic-authenticated-payload');

    $this->travel(10)->minutes();
    expect($handler->read('synthetic-session-id'))->toBe('synthetic-authenticated-payload');

    $this->travel(1)->seconds();
    expect($handler->read('synthetic-session-id'))->toBe('');
});

it('resets the inactivity window when the session is used', function (): void {
    $handler = new DatabaseSessionHandler(DB::connection(), 'sessions', config('session.lifetime'));
    $handler->write('active-synthetic-session', 'synthetic-authenticated-payload');

    $this->travel(9)->minutes();
    expect($handler->read('active-synthetic-session'))->toBe('synthetic-authenticated-payload');
    $handler->write('active-synthetic-session', 'synthetic-authenticated-payload');

    $this->travel(9)->minutes();
    expect($handler->read('active-synthetic-session'))->toBe('synthetic-authenticated-payload');

    $this->travel(2)->minutes();
    expect($handler->read('active-synthetic-session'))->toBe('');
});

it('does not create a persistent remember login for a participant', function (): void {
    $user = User::factory()->create();

    $response = $this->post(route('login.store'), [
        'email' => $user->email,
        'password' => 'password',
        'remember' => true,
    ]);

    $response->assertRedirect(route('filament.participant.pages.participant-dashboard', absolute: false));
    $this->assertAuthenticatedAs($user);
    $response->assertCookieMissing(Auth::guard('web')->getRecallerName());
});

it('does not carry remember login into the admin two factor challenge', function (): void {
    $admin = User::factory()->admin()->withTwoFactor()->create();

    $this->post(route('login.store'), [
        'email' => $admin->email,
        'password' => 'password',
        'remember' => true,
    ])->assertRedirect(route('two-factor.login'))
        ->assertSessionHas('login.remember', false);
});

it('rejects a legacy remember cookie instead of silently restoring an expired session', function (): void {
    $user = User::factory()->create();
    $request = Request::create('/dashboard');
    $session = app('session')->driver();
    $session->start();
    $session->put('stale-session-marker', true);
    $request->setLaravelSession($session);
    $request->setUserResolver(fn () => $user);

    Auth::shouldReceive('viaRemember')->once()->andReturn(true);
    Auth::shouldReceive('logout')->once();

    $response = app(RequireFreshSessionLogin::class)->handle($request, fn () => response('guest'));

    expect($response->getContent())->toBe('guest')
        ->and($session->has('stale-session-marker'))->toBeFalse();
});
