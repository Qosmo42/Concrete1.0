<?php

use App\Actions\Registrations\SubmitRegistration;
use App\Actions\Registrations\VerifySchoolConsent;
use App\Enums\MemberRole;
use App\Enums\RegistrationStatus;
use App\Models\Competition;
use App\Models\Event;
use App\Models\Registration;
use App\Models\RegistrationDocument;
use App\Models\RegistrationMember;
use App\Models\User;
use App\Services\RegistrationAvailability;
use App\Support\CompetitionWizardRules;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\ValidationException;
use Tests\Support\LegalFixtures;

uses(DatabaseTransactions::class);

/** @return array{Registration, RegistrationDocument} */
function wizardSubmissionFixture(string $slug, int $mainCount, int $substitutes = 0): array
{
    Storage::fake('participant-private');
    $expected = CompetitionWizardRules::expected($slug);
    $event = Event::factory()->create(['year' => 2027, 'slug' => 'plai-collectiva-2027']);
    $competition = Competition::factory()->create(['event_id' => $event->id, 'slug' => $slug, 'registration_type' => 'team',
        'minimum_members' => $expected[0], 'maximum_members' => $expected[1], 'substitute_limit' => $expected[2],
        'maximum_members_includes_leader' => true, 'teacher_advisor_required' => true, 'substitutes_required' => false,
        'game_id_required' => $slug === 'plai-clash', 'server_zone_id_required' => $slug === 'plai-clash']);
    $owner = User::factory()->create();
    LegalFixtures::accept($owner);
    $registration = Registration::factory()->create(['competition_id' => $competition->id, 'user_id' => $owner->id,
        'team_name' => 'Tim Uji', 'school_name' => 'SMA Uji', 'province' => 'Daerah Istimewa Yogyakarta',
        'regency_city' => 'Kota Yogyakarta', 'contact_phone' => '081234567890',
        'school_consent_declared_at' => now(), 'school_consent_declared_by' => $owner->id,
        'school_consent_sop_sha256' => VerifySchoolConsent::sopHash()]);
    $registration->forceFill(['province_code' => '34', 'regency_code' => '3471', 'school_address' => 'Alamat uji',
        'audition_drive_url' => $slug === 'plai-sonic' ? 'https://drive.google.com/file/d/ABCdef_123456/view' : null])->save();
    $students = collect();
    for ($i = 0; $i < $mainCount + $substitutes; $i++) {
        $role = $i === 0 ? MemberRole::Leader : ($i < $mainCount ? MemberRole::Member : MemberRole::Substitute);
        $students->push(RegistrationMember::factory()->create(['registration_id' => $registration->id, 'member_role' => $role,
            'nisn' => str_pad((string) ($i + 1), 10, '0', STR_PAD_LEFT), 'school_name' => 'SMA Uji', 'school_level' => 'sma',
            'game_id' => (string) (1000 + $i), 'game_server_id' => '100', 'game_nickname' => 'Pemain '.$i]));
    }
    $advisor = RegistrationMember::factory()->create(['registration_id' => $registration->id, 'member_role' => MemberRole::Advisor,
        'nip' => 'ID-guru', 'school_name' => 'SMA Uji', 'advisor_school_status' => 'negeri', 'advisor_phone' => '081234567890']);
    $requirements = [
        ['Surat Delegasi Sekolah', 'registration', [null]],
        ['Pas Foto Guru Pendamping', 'advisor', [$advisor->id]],
        ['Pas Foto Peserta', 'participant', $students->filter(fn ($member) => $member->member_role !== MemberRole::Substitute)->pluck('id')->all()],
        ['Kartu Pelajar Peserta', 'participant', $students->filter(fn ($member) => $member->member_role !== MemberRole::Substitute)->pluck('id')->all()],
    ];
    if ($slug === 'plai-clash') {
        $subIds = $students->filter(fn ($member) => $member->member_role === MemberRole::Substitute)->pluck('id')->all();
        $requirements[] = ['Pas Foto Cadangan', 'substitute', $subIds];
        $requirements[] = ['Kartu Pelajar Cadangan', 'substitute', $subIds];
    }
    if ($slug === 'plaithon') {
        $requirements[] = ['Proposal Inovasi', 'registration', [null]];
        $requirements[] = ['Pakta Integritas dan AI Usage Log', 'registration', [null]];
    }
    $firstDocument = null;
    foreach ($requirements as [$name, $scope, $memberIds]) {
        $requirement = $competition->requirements()->create(['name' => $name, 'type' => 'document', 'applies_to' => $scope,
            'is_required' => true, 'allowed_mime_types' => ['application/pdf'], 'maximum_file_size_kb' => 20480]);
        foreach ($memberIds as $memberId) {
            $document = RegistrationDocument::factory()->create(['registration_id' => $registration->id,
                'competition_id' => $competition->id, 'competition_requirement_id' => $requirement->id, 'registration_member_id' => $memberId]);
            Storage::disk('participant-private')->put($document->file_path, 'test document');
            $firstDocument ??= $document;
        }
    }

    return [$registration, $firstDocument];
}

