<?php

namespace App\Http\Middleware;

use App\Models\AccountRegistrationSetting;
use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\RateLimiter;
use Symfony\Component\HttpKernel\Exception\TooManyRequestsHttpException;

class ThrottleSensitiveForms
{
    public function handle(Request $request, Closure $next): mixed
    {
        if ($request->is('register') && ! AccountRegistrationSetting::isOpen()) {
            abort(404);
        }
        if ($request->isMethod('POST')) {
            [$name, $limit, $seconds] = match (trim($request->path(), '/')) {
                'register' => ['account-registration', 5, 60],
                'forgot-password' => ['password-forgot', 3, 900],
                'email/verification-notification' => ['verification-resend', 3, 300],
                default => [null, 0, 0],
            };
            if ($name !== null) {
                $identity = $name === 'verification-resend' && $request->user() !== null
                    ? 'user:'.$request->user()->id
                    : 'ip:'.$request->ip();
                $key = $name.':'.$identity;
                if (RateLimiter::tooManyAttempts($key, $limit)) {
                    throw new TooManyRequestsHttpException(RateLimiter::availableIn($key), 'Terlalu banyak percobaan. Coba lagi sebentar.');
                }
                RateLimiter::hit($key, $seconds);
            }
        }

        return $next($request);
    }
}
