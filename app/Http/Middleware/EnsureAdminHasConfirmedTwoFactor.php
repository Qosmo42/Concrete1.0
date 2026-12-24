<?php

namespace App\Http\Middleware;

use App\Enums\UserRole;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class EnsureAdminHasConfirmedTwoFactor
{
    /**
     * @param  Closure(Request): Response  $next
     */
    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();

        abort_unless(
            $user !== null
            && UserRole::tryFrom((string) $user->getRawOriginal('role')) === UserRole::Admin,
            403,
        );

        if (! $user->canAccessAdministration()) {
            return to_route('security.edit');
        }

        return $next($request);
    }
}
