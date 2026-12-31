<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\OnboardingSubmission;
use App\Support\Bee2BixConstants;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rule;

class OnboardingSubmissionController extends Controller
{
    public function store(Request $request): JsonResponse
    {
        $validator = Validator::make($request->all(), [
            'businessName' => ['required', 'string', 'min:2', 'max:120'],
            'ownerName' => ['required', 'string', 'min:2', 'max:80'],
            'personalContact' => ['required', 'string', 'min:9', 'max:20'],
            'personalEmail' => ['required', 'email', 'max:120'],
            'industryType' => ['required', 'string', Rule::in(Bee2BixConstants::INDUSTRY_TYPES)],
            'customIndustry' => [
                Rule::requiredIf(fn () => $request->input('industryType') === Bee2BixConstants::OTHER_INDUSTRY_OPTION),
                'nullable',
                'string',
                'min:2',
                'max:80',
            ],
            'locationAddress' => ['required', 'string', 'min:5', 'max:250'],
            'businessContact' => ['required', 'string', 'min:9', 'max:20'],
            'businessEmail' => ['required', 'email', 'max:120'],
            'selectedPlan' => ['nullable', 'string', 'max:40'],
            'businessLogo' => [
                'nullable',
                'file',
                'max:1023',
                'mimetypes:image/png,image/jpeg,image/webp,image/svg+xml',
            ],
        ], [
            'businessLogo.max' => 'Business logo must be smaller than 1 MB.',
            'businessLogo.mimetypes' => 'Business logo must be a PNG, JPG, WEBP, or SVG image.',
        ]);

        if ($validator->fails()) {
            $fieldErrors = [];
            foreach ($validator->errors()->toArray() as $field => $messages) {
                $fieldErrors[$field] = $messages[0] ?? 'Invalid value.';
            }

            return response()->json([
                'ok' => false,
                'message' => 'Please review the highlighted fields and try again.',
                'fieldErrors' => $fieldErrors,
            ], 422);
        }

        $validated = $validator->validated();

        $logoPath = null;
        $logoSummary = null;

        if ($request->hasFile('businessLogo') && $request->file('businessLogo')->isValid()) {
            $file = $request->file('businessLogo');
            $storedPath = $file->store('onboarding-logos', \App\Support\MediaStorage::disk());

            if (is_string($storedPath) && $storedPath !== '') {
                $logoPath = $storedPath;
                $logoSummary = [
                    'name' => $file->getClientOriginalName(),
                    'size' => $file->getSize(),
                    'type' => $file->getMimeType(),
                    'url' => \App\Support\MediaStorage::url($logoPath),
                ];
            } else {
                \Illuminate\Support\Facades\Log::error('Onboarding logo upload failed', [
                    'disk' => \App\Support\MediaStorage::disk(),
                    'filename' => $file->getClientOriginalName(),
                    'mime' => $file->getMimeType(),
                ]);
            }
        }

        $submission = OnboardingSubmission::create([
            'business_name' => trim($validated['businessName']),
            'owner_name' => trim($validated['ownerName']),
            'personal_contact' => trim($validated['personalContact']),
            'personal_email' => strtolower(trim($validated['personalEmail'])),
            'business_logo' => $logoPath,
            'industry_type' => trim($validated['industryType']),
            'custom_industry' => $validated['industryType'] === Bee2BixConstants::OTHER_INDUSTRY_OPTION
                ? trim((string) ($validated['customIndustry'] ?? ''))
                : null,
            'location_address' => trim($validated['locationAddress']),
            'business_contact' => trim($validated['businessContact']),
            'business_email' => strtolower(trim($validated['businessEmail'])),
            'selected_plan' => filled($validated['selectedPlan'] ?? null)
                ? trim((string) $validated['selectedPlan'])
                : null,
            'status' => OnboardingSubmission::STATUS_PENDING,
        ]);

        return response()->json([
            'ok' => true,
            'referenceId' => $submission->reference_id,
            'message' => 'Your B2B platform request has been received! Our Bee2Bix onboarding team will review your details and contact you shortly.',
            'summary' => [
                'businessName' => $submission->business_name,
                'ownerName' => $submission->owner_name,
                'personalContact' => $submission->personal_contact,
                'personalEmail' => $submission->personal_email,
                'industry' => $submission->resolved_industry,
                'locationAddress' => $submission->location_address,
                'businessContact' => $submission->business_contact,
                'businessEmail' => $submission->business_email,
                'selectedPlan' => $submission->selected_plan ?: null,
                'logo' => $logoSummary,
            ],
        ], 201);
    }
}
