<?php

use App\Actions\Competitions\ManageCompetition;
use App\Actions\Registrations\SubmitRegistration;
use App\Actions\Registrations\VerifySchoolConsent;
use App\Enums\CompetitionStatus;
use App\Enums\MemberRole;
use App\Enums\RegistrationStatus;
use App\Filament\Admin\Resources\CompetitionResource\Pages\ViewCompetition;
use App\Models\AdminAudit;
use App\Models\Competition;
use App\Models\CompetitionRequirement;
use App\Models\Event;
use App\Models\LegalDocumentVersion;
use App\Models\ParticipantConsent;
use App\Models\Registration;
use App\Models\RegistrationDocument;
use App\Models\RegistrationMember;
use App\Models\TermsAcceptance;
use App\Models\User;
use App\Services\Documents\DocumentScanner;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\HttpException;

uses(DatabaseTransactions::class);

it('preserves configured roster behavior for other event editions', function (string $slug, int $maximum, int $count, bool $accepted, ?string $missing = null): void {
    Notification::fake();
    Storage::fake('participant-private');
    $legalAdmin = User::factory()->admin()->withTwoFactor()->create();
    foreach (['privacy', 'terms', 'school_consent'] as $type) {
        $document = LegalDocumentVersion::query()->where('type', $type)->firstOrFail();
        $document->effective_date = now('Asia/Jakarta')->subDay()->toDateString();
        $document->save();
        $document->publish($legalAdmin);
    }
    $scanner = Mockery::mock(DocumentScanner::class);
    $scanner->shouldReceive('isAvailable')->andReturn($missing !== 'scanner');
    $this->app->instance(DocumentScanner::class, $scanner);
    $event = Event::factory()->published()->create(['year' => 2027, 'slug' => 'other-edition-roster-test', 'registration_privacy_approved' => true]);
    $competition = Competition::factory()->create([
        'event_id' => $event->id, 'slug' => $slug, 'status' => CompetitionStatus::Published,
        'registration_type' => 'team', 'registration_fee_idr' => 0, 'quota_policy' => 'unlimited', 'quota' => null,
        'team_size_configured' => true, 'minimum_members_configured' => true, 'eligibility_configured' => true,
        'eligible_school_levels' => ['sma', 'smk', 'ma', 'sederajat'], 'duplicate_registration_policy' => 'one_per_account_per_competition',
        'registration_requirements_confirmed' => true, 'minimum_members' => $slug === 'plai-sonic' ? 3 : 2, 'maximum_members' => $maximum,
        'maximum_members_includes_leader' => true, 'teacher_advisor_required' => true,
        'instrument_roles_required' => $slug === 'plai-sonic',
        'registration_enabled' => true, 'registration_opens_at' => now()->subDay(), 'registration_closes_at' => now()->addDay(),
    ]);
    $definitions = [
        ['Surat Delegasi Sekolah', 'registration', ['application/pdf'], 20480],
        ['Pas Foto Peserta', 'participant', ['image/jpeg', 'image/png'], 2048],
        ['Kartu Pelajar Peserta', 'participant', ['application/pdf', 'image/jpeg', 'image/png'], 5120],
    ];
    $requirements = collect($definitions)->map(fn (array $definition) => CompetitionRequirement::factory()->create([
        'competition_id' => $competition->id, 'name' => $definition[0], 'type' => 'document',
        'applies_to' => $definition[1], 'is_required' => true, 'allowed_mime_types' => $definition[2], 'maximum_file_size_kb' => $definition[3],
    ]));
    $user = User::factory()->create();
    $privacy = LegalDocumentVersion::current('privacy');
    $terms = LegalDocumentVersion::current('terms');
    ParticipantConsent::create(['user_id' => $user->id, 'privacy_policy_version' => $privacy->version, 'legal_document_version_id' => $privacy->id, 'accepted_at' => now()]);
    if ($missing !== 'legal') {
        TermsAcceptance::create(['user_id' => $user->id, 'terms_version' => $terms->version, 'legal_document_version_id' => $terms->id, 'accepted_at' => now()]);
    }
    $registration = Registration::factory()->create([
        'competition_id' => $competition->id, 'user_id' => $user->id, 'team_name' => 'Tim Uji',
        'school_name' => 'SMA Uji', 'province' => 'DIY', 'regency_city' => 'Sleman', 'contact_phone' => '081234567890',
        'school_consent_declared_at' => now(), 'school_consent_declared_by' => $user->id, 'school_consent_sop_sha256' => VerifySchoolConsent::sopHash(),
    ]);
    RegistrationDocument::factory()->create(['registration_id' => $registration->id, 'competition_id' => $competition->id, 'competition_requirement_id' => $requirements[0]->id]);
    for ($i = 0; $i < $count; $i++) {
        $member = RegistrationMember::factory()->create([
            'registration_id' => $registration->id, 'member_role' => $i === 0 ? MemberRole::Leader : MemberRole::Member,
            'nisn' => str_pad((string) ($i + 1), 10, '0', STR_PAD_LEFT), 'school_name' => 'SMA Uji', 'school_level' => 'sma', 'sort_order' => $i,
            'instrument_roles' => $slug === 'plai-sonic' ? ['Gitar'] : [],
        ]);
        foreach ([$requirements[1], $requirements[2]] as $requirement) {
            RegistrationDocument::factory()->create(['registration_id' => $registration->id, 'competition_id' => $competition->id,
                'competition_requirement_id' => $requirement->id, 'registration_member_id' => $member->id]);
        }
    }
    if ($missing !== 'advisor') {
        RegistrationMember::factory()->create(['registration_id' => $registration->id, 'member_role' => MemberRole::Advisor,
            'school_name' => 'SMA Uji', 'nip' => '1980010100000001', 'sort_order' => 20]);
    }
    foreach ($registration->documents()->get() as $document) {
        Storage::disk('participant-private')->put($document->file_path, 'test document');
    }
    if ($missing === 'photo') {
        $registration->documents()->where('competition_requirement_id', $requirements[1]->id)->firstOrFail()->update(['security_status' => 'pending']);
    }
    if ($missing === 'card') {
        $registration->documents()->where('competition_requirement_id', $requirements[2]->id)->firstOrFail()->update(['security_status' => 'pending']);
    }
    if ($missing === 'school_consent') {
        $registration->forceFill(['school_consent_declared_at' => null, 'school_consent_declared_by' => null, 'school_consent_sop_sha256' => null])->save();
    }
    if ($missing === 'scanner') {
        $registration->documents()->where('competition_requirement_id', $requirements[0]->id)->update(['security_status' => 'unavailable']);
    }

    if ($accepted) {
        expect(app(SubmitRegistration::class)->handle($registration)->status)->toBe(RegistrationStatus::Submitted);
    } else {
        expect(fn () => app(SubmitRegistration::class)->handle($registration))->toThrow(ValidationException::class);
        expect($registration->fresh()->status)->toBe(RegistrationStatus::Draft);
    }
})->with([
    ['plai-flaghunt', 3, 1, false], ['plai-flaghunt', 3, 2, true], ['plai-flaghunt', 3, 3, true], ['plai-flaghunt', 3, 4, false],
    ['plaithon', 5, 1, false], ['plaithon', 5, 2, true], ['plaithon', 5, 3, true], ['plaithon', 5, 4, true],
    ['plaithon', 5, 5, true], ['plaithon', 5, 6, false],
    ['plai-flaghunt', 3, 2, false, 'photo'], ['plaithon', 5, 2, false, 'advisor'],
    ['plaithon', 5, 2, false, 'school_consent'], ['plai-flaghunt', 3, 2, false, 'legal'],
    ['plaithon', 5, 2, false, 'card'], ['plai-flaghunt', 3, 2, false, 'scanner'],
    ['plai-sonic', 8, 2, false], ['plai-sonic', 8, 3, true], ['plai-sonic', 8, 8, true], ['plai-sonic', 8, 9, false],
]);

