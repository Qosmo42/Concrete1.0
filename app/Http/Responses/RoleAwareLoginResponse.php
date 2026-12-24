<?php

namespace App\Http\Responses;

use App\Support\AuthenticatedDestination;
use Illuminate\Http\JsonResponse;
use Laravel\Fortify\Contracts\LoginResponse;
use Symfony\Component\HttpFoundation\Response;

class RoleAwareLoginResponse implements LoginResponse
{
    public function toResponse($request): Response
    {
        return $request->wantsJson()
            ? new JsonResponse(['two_factor' => false])
            : AuthenticatedDestination::redirect($request);
    }
}
