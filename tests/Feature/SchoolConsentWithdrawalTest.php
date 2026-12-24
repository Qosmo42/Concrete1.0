<?php

use App\Actions\Registrations\ManageWithdrawal;
use App\Actions\Registrations\ReviewDocument;
use App\Actions\Registrations\VerifySchoolConsent;
use App\Actions\ReviewRegistration;
use App\Enums\RegistrationStatus;
use App\Filament\Admin\Resources\RegistrationResource\Pages\ViewRegistration;
use App\Models\Competition;
use App\Models\CompetitionRequirement;
use App\Models\Event;
use App\Models\LegalDocumentVersion;
use App\Models\Registration;
use App\Models\RegistrationDocument;
use App\Models\User;
use Filament\Facades\Filament;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\ValidationException;
use Livewire\Livewire;

uses(DatabaseTransactions::class);

function schoolConsentFixture(): array
{
    $admin = User::factory()->admin()->withTwoFactor()->create();
    $sop = LegalDocumentVersion::query()->where('type', 'school_consent')->firstOrFail();
    $sop->effective_date = now('Asia/Jakarta')->subDay()->toDateString();
    $sop->save();
    $sop->publish($admin);
    $event = Event::factory()->create(['year' => 2027]);
    $competition = Competition::factory()->create(['event_id' => $event->id, 'quota_policy' => 'unlimited', 'quota' => null]);
    $participant = User::factory()->create();
    $registration = Registration::factory()->create([
        'competition_id' => $competition->id, 'user_id' => $participant->id,
        'status' => RegistrationStatus::Submitted, 'submitted_at' => now(),
        'school_consent_declared_at' => now(), 'school_consent_declared_by' => $participant->id,
        'school_consent_sop_sha256' => VerifySchoolConsent::sopHash(),
    ]);
    $registration->members()->create([
        'full_name' => 'Siswa Contoh', 'nisn' => '0000000001', 'school_name' => 'Sekolah Contoh',
        'school_level' => 'sma', 'member_role' => 'leader', 'sort_order' => 0,
    ]);
    $requirement = CompetitionRequirement::factory()->create([
        'competition_id' => $competition->id, 'name' => 'Surat Delegasi Sekolah',
        'type' => 'document', 'applies_to' => 'registration', 'is_required' => true,
        'allowed_mime_types' => ['application/pdf'], 'maximum_file_size_kb' => 20480,
    ]);
    config(['filesystems.disks.participant-private.root' => storage_path('framework/testing/disks/participant-private')]);
    Storage::fake('participant-private');
    $bytes = '%PDF-1.4 example-only document';
    $path = 'registrations/'.$registration->id.'/delegation.pdf';
    Storage::disk('participant-private')->put($path, $bytes);
    $document = RegistrationDocument::factory()->create([
        'registration_id' => $registration->id, 'competition_id' => $competition->id,
        'competition_requirement_id' => $requirement->id, 'file_path' => $path,
        'sha256' => hash('sha256', $bytes), 'file_size' => strlen($bytes),
        'review_status' => 'accepted', 'reviewed_by' => $admin->id, 'reviewed_at' => now(),
    ]);

    return [$admin, $registration, $document];
}

it('requires current school verification before approving a 2027 registration', function (): void {
    [$admin, $registration, $document] = schoolConsentFixture();
    expect(fn () => app(ReviewRegistration::class)->execute($admin, $registration, RegistrationStatus::Approved))
        ->toThrow(ValidationException::class);

    app(VerifySchoolConsent::class)->review($admin, $registration, [
        'status' => 'verified', 'schools_covered' => true, 'guardian_evidence_at_school' => true,
        'adult_self_consent_checked' => true, 'privacy_information_provided' => true,
    ]);
    expect(app(VerifySchoolConsent::class)->isCurrentVerified($registration->fresh()))->toBeTrue();
    app(ReviewRegistration::class)->execute($admin, $registration, RegistrationStatus::Approved);
    expect($registration->fresh()->status)->toBe(RegistrationStatus::Approved);

    $document->forceFill(['sha256' => str_repeat('0', 64)])->save();
    expect(app(VerifySchoolConsent::class)->isCurrentVerified($registration->fresh()))->toBeFalse();
});

