<?php

namespace App\Http\Responses;

use App\Support\AuthenticatedDestination;
use Laravel\Fortify\Http\Responses\RedirectAsIntended;
use Symfony\Component\HttpFoundation\Response;

class RoleAwareRedirectAsIntended extends RedirectAsIntended
{
    public function toResponse($request): Response
    {
        return AuthenticatedDestination::redirect($request);
    }
}
