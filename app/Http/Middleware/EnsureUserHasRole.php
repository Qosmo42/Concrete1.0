<?php

namespace App\Http\Middleware;

use App\Enums\UserRole;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class EnsureUserHasRole
{
    /**
     * @param  Closure(Request): Response  $next
     */
    public function handle(Request $request, Closure $next, string $role): Response
    {
        $user = $request->user();
        $requiredRole = UserRole::tryFrom($role);
        $actualRole = $user === null ? null : UserRole::tryFrom((string) $user->getRawOriginal('role'));

        abort_unless($requiredRole !== null && $actualRole === $requiredRole, 403);

        return $next($request);
    }
}
