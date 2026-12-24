<?php

use App\Actions\Registrations\SubmitRegistration;
use App\Actions\Registrations\VerifySchoolConsent;
use App\Enums\CompetitionStatus;
use App\Enums\RegistrationStatus;
use App\Enums\RegistrationType;
use App\Models\Competition;
use App\Models\CompetitionRequirement;
use App\Models\Event;
use App\Models\Registration;
use App\Models\RegistrationDocument;
use App\Models\User;
use App\Services\Documents\DocumentScanner;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\ValidationException;
use Tests\Support\LegalFixtures;

uses(DatabaseTransactions::class);

function clashReadyRegistration(int $main = 5, int $substitutes = 0, array $overrides = []): Registration
{
    Storage::fake('participant-private');
    $scanner = Mockery::mock(DocumentScanner::class);
    $scanner->shouldReceive('isAvailable')->andReturn(true);
    app()->instance(DocumentScanner::class, $scanner);
    $event = Event::factory()->published()->create(['year' => 2027, 'registration_privacy_approved' => true]);
    $competition = Competition::factory()->create([
        'event_id' => $event->id,
        'slug' => 'plai-clash',
        'status' => CompetitionStatus::Published,
        'registration_type' => RegistrationType::Team,
        'registration_fee_idr' => 0,
        'quota_policy' => 'unlimited',
        'quota' => null,
        'minimum_members' => 5,
        'maximum_members' => 5,
        'maximum_members_includes_leader' => true,
        'team_size_configured' => true,
        'minimum_members_configured' => true,
        'eligibility_configured' => true,
        'eligible_school_levels' => ['sma', 'smk', 'ma', 'sederajat'],
        'duplicate_registration_policy' => 'one_per_account_per_competition',
        'registration_requirements_confirmed' => true,
        'teacher_advisor_required' => true,
        'substitute_limit' => 1,
        'substitutes_required' => false,
        'substitute_documents_required' => true,
        'game_id_required' => true,
        'server_zone_id_required' => true,
        'registration_enabled' => true,
        'registration_opens_at' => now()->subDay(),
        'registration_closes_at' => now()->addDay(),
        'revision_deadline_at' => now()->addDay(),
    ]);
    $requirement = CompetitionRequirement::factory()->create([
        'competition_id' => $competition->id,
        'name' => 'Surat Delegasi Sekolah',
        'type' => 'document',
        'applies_to' => 'registration',
        'is_required' => true,
        'allowed_mime_types' => ['application/pdf'],
        'maximum_file_size_kb' => 20480,
    ]);
    $user = User::factory()->create(['email_verified_at' => now()]);
    LegalFixtures::accept($user);
    $registration = Registration::factory()->create([
        'competition_id' => $competition->id,
        'user_id' => $user->id,
        'status' => RegistrationStatus::Draft,
        'team_name' => 'Tim Uji',
        'contact_email' => $user->email,
        'contact_phone' => '081234567890',
        'school_name' => 'SMK Contoh',
        'province' => 'DIY',
        'regency_city' => 'Sleman',
        'school_consent_declared_at' => now(),
        'school_consent_declared_by' => $user->id,
        'school_consent_sop_sha256' => VerifySchoolConsent::sopHash(),
    ]);
    for ($index = 0; $index < $main + $substitutes; $index++) {
        $registration->members()->create([
            'full_name' => 'Pemain '.$index,
            'member_role' => $index === 0 ? 'leader' : ($index < $main ? 'member' : 'substitute'),
            'nisn' => sprintf('%010d', $index + 1),
            'school_name' => 'SMK Contoh',
            'school_level' => 'smk',
            'game_id' => $overrides[$index]['game_id'] ?? (string) (123456780 + $index),
            'game_server_id' => $overrides[$index]['game_server_id'] ?? (string) (1230 + $index),
            'sort_order' => $index,
        ]);
    }
    $registration->members()->create([
        'full_name' => 'Guru Pendamping', 'member_role' => 'advisor', 'nip' => '1980010100000001',
        'sort_order' => $main + $substitutes,
    ]);
    $document = RegistrationDocument::factory()->create([
        'registration_id' => $registration->id,
        'competition_id' => $competition->id,
        'competition_requirement_id' => $requirement->id,
    ]);

    Storage::disk('participant-private')->put($document->file_path, 'test document');

    return $registration;
}