it('applies the approved minimum through the authorized admin action without changing registration history', function (string $slug, int $previous, int $maximum, string $description, string $expectedDescription): void {
    $admin = User::factory()->admin()->withTwoFactor()->create(['email_verified_at' => now()]);
    $event = Event::factory()->published()->create(['year' => 2027]);
    $competition = Competition::factory()->create(['event_id' => $event->id, 'slug' => $slug, 'status' => CompetitionStatus::Published,
        'registration_type' => 'team', 'minimum_members' => $previous, 'maximum_members' => $maximum,
        'maximum_members_includes_leader' => true, 'teacher_advisor_required' => true, 'registration_enabled' => true,
        'description' => $description]);
    $registration = Registration::factory()->create(['competition_id' => $competition->id, 'status' => RegistrationStatus::Submitted, 'submitted_at' => now()]);
    $document = RegistrationDocument::factory()->create(['registration_id' => $registration->id, 'competition_id' => $competition->id]);
    $beforeRegistration = $registration->fresh()->getAttributes();
    $beforeDocument = $document->fresh()->getAttributes();
    $beforeCompetition = collect($competition->fresh()->getAttributes())->except(['minimum_members', 'description', 'updated_at'])->all();
    $other = Competition::factory()->create(['event_id' => $event->id, 'slug' => 'plai-clash', 'minimum_members' => 5, 'maximum_members' => 5]);
    Filament\Facades\Filament::setCurrentPanel(Filament\Facades\Filament::getPanel('admin'));

    Livewire\Livewire::actingAs($admin)->test(ViewCompetition::class, ['record' => $competition->id])
        ->callAction('applyApprovedMinimum2027')->assertHasNoActionErrors()
        ->assertNotified('Minimum 2 peserta diterapkan');

    expect($competition->fresh()->minimum_members)->toBe(2)
        ->and($competition->fresh()->maximum_members)->toBe($maximum)
        ->and($competition->fresh()->registration_enabled)->toBeTrue()
        ->and($competition->fresh()->description)->toBe($expectedDescription)
        ->and($registration->fresh()->status)->toBe(RegistrationStatus::Submitted)
        ->and($registration->fresh()->getAttributes())->toBe($beforeRegistration)
        ->and($document->fresh()->getAttributes())->toBe($beforeDocument)
        ->and(collect($competition->fresh()->getAttributes())->except(['minimum_members', 'description', 'updated_at'])->all())->toBe($beforeCompetition)
        ->and($other->fresh()->minimum_members)->toBe(5)
        ->and(AdminAudit::query()->where('action', 'competition.minimum_roster_revised')->where('subject_id', $competition->id)->where('user_id', $admin->id)->exists())->toBeTrue();
})->with([
    ['plai-flaghunt', 3, 3, 'Tiga peserta dalam satu tim memecahkan tantangan.', 'Tim beranggotakan 2–3 peserta memecahkan tantangan.'],
    ['plaithon', 4, 5, 'Tim beranggotakan 4–5 peserta mengembangkan solusi.', 'Tim beranggotakan 2–5 peserta mengembangkan solusi.'],
]);

