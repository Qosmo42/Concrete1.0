<?php

namespace App\Http\Responses;

use App\Support\AuthenticatedDestination;
use Illuminate\Http\JsonResponse;
use Laravel\Fortify\Contracts\RegisterResponse;
use Symfony\Component\HttpFoundation\Response;

class RoleAwareRegisterResponse implements RegisterResponse
{
    public function toResponse($request): Response
    {
        return $request->wantsJson()
            ? new JsonResponse('', 201)
            : AuthenticatedDestination::redirect($request);
    }
}
