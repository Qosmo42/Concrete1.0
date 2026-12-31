<?php

namespace App\Filament\Resources\OnboardingSubmissionResource\Pages;

use App\Filament\Resources\OnboardingSubmissionResource;
use Filament\Resources\Pages\ListRecords;

class ListOnboardingSubmissions extends ListRecords
{
    protected static string $resource = OnboardingSubmissionResource::class;

    public function getTitle(): string
    {
        return 'Onboarding Submissions';
    }

    public function getSubheading(): ?string
    {
        return 'Platform requests submitted via the Bee2Bix Marketing Website (/request-platform).';
    }
}