it('requires admin acceptance of each individual identity document before official approval', function (): void {
    [$admin, $registration] = schoolConsentFixture();
    $event = $registration->competition->event;
    $event->forceFill(['slug' => 'plai-collectiva-2027'])->save();
    $competition = $registration->competition;
    $competition->forceFill(['slug' => 'plai-flaghunt', 'registration_type' => 'team', 'minimum_members' => 2, 'maximum_members' => 2,
        'maximum_members_includes_leader' => true, 'substitute_limit' => 0, 'substitutes_required' => false, 'teacher_advisor_required' => true])->save();
    $registration->forceFill(['team_name' => 'Tim Uji', 'school_name' => 'SMA Uji', 'province' => 'Daerah Istimewa Yogyakarta',
        'regency_city' => 'Kota Yogyakarta', 'province_code' => '34', 'regency_code' => '3471', 'school_address' => 'Alamat uji',
        'contact_phone' => '081234567890', 'participation_agreed_at' => now()])->save();
    $second = $registration->members()->create(['full_name' => 'Anggota Uji', 'nisn' => '0000000002', 'school_name' => 'SMA Uji',
        'school_level' => 'sma', 'member_role' => 'member', 'sort_order' => 1]);
    $advisor = $registration->members()->create(['full_name' => 'Guru Uji', 'nip' => 'ID-guru', 'school_name' => 'SMA Uji',
        'member_role' => 'advisor', 'sort_order' => 2, 'advisor_school_status' => 'negeri', 'advisor_phone' => '081234567890']);
    $migration = require base_path('database/migrations/2026_12_16_020000_add_individual_student_document_requirements.php');
    $migration->up();
    $advisorRequirement = $competition->requirements()->create(['name' => 'Pas Foto Guru Pendamping', 'type' => 'document',
        'applies_to' => 'advisor', 'is_required' => true, 'allowed_mime_types' => ['image/jpeg', 'image/png'], 'maximum_file_size_kb' => 2048]);
    $advisorPath = 'registrations/'.$registration->id.'/advisor.jpg';
    Storage::disk('participant-private')->put($advisorPath, 'synthetic image');
    RegistrationDocument::factory()->create(['registration_id' => $registration->id, 'competition_id' => $competition->id,
        'competition_requirement_id' => $advisorRequirement->id, 'registration_member_id' => $advisor->id, 'file_path' => $advisorPath,
        'review_status' => 'accepted', 'reviewed_by' => $admin->id, 'reviewed_at' => now()]);

    app(VerifySchoolConsent::class)->review($admin, $registration, [
        'status' => 'verified', 'schools_covered' => true, 'guardian_evidence_at_school' => true,
        'adult_self_consent_checked' => true, 'privacy_information_provided' => true,
    ]);
    $member = $registration->members()->where('member_role', 'leader')->firstOrFail();
    $identityDocuments = collect(['Pas Foto Peserta', 'Kartu Pelajar Peserta'])->map(function (string $name) use ($competition, $registration, $member) {
        $requirement = $competition->requirements()->where('name', $name)->firstOrFail();
        $path = 'registrations/'.$registration->id.'/'.str_replace(' ', '-', $name).'.pdf';
        Storage::disk('participant-private')->put($path, '%PDF-1.4 test identity document');

        return RegistrationDocument::factory()->create([
            'registration_id' => $registration->id, 'competition_id' => $competition->id,
            'competition_requirement_id' => $requirement->id, 'registration_member_id' => $member->id,
            'file_path' => $path, 'review_status' => 'pending',
        ]);
    });
    foreach (['Pas Foto Peserta', 'Kartu Pelajar Peserta'] as $name) {
        $requirement = $competition->requirements()->where('name', $name)->firstOrFail();
        $path = 'registrations/'.$registration->id.'/second-'.str_replace(' ', '-', $name).'.pdf';
        Storage::disk('participant-private')->put($path, '%PDF-1.4 test identity document');
        RegistrationDocument::factory()->create(['registration_id' => $registration->id, 'competition_id' => $competition->id,
            'competition_requirement_id' => $requirement->id, 'registration_member_id' => $second->id, 'file_path' => $path,
            'review_status' => 'accepted', 'reviewed_by' => $admin->id, 'reviewed_at' => now()]);
    }

    expect(fn () => app(ReviewRegistration::class)->execute($admin, $registration, RegistrationStatus::Approved))
        ->toThrow(ValidationException::class);
    $identityDocuments->each(fn (RegistrationDocument $document) => app(ReviewDocument::class)->execute($admin, $registration, $document, 'accepted', null));
    app(ReviewRegistration::class)->execute($admin, $registration, RegistrationStatus::Approved);
    expect($registration->fresh()->status)->toBe(RegistrationStatus::Approved);
});

