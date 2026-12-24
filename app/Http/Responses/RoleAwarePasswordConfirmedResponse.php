<?php

namespace App\Http\Responses;

use App\Support\AuthenticatedDestination;
use Illuminate\Http\JsonResponse;
use Laravel\Fortify\Contracts\PasswordConfirmedResponse;
use Symfony\Component\HttpFoundation\Response;

class RoleAwarePasswordConfirmedResponse implements PasswordConfirmedResponse
{
    public function toResponse($request): Response
    {
        return $request->wantsJson()
            ? new JsonResponse('', 201)
            : AuthenticatedDestination::redirect($request);
    }
}
