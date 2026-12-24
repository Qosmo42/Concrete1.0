<?php

use App\Actions\Registrations\SaveRegistrationIdentity;
use App\Actions\Registrations\SubmitRegistration;
use App\Actions\Registrations\VerifySchoolConsent;
use App\Enums\RegistrationType;
use App\Models\Competition;
use App\Models\Event;
use App\Models\Registration;
use App\Models\RegistrationMember;
use App\Models\User;
use App\Services\RegistrationAvailability;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Illuminate\Validation\ValidationException;
use Tests\Support\LegalFixtures;

uses(DatabaseTransactions::class);

it('saves canonical region names and rejects a regency from another province', function (): void {
    $event = Event::factory()->create(['year' => 2027]);
    $competition = Competition::factory()->create(['event_id' => $event->id, 'registration_type' => RegistrationType::Team, 'eligible_school_levels' => ['sma']]);
    $owner = User::factory()->create();
    $registration = Registration::factory()->create(['competition_id' => $competition->id, 'user_id' => $owner->id]);
    RegistrationMember::factory()->leader()->create(['registration_id' => $registration->id]);
    $this->mock(RegistrationAvailability::class)->shouldReceive('forCompetition')->andReturn(['available' => true, 'status' => 'Dibuka', 'reason' => null]);
    $input = [
        'teamName' => 'Tim', 'contactPhone' => '081234567890', 'schoolName' => 'SMA Uji',
        'province' => 'untrusted', 'regencyCity' => 'untrusted', 'provinceCode' => '34', 'regencyCode' => '3471',
        'schoolAddress' => 'Alamat uji', 'leader' => ['fullName' => 'Ketua', 'nisn' => '1234567890',
            'schoolName' => 'SMA Uji', 'schoolLevel' => 'sma'],
    ];
    app(SaveRegistrationIdentity::class)->handle($owner, $registration, $input);
    $fresh = $registration->fresh();
    expect($fresh->province_code)->toBe('34')->and($fresh->regency_code)->toBe('3471')
        ->and($fresh->province)->not->toBe('untrusted')->and($fresh->regency_city)->not->toBe('untrusted')
        ->and($fresh->school_address)->toBe('Alamat uji');
    $input['provinceCode'] = '33';
    expect(fn () => app(SaveRegistrationIdentity::class)->handle($owner, $registration, $input))->toThrow(ValidationException::class);
    expect($registration->fresh()->province_code)->toBe('34');
});

it('validates the audition link on the server and retains it when legacy forms omit it', function (): void {
    $event = Event::factory()->create(['year' => 2027]);
    $competition = Competition::factory()->create(['event_id' => $event->id, 'slug' => 'plai-sonic', 'registration_type' => RegistrationType::Team, 'eligible_school_levels' => ['sma'], 'instrument_roles_required' => false]);
    $owner = User::factory()->create();
    $registration = Registration::factory()->create(['competition_id' => $competition->id, 'user_id' => $owner->id]);
    RegistrationMember::factory()->leader()->create(['registration_id' => $registration->id]);
    $this->mock(RegistrationAvailability::class)->shouldReceive('forCompetition')->andReturn(['available' => true, 'status' => 'Dibuka', 'reason' => null]);
    $input = [
        'teamName' => 'Band', 'contactPhone' => '081234567890', 'schoolName' => 'SMA Uji',
        'province' => 'DIY', 'regencyCity' => 'Yogyakarta', 'auditionDriveUrl' => 'https://drive.google.com/file/d/ABCdef_123456/view',
        'leader' => ['fullName' => 'Ketua', 'nisn' => '1234567890', 'schoolName' => 'SMA Uji', 'schoolLevel' => 'sma'],
    ];
    $service = app(SaveRegistrationIdentity::class);
    $service->handle($owner, $registration, $input);
    unset($input['auditionDriveUrl']);
    $service->handle($owner, $registration, $input);
    expect($registration->fresh()->audition_drive_url)->toBe('https://drive.google.com/file/d/ABCdef_123456/view');
    $input['auditionDriveUrl'] = 'https://drive.google.com.evil.test/file/d/ABCdef_123456/view';
    expect(fn () => $service->handle($owner, $registration, $input))->toThrow(ValidationException::class);
});

it('rejects official submissions without an explicit competition agreement', function (): void {
    $event = Event::factory()->create(['year' => 2027, 'slug' => 'plai-collectiva-2027']);
    $competition = Competition::factory()->create(['event_id' => $event->id, 'slug' => 'plai-flaghunt']);
    $owner = User::factory()->create();
    LegalFixtures::accept($owner);
    $registration = Registration::factory()->create(['competition_id' => $competition->id, 'user_id' => $owner->id,
        'school_consent_declared_at' => now(), 'school_consent_declared_by' => $owner->id,
        'school_consent_sop_sha256' => VerifySchoolConsent::sopHash()]);
    $this->mock(RegistrationAvailability::class)->shouldReceive('forCompetition')->andReturn(['available' => true, 'status' => 'Dibuka', 'reason' => null]);
    expect(fn () => app(SubmitRegistration::class)->handle($registration))->toThrow(ValidationException::class, 'Persetujuan mengikuti perlombaan');
    expect($registration->fresh()->participation_agreed_at)->toBeNull();
});

it('saves an incomplete draft without erasing fields omitted by an older client', function (): void {
    $event = Event::factory()->create(['year' => 2027]);
    $competition = Competition::factory()->create(['event_id' => $event->id, 'registration_type' => RegistrationType::Team]);
    $owner = User::factory()->create();
    $registration = Registration::factory()->create(['competition_id' => $competition->id, 'user_id' => $owner->id, 'team_name' => 'Tim Tersimpan']);
    $leader = RegistrationMember::factory()->leader()->create(['registration_id' => $registration->id, 'full_name' => 'Ketua Tersimpan']);
    $this->mock(RegistrationAvailability::class)->shouldReceive('forCompetition')->andReturn(['available' => true, 'status' => 'Dibuka', 'reason' => null]);
    app(SaveRegistrationIdentity::class)->handle($owner, $registration, ['provinceCode' => '34', 'regencyCode' => null], allowIncomplete: true);
    expect($registration->fresh()->province_code)->toBe('34')->and($registration->fresh()->regency_code)->toBeNull()
        ->and($registration->fresh()->team_name)->toBe('Tim Tersimpan')->and($leader->fresh()->full_name)->toBe('Ketua Tersimpan');
});
