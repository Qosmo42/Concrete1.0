<?php

namespace Tests\Feature;

use App\Enums\CompetitionStatus;
use App\Enums\RegistrationType;
use App\Models\Competition;
use App\Models\Event;
use App\Models\User;
use App\Services\RegistrationAvailability;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class UnlimitedCapacityPolicyTest extends TestCase
{
    use RefreshDatabase;

    public function test_admin_cannot_store_finite_capacity_for_a_protected_edition(): void
    {
        $admin = User::factory()->admin()->withTwoFactor()->create(['email_verified_at' => now()]);
        $event = Event::factory()->create(['year' => 2027]);
        $competition = Competition::factory()->create([
            'event_id' => $event->id,
            'name' => 'PLAITHON',
            'slug' => 'plaithon-2027',
            'quota_policy' => 'unlimited',
            'quota' => null,
        ]);

        $this->actingAs($admin)
            ->patch(route('admin.competitions.update', $competition), [
                'event_id' => $event->id,
                'name' => 'PLAITHON',
                'slug' => 'plaithon-2027',
                'quota_policy' => 'finite',
                'quota' => 20,
            ])
            ->assertStatus(422);

        $this->assertSame('unlimited', $competition->fresh()->quota_policy);
        $this->assertNull($competition->fresh()->quota);
    }

    public function test_a_future_edition_can_still_be_configured_as_finite_through_the_controlled_workflow(): void
    {
        $admin = User::factory()->admin()->withTwoFactor()->create(['email_verified_at' => now()]);
        $event = Event::factory()->create(['year' => 2028]);
        $competition = Competition::factory()->create([
            'event_id' => $event->id,
            'name' => 'PLAITHON',
            'slug' => 'plaithon-2028',
            'quota_policy' => 'unconfigured',
            'quota' => null,
        ]);

        $this->actingAs($admin)
            ->patch(route('admin.competitions.update', $competition), [
                'event_id' => $event->id,
                'name' => 'PLAITHON',
                'slug' => 'plaithon-2028',
                'quota_policy' => 'finite',
                'quota' => 20,
            ])
            ->assertRedirect();

        $this->assertSame('finite', $competition->fresh()->quota_policy);
        $this->assertSame(20, $competition->fresh()->quota);
    }

    public function test_finite_capacity_stays_fail_closed_in_registration_availability(): void
    {
        $event = Event::factory()->published()->create([
            'year' => 2027,
            'published_at' => now()->subMinute(),
            'registration_privacy_approved' => true,
        ]);
        $competition = Competition::factory()->create([
            'event_id' => $event->id,
            'status' => CompetitionStatus::Published,
            'registration_type' => RegistrationType::Team,
            'registration_fee_idr' => 0,
            'quota_policy' => 'finite',
            'quota' => 20,
            'team_size_configured' => true,
            'minimum_members_configured' => true,
            'eligibility_configured' => true,
            'eligible_school_levels' => ['sma', 'smk', 'ma', 'sederajat'],
            'duplicate_registration_policy' => 'multiple_per_account_per_competition',
            'registration_requirements_confirmed' => true,
            'registration_enabled' => true,
            'registration_opens_at' => now()->subHour(),
            'registration_closes_at' => now()->addDay(),
        ]);

        $availability = app(RegistrationAvailability::class)->forCompetition($competition);

        $this->assertFalse($availability['available']);
        $this->assertStringContainsString('kapasitas terbatas', (string) $availability['reason']);
    }
}
