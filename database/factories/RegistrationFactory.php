<?php

namespace Database\Factories;

use App\Enums\RegistrationStatus;
use App\Models\Competition;
use App\Models\Registration;
use App\Models\User;
use Illuminate\Database\Eloquent\Factories\Factory;

/** @extends Factory<Registration> */
class RegistrationFactory extends Factory
{
    protected $model = Registration::class;

    public function definition(): array
    {
        return [
            'competition_id' => Competition::factory(),
            'user_id' => User::factory(),
            'team_name' => null,
            'contact_email' => fake()->safeEmail(),
            'contact_phone' => null,
            'status' => RegistrationStatus::Draft,
            'submitted_at' => null,
            'reviewed_at' => null,
            'reviewed_by' => null,
            'review_notes' => null,
        ];
    }
}