it('accepts exactly five starters and an optional single substitute', function (int $substitutes): void {
    $registration = clashReadyRegistration(5, $substitutes);
    expect(app(SubmitRegistration::class)->handle($registration)->status)->toBe(RegistrationStatus::Submitted);
})->with([0, 1]);

it('rejects an incomplete or excessive main roster and two substitutes', function (int $main, int $substitutes): void {
    $registration = clashReadyRegistration($main, $substitutes);
    expect(fn () => app(SubmitRegistration::class)->handle($registration))->toThrow(ValidationException::class);
})->with([[4, 1], [6, 0], [5, 2]]);

it('rejects absent game identifiers including on the substitute', function (int $index, string $field): void {
    $registration = clashReadyRegistration(5, 1, [$index => [$field => '']]);
    expect(fn () => app(SubmitRegistration::class)->handle($registration))->toThrow(ValidationException::class);
})->with([[0, 'game_id'], [0, 'game_server_id'], [5, 'game_id'], [5, 'game_server_id']]);

it('rejects the same Mobile Legends account on two roster slots', function (): void {
    $registration = clashReadyRegistration(5, 1, [5 => ['game_id' => '123456780', 'game_server_id' => '1230']]);
    expect(fn () => app(SubmitRegistration::class)->handle($registration))->toThrow(ValidationException::class);
});

function secondCompetitionRegistration(Registration $first, bool $reuseNisn): Registration
{
    $competition = $first->competition->replicate();
    $competition->forceFill([
        'slug' => 'plai-flaghunt', 'name' => 'PLAI FLAGHUNT',
        'minimum_members' => 3, 'maximum_members' => 3,
        'substitute_limit' => null, 'substitutes_required' => null,
        'game_id_required' => false, 'server_zone_id_required' => null,
    ])->save();
    $requirement = CompetitionRequirement::factory()->create([
        'competition_id' => $competition->id,
        'name' => 'Surat Delegasi Sekolah',
        'type' => 'document', 'applies_to' => 'registration', 'is_required' => true,
        'allowed_mime_types' => ['application/pdf'], 'maximum_file_size_kb' => 20480,
    ]);
    $user = User::factory()->create(['email_verified_at' => now()]);
    LegalFixtures::accept($user);
    $second = Registration::factory()->create([
        'competition_id' => $competition->id, 'user_id' => $user->id,
        'status' => RegistrationStatus::Draft,
        'team_name' => 'Tim Kedua', 'contact_email' => $user->email,
        'contact_phone' => '081234567890', 'school_name' => 'SMA Contoh',
        'province' => 'DIY', 'regency_city' => 'Sleman',
        'school_consent_declared_at' => now(), 'school_consent_declared_by' => $user->id,
        'school_consent_sop_sha256' => VerifySchoolConsent::sopHash(),
    ]);
    foreach (range(0, 2) as $index) {
        $second->members()->create([
            'full_name' => $index === 0 ? 'Pemain 0' : 'Pemain Baru '.$index,
            'member_role' => $index === 0 ? 'leader' : 'member',
            'nisn' => $index === 0 && $reuseNisn ? '0000000001' : sprintf('%010d', $index + 20),
            'school_name' => 'SMA Contoh', 'school_level' => 'sma', 'sort_order' => $index,
        ]);
    }
    $second->members()->create(['full_name' => 'Guru Kedua', 'member_role' => 'advisor', 'nip' => '1980010100000002', 'sort_order' => 3]);
    $document = RegistrationDocument::factory()->create([
        'registration_id' => $second->id, 'competition_id' => $competition->id,
        'competition_requirement_id' => $requirement->id,
    ]);

    Storage::disk('participant-private')->put($document->file_path, 'test document');

    return $second;
}

it('rejects the same NISN across competitions in one edition', function (): void {
    $first = clashReadyRegistration();
    app(SubmitRegistration::class)->handle($first);
    $second = secondCompetitionRegistration($first, true);
    expect(fn () => app(SubmitRegistration::class)->handle($second))->toThrow(ValidationException::class);
});

it('does not reject two different NISN values merely because names match', function (): void {
    $first = clashReadyRegistration();
    app(SubmitRegistration::class)->handle($first);
    $second = secondCompetitionRegistration($first, false);
    expect(app(SubmitRegistration::class)->handle($second)->status)->toBe(RegistrationStatus::Submitted);
});
