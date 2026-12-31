<?php

namespace App\Filament\Resources\OnboardingSubmissionResource\Pages;

use App\Filament\Resources\OnboardingSubmissionResource;
use Filament\Resources\Pages\ViewRecord;

class ViewOnboardingSubmission extends ViewRecord
{
    protected static string $resource = OnboardingSubmissionResource::class;

    protected function getHeaderActions(): array
    {
        return [
            OnboardingSubmissionResource::makeApproveAction(),
            OnboardingSubmissionResource::makeRejectAction(),
        ];
    }
}
