<?php

namespace Database\Factories;

use App\Models\CompetitionRequirement;
use App\Models\Registration;
use App\Models\RegistrationDocument;
use Illuminate\Database\Eloquent\Factories\Factory;

/** @extends Factory<RegistrationDocument> */
class RegistrationDocumentFactory extends Factory
{
    protected $model = RegistrationDocument::class;

    public function definition(): array
    {
        return [
            'registration_id' => Registration::factory(),
            'competition_id' => function (array $attributes): int {
                return (int) Registration::query()->findOrFail((int) $attributes['registration_id'])->competition_id;
            },
            'competition_requirement_id' => function (array $attributes): int {
                return CompetitionRequirement::query()->firstOrCreate(
                    ['competition_id' => $attributes['competition_id'], 'name' => 'Test document requirement'],
                    ['description' => null, 'type' => 'document', 'applies_to' => 'registration', 'is_required' => true],
                )->id;
            },
            'registration_member_id' => null,
            'disk' => 'participant-private',
            'file_path' => fake()->unique()->uuid().'/document.pdf',
            'original_filename' => 'document.pdf',
            'mime_type' => 'application/pdf',
            'file_size' => 1024,
            // Factories model a synthetic file whose test setup explicitly treats it as scanner-cleared.
            'security_status' => 'clean',
            'upload_status' => 'uploaded',
            'review_status' => 'pending',
        ];
    }
}
