<?php

namespace App\Http\Middleware;

use App\Enums\UserRole;
use App\Support\ApplicableLegalDocuments;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class EnsureCurrentLegalAcceptance
{
    public function __construct(private ApplicableLegalDocuments $documents) {}

    /** @param Closure(Request): Response $next */
    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();
        if ($user?->hasRole(UserRole::Participant)) {
            $current = $this->documents->current();
            if ($current['privacy'] === null || $current['terms'] === null) {
                return response()->view('errors.legal-unavailable', [], 423);
            }
            $missing = $this->documents->missing($user);
            if ($missing['privacy'] || $missing['terms']) {
                return redirect()->route('legal.acceptance.show');
            }
        }

        return $next($request);
    }
}
