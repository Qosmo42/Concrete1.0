<?php

namespace App\Http\Controllers\Participant;

use App\Models\ParticipantConsent;
use App\Models\TermsAcceptance;
use App\Support\ApplicableLegalDocuments;
use App\Support\AuthenticatedDestination;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;
use Symfony\Component\HttpFoundation\Response as SymfonyResponse;

class LegalAcceptanceController
{
    public function show(Request $request, ApplicableLegalDocuments $documents): Response|SymfonyResponse
    {
        $current = $documents->current();
        if ($current['privacy'] === null || $current['terms'] === null) {
            return response()->view('errors.legal-unavailable', [], 423);
        }
        $missing = $documents->missing($request->user());
        if (! $missing['privacy'] && ! $missing['terms']) {
            return AuthenticatedDestination::navigate($request, AuthenticatedDestination::pathFor($request->user()));
        }

        return Inertia::render('participant/LegalAcceptance', [
            'missing' => $missing,
            'versions' => [
                'privacy' => $current['privacy']->version,
                'terms' => $current['terms']->version,
            ],
            'documentIds' => [
                'privacy' => $current['privacy']->id,
                'terms' => $current['terms']->id,
            ],
        ]);
    }

    public function store(Request $request, ApplicableLegalDocuments $documents): SymfonyResponse
    {
        $user = $request->user();
        $current = $documents->current();
        if ($current['privacy'] === null || $current['terms'] === null) {
            return response()->view('errors.legal-unavailable', [], 423);
        }
        $missing = $documents->missing($user);
        if (! $missing['privacy'] && ! $missing['terms']) {
            return AuthenticatedDestination::navigate($request, AuthenticatedDestination::pathFor($request->user()));
        }

        Validator::make($request->all(), [
            'privacy_acknowledged' => [$missing['privacy'] ? 'accepted' : 'prohibited'],
            'terms_accepted' => [$missing['terms'] ? 'accepted' : 'prohibited'],
            'privacy_document_id' => $missing['privacy'] ? ['required', Rule::in([$current['privacy']->id])] : ['prohibited'],
            'terms_document_id' => $missing['terms'] ? ['required', Rule::in([$current['terms']->id])] : ['prohibited'],
        ])->validate();

        DB::transaction(function () use ($user, $missing, $current): void {
            if ($missing['privacy']) {
                ParticipantConsent::query()->insertOrIgnore([
                    'user_id' => $user->id,
                    'privacy_policy_version' => $current['privacy']->version,
                    'legal_document_version_id' => $current['privacy']->id,
                    'content_sha256' => hash('sha256', $current['privacy']->content),
                    'accepted_at' => now(),
                    'created_at' => now(),
                    'updated_at' => now(),
                ]);
            }
            if ($missing['terms']) {
                TermsAcceptance::query()->insertOrIgnore([
                    'user_id' => $user->id,
                    'terms_version' => $current['terms']->version,
                    'legal_document_version_id' => $current['terms']->id,
                    'content_sha256' => hash('sha256', $current['terms']->content),
                    'accepted_at' => now(),
                    'created_at' => now(),
                    'updated_at' => now(),
                ]);
            }
        });

        return AuthenticatedDestination::navigate($request, AuthenticatedDestination::pathFor($user));
    }
}
