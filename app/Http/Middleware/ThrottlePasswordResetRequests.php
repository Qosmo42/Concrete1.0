<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\RateLimiter;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpKernel\Exception\TooManyRequestsHttpException;

class ThrottlePasswordResetRequests
{
    /**
     * @param  Closure(Request): Response  $next
     */
    public function handle(Request $request, Closure $next): Response
    {
        if (in_array($request->route()?->getName(), ['password.email', 'password.update'], true)) {
            $email = $request->input('email');

            if (is_string($email)) {
                $request->merge(['email' => mb_strtolower(trim($email))]);
            }
        }

        $limit = match ($request->route()?->getName()) {
            'password.email' => 5,
            'password.update' => 10,
            default => null,
        };

        if ($limit !== null) {
            $email = mb_strtolower((string) $request->input('email'));
            $key = 'password-reset:'.$request->route()->getName().':'.$request->ip().':'.hash('sha256', $email);

            if (RateLimiter::tooManyAttempts($key, $limit)) {
                throw new TooManyRequestsHttpException(RateLimiter::availableIn($key));
            }

            RateLimiter::hit($key, 60);
        }

        return $next($request);
    }
}
