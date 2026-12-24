<?php

use App\Enums\RegistrationStatus;
use App\Models\Competition;
use App\Models\Registration;
use App\Models\RegistrationMember;
use App\Models\User;
use App\Services\RegistrationDuplicateIndicator;
use Illuminate\Foundation\Testing\RefreshDatabase;

uses(RefreshDatabase::class);

it('shows the existing cross-team duplicate indication on the Filament registration detail', function (): void {
    $admin = User::factory()->admin()->withTwoFactor()->create(['email_verified_at' => now()]);
    $competition = Competition::factory()->create();
    $first = Registration::factory()->create(['competition_id' => $competition->id, 'status' => RegistrationStatus::Submitted, 'submitted_at' => now()]);
    $second = Registration::factory()->create(['competition_id' => $competition->id, 'status' => RegistrationStatus::Submitted, 'submitted_at' => now()]);
    $firstMember = RegistrationMember::factory()->create(['registration_id' => $first->id, 'full_name' => 'Siswa Pertama', 'nisn' => '1234567890']);
    RegistrationMember::factory()->create(['registration_id' => $second->id, 'full_name' => 'Siswa Kedua', 'nisn' => '1234567890']);

    expect(app(RegistrationDuplicateIndicator::class)->hasPossibleDuplicate($firstMember, $competition->event_id))->toBeTrue();

    $this->actingAs($admin)
        ->get("/admin-v2/registrations/{$first->id}")
        ->assertOk()
        ->assertSee('Indikasi duplikasi siswa')
        ->assertSee('Siswa Pertama');
});