it('rejects roster changes without admin two-factor confirmation or with unexpected settings', function (): void {
    $event = Event::factory()->published()->create(['year' => 2027]);
    $competition = Competition::factory()->create(['event_id' => $event->id, 'slug' => 'plai-flaghunt', 'registration_type' => 'team',
        'minimum_members' => 3, 'maximum_members' => 3, 'maximum_members_includes_leader' => true,
        'teacher_advisor_required' => true, 'description' => 'Tiga peserta dalam satu tim mengikuti lomba.']);
    $unconfirmed = User::factory()->admin()->create();
    expect(fn () => app(ManageCompetition::class)->applyApprovedMinimum2027($unconfirmed, $competition))
        ->toThrow(AuthorizationException::class);
    $admin = User::factory()->admin()->withTwoFactor()->create();
    $competition->forceFill(['maximum_members' => 4])->save();
    expect(fn () => app(ManageCompetition::class)->applyApprovedMinimum2027($admin, $competition))
        ->toThrow(HttpException::class);
    expect($competition->fresh()->minimum_members)->toBe(3);
});

it('does not overwrite a description that differs from the reviewed source', function (): void {
    $admin = User::factory()->admin()->withTwoFactor()->create();
    $event = Event::factory()->published()->create(['year' => 2027]);
    $competition = Competition::factory()->create(['event_id' => $event->id, 'slug' => 'plaithon', 'registration_type' => 'team',
        'minimum_members' => 4, 'maximum_members' => 5, 'maximum_members_includes_leader' => true,
        'teacher_advisor_required' => true, 'description' => 'Deskripsi khusus yang perlu ditinjau.']);

    expect(fn () => app(ManageCompetition::class)->applyApprovedMinimum2027($admin, $competition))
        ->toThrow(HttpException::class);
    expect($competition->fresh()->minimum_members)->toBe(4)
        ->and($competition->fresh()->description)->toBe('Deskripsi khusus yang perlu ditinjau.');
});

it('rolls back the minimum if the audit cannot be saved', function (): void {
    $admin = User::factory()->admin()->withTwoFactor()->create();
    $event = Event::factory()->published()->create(['year' => 2027]);
    $competition = Competition::factory()->create(['event_id' => $event->id, 'slug' => 'plai-flaghunt', 'registration_type' => 'team',
        'minimum_members' => 3, 'maximum_members' => 3, 'maximum_members_includes_leader' => true,
        'teacher_advisor_required' => true, 'description' => 'Tiga peserta dalam satu tim mengikuti lomba.']);

    AdminAudit::creating(fn () => throw new RuntimeException('Audit unavailable'));
    try {
        expect(fn () => app(ManageCompetition::class)->applyApprovedMinimum2027($admin, $competition))->toThrow(RuntimeException::class, 'Audit unavailable');
    } finally {
        AdminAudit::flushEventListeners();
    }

    expect($competition->fresh()->minimum_members)->toBe(3)
        ->and(AdminAudit::query()->where('action', 'competition.minimum_roster_revised')->exists())->toBeFalse();
});

it('does not show success when the action returns without a saved change and audit', function (): void {
    $admin = User::factory()->admin()->withTwoFactor()->create();
    $event = Event::factory()->published()->create(['year' => 2027]);
    $competition = Competition::factory()->create(['event_id' => $event->id, 'slug' => 'plai-flaghunt', 'registration_type' => 'team',
        'minimum_members' => 3, 'maximum_members' => 3, 'maximum_members_includes_leader' => true,
        'teacher_advisor_required' => true, 'description' => 'Tiga peserta dalam satu tim mengikuti lomba.']);

    $this->mock(ManageCompetition::class, fn ($mock) => $mock->shouldReceive('applyApprovedMinimum2027')->once()->andReturn(null));
    Filament\Facades\Filament::setCurrentPanel(Filament\Facades\Filament::getPanel('admin'));
    Livewire\Livewire::actingAs($admin)->test(ViewCompetition::class, ['record' => $competition->id])
        ->callAction('applyApprovedMinimum2027')
        ->assertNotified('Perubahan belum terverifikasi')
        ->assertNotNotified('Minimum 2 peserta diterapkan');

    expect($competition->fresh()->minimum_members)->toBe(3);
});
