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
use App\Support\RegistrationChecklist;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\ValidationException;
use Tests\Support\LegalFixtures;

uses(DatabaseTransactions::class);

it('adds the approved individual requirements without changing historical registrations', function (): void {
    $event = Event::factory()->create(['year' => 2027, 'slug' => 'plai-collectiva-2027']);
    $competitions = collect(['plai-flaghunt', 'plaithon', 'plai-clash', 'plai-sonic'])
        ->map(fn (string $slug) => Competition::factory()->create(['event_id' => $event->id, 'slug' => $slug]));
    $reviewer = User::factory()->admin()->create();
    $approved = Registration::factory()->create(['competition_id' => $competitions->first()->id, 'status' => 'approved', 'submitted_at' => now(), 'reviewed_at' => now(), 'reviewed_by' => $reviewer->id]);

    $migration = require base_path('database/migrations/2026_12_16_020000_add_individual_student_document_requirements.php');
    $migration->up();
    $migration->up();

    foreach ($competitions as $competition) {
        expect($competition->requirements()->where('name', 'Pas Foto Peserta')->where('maximum_file_size_kb', 2048)->count())->toBe(1)
            ->and($competition->requirements()->where('name', 'Kartu Pelajar Peserta')->where('maximum_file_size_kb', 5120)->count())->toBe(1);
        expect($competition->requirements()->count())->toBe($competition->slug === 'plai-clash' ? 4 : 2);
    }
    expect($approved->fresh()->status->value)->toBe('approved');
});

it('retires legacy teacher photo and generic identity requirements without deleting their records', function (): void {
    $event = Event::factory()->create(['year' => 2027, 'slug' => 'plai-collectiva-2027']);
    $competition = Competition::factory()->create([
        'event_id' => $event->id, 'slug' => 'plai-clash', 'substitute_documents_required' => false,
    ]);
    $teacherPhoto = $competition->requirements()->create([
        'name' => 'Pas Foto Guru Pembimbing', 'type' => 'document', 'applies_to' => 'advisor',
        'is_required' => true, 'allowed_mime_types' => ['image/png'], 'maximum_file_size_kb' => 2048,
    ]);
    $card = $competition->requirements()->create([
        'name' => 'Kartu Identitas Siswa', 'type' => 'document', 'applies_to' => 'participant',
        'is_required' => true, 'allowed_mime_types' => ['image/png'], 'maximum_file_size_kb' => 5120,
    ]);

    $migration = require base_path('database/migrations/2026_12_16_020001_require_clash_substitute_documents.php');
    $migration->up();

    expect($teacherPhoto->fresh()->is_required)->toBeFalse()
        ->and($card->fresh()->is_required)->toBeFalse()
        ->and($competition->fresh()->substitute_documents_required)->toBeTrue();
});

