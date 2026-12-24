<?php

namespace App\Http\Responses;

use App\Support\AuthenticatedDestination;
use Illuminate\Http\JsonResponse;
use Laravel\Fortify\Contracts\VerifyEmailResponse;
use Symfony\Component\HttpFoundation\Response;

class RoleAwareVerifyEmailResponse implements VerifyEmailResponse
{
    public function toResponse($request): Response
    {
        return $request->wantsJson()
            ? new JsonResponse('', 204)
            : AuthenticatedDestination::redirect($request, verified: true);
    }
}