it('rejects submission and approval validation when a required private file is missing', function (): void {
    $this->mock(RegistrationAvailability::class)->shouldReceive('forCompetition')->andReturn(['available' => true, 'status' => 'Dibuka', 'reason' => null]);
    [$registration, $document] = wizardSubmissionFixture('plai-flaghunt', 2);
    Storage::disk('participant-private')->delete($document->file_path);
    expect(fn () => app(SubmitRegistration::class)->handle($registration, true))->toThrow(ValidationException::class);
    $registration->forceFill(['participation_agreed_at' => now()])->save();
    expect(fn () => app(SubmitRegistration::class)->assertReviewComplete($registration, $registration->competition->load('event')))
        ->toThrow(ValidationException::class);
    expect($registration->fresh()->status)->toBe(RegistrationStatus::Draft);
});

it('submits each competition only after clean mandatory documents and an explicit agreement', function (string $slug, int $main, int $substitutes): void {
    $this->mock(RegistrationAvailability::class)->shouldReceive('forCompetition')->andReturn(['available' => true, 'status' => 'Dibuka', 'reason' => null]);
    [$registration, $document] = wizardSubmissionFixture($slug, $main, $substitutes);
    $document->forceFill(['security_status' => 'failed'])->save();
    expect(fn () => app(SubmitRegistration::class)->handle($registration, true))->toThrow(ValidationException::class);
    expect($registration->fresh()->status)->toBe(RegistrationStatus::Draft);
    $document->forceFill(['security_status' => 'clean'])->save();
    expect(fn () => app(SubmitRegistration::class)->handle($registration))->toThrow(ValidationException::class);
    $submitted = app(SubmitRegistration::class)->handle($registration, true);
    expect($submitted->status)->toBe(RegistrationStatus::Submitted)->and($submitted->participation_agreed_at)->not->toBeNull();
})->with([
    ['plai-flaghunt', 2, 0], ['plaithon', 3, 0], ['plai-clash', 5, 1], ['plai-sonic', 4, 0],
]);

it('rejects a roster outside the permitted boundary without changing its draft status', function (string $slug, int $main, int $substitutes): void {
    $this->mock(RegistrationAvailability::class)->shouldReceive('forCompetition')->andReturn(['available' => true, 'status' => 'Dibuka', 'reason' => null]);
    [$registration] = wizardSubmissionFixture($slug, $main, $substitutes);
    expect(fn () => app(SubmitRegistration::class)->handle($registration, true))->toThrow(ValidationException::class)
        ->and($registration->fresh()->status)->toBe(RegistrationStatus::Draft);
})->with([
    ['plai-flaghunt', 1, 0], ['plai-flaghunt', 3, 0], ['plai-flaghunt', 2, 1],
    ['plaithon', 2, 0], ['plaithon', 6, 0], ['plaithon', 3, 1],
    ['plai-clash', 4, 1], ['plai-clash', 6, 0], ['plai-clash', 5, 2],
    ['plai-sonic', 3, 0], ['plai-sonic', 9, 0], ['plai-sonic', 4, 1],
]);
