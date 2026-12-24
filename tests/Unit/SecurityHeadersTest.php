<?php

use App\Http\Middleware\AddSecurityHeaders;
use Illuminate\Http\Request;

it('adds baseline browser security headers', function (): void {
    $request = Request::create('http://localhost/test');
    $response = (new AddSecurityHeaders)->handle($request, fn () => response('ok'));

    expect($response->headers->get('X-Content-Type-Options'))->toBe('nosniff')
        ->and($response->headers->get('X-Frame-Options'))->toBe('DENY')
        ->and($response->headers->get('Referrer-Policy'))->toBe('strict-origin-when-cross-origin')
        ->and($response->headers->get('Permissions-Policy'))->toBe('camera=(), microphone=(), geolocation=()')
        ->and($response->headers->has('Strict-Transport-Security'))->toBeFalse();
});

it('adds HSTS only for secure production requests', function (): void {
    app()->detectEnvironment(fn (): string => 'production');
    $request = Request::create('https://collectiva.example/test', 'GET', [], [], [], ['HTTPS' => 'on']);
    $response = (new AddSecurityHeaders)->handle($request, fn () => response('ok'));

    expect($response->headers->get('Strict-Transport-Security'))->toBe('max-age=31536000');
});