it('blocks submission until the individual photo and student card are present', function (): void {
    Storage::fake('participant-private');
    $availability = Mockery::mock(RegistrationAvailability::class);
    $availability->shouldReceive('forCompetition')->andReturn(['available' => true, 'status' => 'open', 'reason' => null]);
    app()->instance(RegistrationAvailability::class, $availability);

    $event = Event::factory()->create(['year' => 2027, 'slug' => 'plai-collectiva-2027']);
    $competition = Competition::factory()->create([
        'event_id' => $event->id, 'slug' => 'plai-flaghunt', 'registration_type' => 'team',
        'minimum_members' => 2, 'maximum_members' => 2, 'maximum_members_includes_leader' => true,
        'teacher_advisor_required' => true, 'substitute_limit' => 0, 'substitutes_required' => false,
    ]);
    $migration = require base_path('database/migrations/2026_12_16_020000_add_individual_student_document_requirements.php');
    $migration->up();
    $delegation = $competition->requirements()->create([
        'name' => 'Surat Delegasi Sekolah', 'type' => 'document', 'applies_to' => 'registration',
        'is_required' => true, 'allowed_mime_types' => ['application/pdf'], 'maximum_file_size_kb' => 20480,
    ]);
    $user = User::factory()->create();
    LegalFixtures::accept($user);
    $registration = Registration::factory()->create([
        'competition_id' => $competition->id, 'user_id' => $user->id,
        'team_name' => 'Tim Uji', 'school_name' => 'Sekolah Contoh', 'province' => 'Daerah Istimewa Yogyakarta',
        'regency_city' => 'Kota Yogyakarta', 'contact_phone' => '081234567890',
        'school_consent_declared_at' => now(), 'school_consent_declared_by' => $user->id,
        'school_consent_sop_sha256' => VerifySchoolConsent::sopHash(),
    ]);
    $registration->forceFill(['province_code' => '34', 'regency_code' => '3471', 'school_address' => 'Alamat uji'])->save();
    $leader = RegistrationMember::factory()->create([
        'registration_id' => $registration->id, 'member_role' => MemberRole::Leader,
        'nisn' => '0000000001', 'school_name' => 'Sekolah Contoh', 'school_level' => 'sma',
    ]);
    $advisor = RegistrationMember::factory()->create([
        'registration_id' => $registration->id, 'member_role' => MemberRole::Advisor,
        'nip' => '1980010100000001', 'school_name' => 'Sekolah Contoh', 'advisor_school_status' => 'negeri', 'advisor_phone' => '081234567890',
    ]);
    $second = RegistrationMember::factory()->create(['registration_id' => $registration->id, 'member_role' => MemberRole::Member,
        'nisn' => '0000000002', 'school_name' => 'Sekolah Contoh', 'school_level' => 'sma']);
    $advisorPhoto = $competition->requirements()->create(['name' => 'Pas Foto Guru Pendamping', 'type' => 'document', 'applies_to' => 'advisor',
        'is_required' => true, 'allowed_mime_types' => ['image/jpeg', 'image/png'], 'maximum_file_size_kb' => 2048]);
    RegistrationDocument::factory()->create(['registration_id' => $registration->id, 'competition_id' => $competition->id,
        'competition_requirement_id' => $advisorPhoto->id, 'registration_member_id' => $advisor->id]);
    foreach ([$delegation, $competition->requirements()->where('name', 'Pas Foto Peserta')->firstOrFail()] as $requirement) {
        RegistrationDocument::factory()->create([
            'registration_id' => $registration->id, 'competition_id' => $competition->id,
            'competition_requirement_id' => $requirement->id,
            'registration_member_id' => $requirement->applies_to->value === 'registration' ? null : $leader->id,
        ]);
    }
    foreach (['Pas Foto Peserta', 'Kartu Pelajar Peserta'] as $name) {
        $requirement = $competition->requirements()->where('name', $name)->firstOrFail();
        RegistrationDocument::factory()->create(['registration_id' => $registration->id, 'competition_id' => $competition->id,
            'competition_requirement_id' => $requirement->id, 'registration_member_id' => $second->id]);
    }

    foreach ($registration->documents as $document) {
        Storage::disk('participant-private')->put($document->file_path, 'test document');
    }
    expect(fn () => app(SubmitRegistration::class)->handle($registration, true))->toThrow(ValidationException::class);
    expect($registration->fresh()->status)->toBe(RegistrationStatus::Draft);

    $card = $competition->requirements()->where('name', 'Kartu Pelajar Peserta')->firstOrFail();
    $document = RegistrationDocument::factory()->create([
        'registration_id' => $registration->id, 'competition_id' => $competition->id,
        'competition_requirement_id' => $card->id, 'registration_member_id' => $leader->id,
    ]);
    Storage::disk('participant-private')->put($document->file_path, 'test document');
    expect(app(SubmitRegistration::class)->handle($registration, true)->status)->toBe(RegistrationStatus::Submitted);
});

it('tracks clean photo and student card separately for each participant and substitute', function (): void {
    $event = Event::factory()->create(['year' => 2027, 'slug' => 'plai-collectiva-2027']);
    $competition = Competition::factory()->create(['event_id' => $event->id, 'slug' => 'plai-clash', 'minimum_members' => 1]);
    $migration = require base_path('database/migrations/2026_12_16_020000_add_individual_student_document_requirements.php');
    $migration->up();
    $registration = Registration::factory()->create(['competition_id' => $competition->id]);
    $leader = RegistrationMember::factory()->create(['registration_id' => $registration->id, 'member_role' => MemberRole::Leader]);
    $substitute = RegistrationMember::factory()->create(['registration_id' => $registration->id, 'member_role' => MemberRole::Substitute]);
    $photo = $competition->requirements()->where('name', 'Pas Foto Peserta')->firstOrFail();
    RegistrationDocument::factory()->create([
        'registration_id' => $registration->id, 'competition_id' => $competition->id,
        'competition_requirement_id' => $photo->id, 'registration_member_id' => $leader->id,
        'upload_status' => 'uploaded', 'security_status' => 'clean',
    ]);

    $items = collect(app(RegistrationChecklist::class)->items($registration));
    expect($items->firstWhere('label', 'Pas Foto Peserta · '.$leader->full_name)['complete'])->toBeTrue()
        ->and($items->firstWhere('label', 'Kartu Pelajar Peserta · '.$leader->full_name)['complete'])->toBeFalse()
        ->and($items->firstWhere('label', 'Pas Foto Cadangan · '.$substitute->full_name)['complete'])->toBeFalse()
        ->and($items->firstWhere('label', 'Kartu Pelajar Cadangan · '.$substitute->full_name)['complete'])->toBeFalse();
});
