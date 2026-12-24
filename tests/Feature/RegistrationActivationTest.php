<?php

use App\Enums\CompetitionStatus;
use App\Enums\RegistrationType;
use App\Enums\RequirementScope;
use App\Enums\RequirementType;
use App\Models\AccountRegistrationSetting;
use App\Models\AdminAudit;
use App\Models\Competition;
use App\Models\CompetitionRequirement;
use App\Models\Event;
use App\Models\User;
use App\Services\Documents\DocumentScanner;
use App\Services\RegistrationAvailability;
use Illuminate\Foundation\Testing\DatabaseTransactions;

uses(DatabaseTransactions::class);

function activationCompetition(Event $event): Competition
{
    $scanner = Mockery::mock(DocumentScanner::class);
    $scanner->shouldReceive('isAvailable')->andReturn(true);
    app()->instance(DocumentScanner::class, $scanner);

    $competition = Competition::factory()->create([
        'event_id' => $event->id,
        'status' => CompetitionStatus::Published,
        'registration_type' => RegistrationType::Team,
        'minimum_members' => 3,
        'maximum_members' => 3,
        'maximum_members_includes_leader' => true,
        'team_size_configured' => true,
        'minimum_members_configured' => true,
        'eligibility_configured' => true,
        'eligible_school_levels' => ['sma', 'smk', 'ma', 'sederajat'],
        'duplicate_registration_policy' => 'one_per_account_per_competition',
        'registration_requirements_confirmed' => true,
        'quota_policy' => 'unlimited',
        'quota' => null,
        'registration_fee_idr' => 0,
        'registration_opens_at' => now()->subDay(),
        'registration_closes_at' => now()->addDay(),
        'registration_enabled' => false,
    ]);

    CompetitionRequirement::factory()->create([
        'competition_id' => $competition->id,
        'name' => 'Surat Delegasi Sekolah',
        'description' => 'Satu PDF memuat surat dari setiap sekolah asal anggota tim.',
        'type' => RequirementType::Document,
        'applies_to' => RequirementScope::Registration,
        'is_required' => true,
        'allowed_mime_types' => ['application/pdf'],
        'maximum_file_size_kb' => 20480,
    ]);

    return $competition;
}

it('activates and deactivates competition registration independently of account opening', function (): void {
    $admin = User::factory()->admin()->withTwoFactor()->create(['email_verified_at' => now()]);
    $event = Event::factory()->published()->create(['year' => 2027, 'registration_privacy_approved' => false]);
    $competition = activationCompetition($event);

    AccountRegistrationSetting::setOpen($admin, false);
    expect(AccountRegistrationSetting::isOpen())->toBeFalse();
    $this->actingAs($admin)->post(route('admin.competitions.activate-registration', $competition))->assertRedirect();
    $this->assertTrue($competition->fresh()->registration_enabled);
    $this->assertDatabaseHas('admin_audits', ['action' => 'competition.registration_activated', 'subject_id' => $competition->id]);
    $this->post(route('admin.competitions.deactivate-registration', $competition))->assertRedirect();
    $this->assertFalse($competition->fresh()->registration_enabled);
    expect(AdminAudit::query()->where('action', 'competition.registration_deactivated')->count())->toBe(1);
});

it('requires administrator two-factor confirmation for competition activation', function (): void {
    $event = Event::factory()->published()->create(['year' => 2027]);
    $competition = activationCompetition($event);
    $admin = User::factory()->admin()->create(['email_verified_at' => now()]);
    $this->actingAs($admin)->post(route('admin.competitions.activate-registration', $competition))->assertRedirect(route('security.edit'));
    $this->assertFalse($competition->fresh()->registration_enabled);
});

it('denies competition activation while its registration configuration is incomplete', function (): void {
    $admin = User::factory()->admin()->withTwoFactor()->create(['email_verified_at' => now()]);
    $event = Event::factory()->published()->create(['year' => 2027, 'registration_privacy_approved' => true]);
    $competition = activationCompetition($event);
    $competition->registration_requirements_confirmed = false;
    $competition->save();

    $this->actingAs($admin)->post(route('admin.competitions.activate-registration', $competition))->assertStatus(422);
    $this->assertFalse($competition->fresh()->registration_enabled);
});

it('requires a PDF school delegation letter for real 2027 registration activation', function (): void {
    $admin = User::factory()->admin()->withTwoFactor()->create(['email_verified_at' => now()]);
    $event = Event::factory()->published()->create(['year' => 2027, 'registration_privacy_approved' => true]);
    $competition = activationCompetition($event);
    $letter = $competition->requirements()->where('name', 'Surat Delegasi Sekolah')->sole();

    $letter->update(['allowed_mime_types' => ['image/jpeg']]);
    $this->actingAs($admin)->post(route('admin.competitions.activate-registration', $competition))->assertStatus(422);
    $this->assertFalse($competition->fresh()->registration_enabled);

    $letter->update(['allowed_mime_types' => ['application/pdf']]);
    $letter->update(['maximum_file_size_kb' => 10240]);
    $this->post(route('admin.competitions.activate-registration', $competition))->assertStatus(422);
    $this->assertFalse($competition->fresh()->registration_enabled);

    $letter->update(['maximum_file_size_kb' => 20480]);
    $letter->delete();
    $this->post(route('admin.competitions.activate-registration', $competition))->assertStatus(422);
    $this->assertFalse($competition->fresh()->registration_enabled);
});

it('requires each approved individual document configuration for the official edition', function (): void {
    $admin = User::factory()->admin()->withTwoFactor()->create(['email_verified_at' => now()]);
    $event = Event::factory()->published()->create([
        'year' => 2027, 'slug' => 'plai-collectiva-2027', 'registration_privacy_approved' => true,
    ]);
    $competition = activationCompetition($event);
    $competition->forceFill(['slug' => 'plai-flaghunt', 'minimum_members' => 2, 'maximum_members' => 2,
        'substitute_limit' => 0, 'substitutes_required' => false, 'substitute_documents_required' => false, 'teacher_advisor_required' => true])->save();

    $this->actingAs($admin)->post(route('admin.competitions.activate-registration', $competition))->assertStatus(422);

    $migration = require base_path('database/migrations/2026_12_16_020000_add_individual_student_document_requirements.php');
    $migration->up();
    CompetitionRequirement::factory()->create(['competition_id' => $competition->id, 'name' => 'Pas Foto Guru Pendamping',
        'type' => 'document', 'applies_to' => 'advisor', 'is_required' => true,
        'allowed_mime_types' => ['image/jpeg', 'image/png'], 'maximum_file_size_kb' => 2048]);
    $this->post(route('admin.competitions.activate-registration', $competition))->assertRedirect();

    $photo = $competition->requirements()->where('name', 'Pas Foto Peserta')->firstOrFail();
    $photo->forceFill(['maximum_file_size_kb' => 4096])->save();
    expect(app(RegistrationAvailability::class)->forCompetition($competition->fresh()->load('event'))['available'])->toBeFalse();
});
