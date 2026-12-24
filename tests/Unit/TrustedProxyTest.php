<?php

use Illuminate\Http\Middleware\TrustProxies;
use Illuminate\Http\Request;

it('uses forwarded client and HTTPS values only from the trusted loopback origin', function (): void {
    $trustedProxy = new class extends TrustProxies
    {
        protected $proxies = ['127.0.0.1'];

        protected $headers = Request::HEADER_X_FORWARDED_FOR
            | Request::HEADER_X_FORWARDED_PROTO
            | Request::HEADER_X_FORWARDED_PORT;
    };

    $request = Request::create('http://127.0.0.1/up', 'GET', [], [], [], [
        'REMOTE_ADDR' => '127.0.0.1',
        'HTTP_X_FORWARDED_FOR' => '198.51.100.24',
        'HTTP_X_FORWARDED_PROTO' => 'https',
        'HTTP_X_FORWARDED_PORT' => '443',
    ]);

    $trustedProxy->handle($request, fn (Request $request) => response()->json([
        'ip' => $request->ip(),
        'secure' => $request->isSecure(),
    ]));

    expect($request->ip())->toBe('198.51.100.24')
        ->and($request->isSecure())->toBeTrue();
});

it('ignores forwarded client and HTTPS values from an untrusted peer', function (): void {
    $trustedProxy = new class extends TrustProxies
    {
        protected $proxies = ['127.0.0.1'];

        protected $headers = Request::HEADER_X_FORWARDED_FOR
            | Request::HEADER_X_FORWARDED_PROTO
            | Request::HEADER_X_FORWARDED_PORT;
    };

    $request = Request::create('http://192.0.2.15/up', 'GET', [], [], [], [
        'REMOTE_ADDR' => '192.0.2.15',
        'HTTP_X_FORWARDED_FOR' => '198.51.100.24',
        'HTTP_X_FORWARDED_PROTO' => 'https',
        'HTTP_X_FORWARDED_PORT' => '443',
    ]);

    $trustedProxy->handle($request, fn (Request $request) => response()->json([
        'ip' => $request->ip(),
        'secure' => $request->isSecure(),
    ]));

    expect($request->ip())->toBe('192.0.2.15')
        ->and($request->isSecure())->toBeFalse();
});
