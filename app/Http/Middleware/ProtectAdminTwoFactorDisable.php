<?php

namespace App\Http\Middleware;

use App\Enums\UserRole;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class ProtectAdminTwoFactorDisable
{
    /**
     * @param  Closure(Request): Response  $next
     */
    public function handle(Request $request, Closure $next): Response
    {
        if (
            $request->routeIs('two-factor.disable')
            && UserRole::tryFrom((string) $request->user()?->getRawOriginal('role')) === UserRole::Admin
        ) {
            abort(403, 'Administrator two-factor authentication cannot be disabled.');
        }

        return $next($request);
    }
}
