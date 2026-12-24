<?php

namespace App\Http\Responses;

use App\Support\AuthenticatedDestination;
use Illuminate\Http\JsonResponse;
use Laravel\Fortify\Contracts\TwoFactorLoginResponse;
use Symfony\Component\HttpFoundation\Response;

class RoleAwareTwoFactorLoginResponse implements TwoFactorLoginResponse
{
    public function toResponse($request): Response
    {
        return $request->wantsJson()
            ? new JsonResponse('', 204)
            : AuthenticatedDestination::redirect($request);
    }
}
