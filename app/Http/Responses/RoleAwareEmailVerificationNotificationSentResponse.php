<?php

namespace App\Http\Responses;

use Illuminate\Http\JsonResponse;
use Laravel\Fortify\Contracts\EmailVerificationNotificationSentResponse;
use Laravel\Fortify\Fortify;
use Symfony\Component\HttpFoundation\Response;

class RoleAwareEmailVerificationNotificationSentResponse implements EmailVerificationNotificationSentResponse
{
    public function toResponse($request): Response
    {
        return $request->wantsJson()
            ? new JsonResponse('', 202)
            : to_route('verification.notice')->with('status', Fortify::VERIFICATION_LINK_SENT);
    }
}
