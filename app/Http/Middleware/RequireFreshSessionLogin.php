<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Symfony\Component\HttpFoundation\Response;

class RequireFreshSessionLogin
{
    public function handle(Request $request, Closure $next): Response
    {
        // A remembered login would silently restore an expired session.
        if ($request->user() !== null && Auth::viaRemember()) {
            Auth::logout();
            $request->session()->invalidate();
            $request->session()->regenerateToken();
        }

        if ($request->isMethod('post') && $request->is('login')) {
            $request->merge(['remember' => false]);
        }

        if ($request->session()->has('login.remember')) {
            $request->session()->put('login.remember', false);
        }

        return $next($request);
    }
}
