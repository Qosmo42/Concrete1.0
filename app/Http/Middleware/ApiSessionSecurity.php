<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;

class ApiSessionSecurity
{
    public function handle(Request $request, Closure $next)
    {
        if ($request->user() && ($request->session()->has('auth_version') || $request->session()->has(Auth::guard('web')->getName()))
            && ($request->user()->status === 'deleted' || $request->user()->deactivated_at !== null || $request->session()->get('auth_version') === null
                || (int) $request->session()->get('auth_version') !== (int) $request->user()->auth_version)) {
            Auth::guard('web')->logout();
            $request->session()->invalidate();
            $request->session()->regenerateToken();
            abort(401);
        }
        $response = $next($request);
        $response->headers->set('Cache-Control', 'private, no-store');
        $response->headers->set('X-Content-Type-Options', 'nosniff');

        return $response;
    }
}
