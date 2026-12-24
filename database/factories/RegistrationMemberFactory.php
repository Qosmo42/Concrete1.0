<?php

namespace Database\Factories;

use App\Enums\MemberRole;
use App\Enums\SchoolLevel;
use App\Models\Registration;
use App\Models\RegistrationMember;
use Illuminate\Database\Eloquent\Factories\Factory;

/** @extends Factory<RegistrationMember> */
class RegistrationMemberFactory extends Factory
{
    protected $model = RegistrationMember::class;

    public function definition(): array
    {
        return [
            'registration_id' => Registration::factory(),
            'full_name' => fake()->name(),
            'school_name' => null,
            'school_level' => null,
            'member_role' => MemberRole::Member,
            'sort_order' => fake()->unique()->numberBetween(1, 30000),
        ];
    }

    public function leader(): static
    {
        return $this->state(fn (array $attributes) => [
            'member_role' => MemberRole::Leader,
        ]);
    }

    public function atSchoolLevel(SchoolLevel $level): static
    {
        return $this->state(fn (array $attributes) => [
            'school_level' => $level,
        ]);
    }
}
