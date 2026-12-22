<?php

namespace App\Http\Middleware;

use App\Support\MemberConsent;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class RequireMemberConsent
{
    public function handle(Request $request, Closure $next, string $type): Response
    {
        $policy = MemberConsent::policy($type);
        abort_unless(MemberConsent::accepted($request->user(), $type, $policy['version']), 403, 'Consent is required.');

        return $next($request);
    }
}
