<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;

class RequireEnrollmentReady
{
    public function handle(Request $request, Closure $next)
    {
        $member = $request->user()->accessibleMembership($request->route('membership'));
        if ($member->self_registered_at !== null && $member->joined_at === null
            && ! $request->is('api/member/programs/*/agreements', 'api/member/programs/*/agreements/*')) {
            abort(403);
        }

        return $next($request);
    }
}
