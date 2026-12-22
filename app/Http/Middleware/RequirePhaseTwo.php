<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class RequirePhaseTwo
{
    public function handle(Request $request, Closure $next, string $domain): Response
    {
        abort_unless(($domain === 'notifications' || config('hai_phase2.pic_approved') === true)
            && config("hai_phase2.{$domain}_enabled") === true, 503);

        $response = $next($request);
        $response->headers->set('Cache-Control', 'no-store');

        return $response;
    }
}
