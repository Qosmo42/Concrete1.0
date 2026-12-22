<?php

namespace App\Support;

use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpKernel\Exception\ConflictHttpException;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Throwable;

final class ApiErrorResponse
{
    public static function sanitize(Response $response, Throwable $exception, Request $request): Response
    {
        $status = $response->getStatusCode();

        if ($status < 400 || ! $request->is('api', 'api/*')) {
            return $response;
        }

        $headers = [
            'Cache-Control' => 'no-store',
            'X-Content-Type-Options' => 'nosniff',
        ];
        if ($status === 422 && $exception instanceof ValidationException) {
            $response->headers->add($headers);

            return $response;
        }

        foreach (['Allow', 'Retry-After', 'X-RateLimit-Limit', 'X-RateLimit-Remaining', 'WWW-Authenticate'] as $name) {
            if ($response->headers->has($name)) {
                $headers[$name] = $response->headers->all($name);
            }
        }

        $message = match ($status) {
            419 => 'CSRF token mismatch.',
            409 => in_array($exception::class, [HttpException::class, ConflictHttpException::class], true)
                ? ($exception->getMessage() ?: 'Conflict.') : 'Conflict.',
            default => (Response::$statusTexts[$status] ?? 'Request failed').'.',
        };

        return response()->json(['message' => $message], $status, $headers);
    }
}