it('withdraws a verified team once and preserves a minimal decision trail', function (): void {
    [$admin, $registration] = schoolConsentFixture();
    $input = [
        'channel_reference' => 'official-test-1', 'requested_at' => now()->toDateTimeString(),
        'identity_verified' => true, 'through_teacher_confirmed' => true, 'roster_impact_reviewed' => true,
        'decision_reference' => 'committee-test-1', 'response_reference' => 'reply-test-1',
    ];
    app(ManageWithdrawal::class)->withdrawTeam($admin, $registration, $input);
    expect($registration->fresh()->status)->toBe(RegistrationStatus::Withdrawn)
        ->and(DB::table('registration_withdrawals')->where('registration_id', $registration->id)->where('scope', 'team')->count())->toBe(1);
    expect(fn () => app(ManageWithdrawal::class)->withdrawTeam($admin, $registration, $input))->toThrow(ValidationException::class);
});

it('records individual withdrawal for roster review without withdrawing the team', function (): void {
    [$admin, $registration] = schoolConsentFixture();
    $member = $registration->members()->firstOrFail();
    app(ManageWithdrawal::class)->recordIndividual($admin, $registration, [
        'member_id' => $member->id, 'channel_reference' => 'individual-test-1',
        'requested_at' => now()->toDateTimeString(), 'identity_verified' => true,
    ]);
    expect($registration->fresh()->status)->toBe(RegistrationStatus::Submitted)
        ->and(DB::table('registration_withdrawals')->where('registration_id', $registration->id)->value('status'))->toBe('roster_review_required');
});

it('exposes authorized school verification and team withdrawal actions in Admin Filament', function (): void {
    [$admin, $registration] = schoolConsentFixture();
    Filament::setCurrentPanel(Filament::getPanel('admin'));
    Livewire::actingAs($admin)->test(ViewRegistration::class, ['record' => $registration->id])
        ->callAction('verifySchoolConsent', [
            'status' => 'verified', 'schools_covered' => true, 'guardian_evidence_at_school' => true,
            'adult_self_consent_checked' => true, 'privacy_information_provided' => true,
        ])->assertHasNoActionErrors();
    expect(app(VerifySchoolConsent::class)->isCurrentVerified($registration->fresh()))->toBeTrue();

    Livewire::actingAs($admin)->test(ViewRegistration::class, ['record' => $registration->id])
        ->callAction('withdrawTeam', [
            'channel_reference' => 'official-filament-test', 'requested_at' => now()->toDateTimeString(),
            'identity_verified' => true, 'through_teacher_confirmed' => true, 'roster_impact_reviewed' => true,
            'decision_reference' => 'committee-filament-test', 'response_reference' => 'reply-filament-test',
        ])->assertHasNoActionErrors();
    expect($registration->fresh()->status)->toBe(RegistrationStatus::Withdrawn);
});
