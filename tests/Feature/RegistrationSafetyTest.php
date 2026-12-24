<?php

use App\Enums\CompetitionStatus;
use App\Enums\DocumentSecurityStatus;
use App\Enums\RegistrationType;
use App\Enums\RequirementScope;
use App\Enums\RequirementType;
use App\Models\Competition;
use App\Models\CompetitionRequirement;
use App\Models\Event;
use App\Models\LegalDocumentVersion;
use App\Models\User;
use App\Services\Documents\UnavailableDocumentScanner;
use App\Services\RegistrationAvailability;
use App\Support\ApplicableLegalDocuments;
use Illuminate\Foundation\Testing\DatabaseTransactions;

uses(DatabaseTransactions::class);

it('requires acceptance of published documents without environment configuration', function (): void {
    $admin = User::factory()->admin()->withTwoFactor()->create();
    foreach (['privacy', 'terms'] as $type) {
        $document = LegalDocumentVersion::query()->where('type', $type)->firstOrFail();
        $document->effective_date = now('Asia/Jakarta')->subDay()->toDateString();
        $document->save();
        $document->publish($admin);
    }
    expect(app(ApplicableLegalDocuments::class)->missing(User::factory()->create()))
        ->toBe(['privacy' => true, 'terms' => true]);
});

it('keeps the delegation PDF mandatory and unavailable scanners fail closed', function (): void {
    $event = Event::factory()->published()->create(['year' => 2027]);
    $competition = Competition::factory()->create([
        'event_id' => $event->id, 'status' => CompetitionStatus::Published, 'registration_type' => RegistrationType::Team,
        'minimum_members' => 3, 'maximum_members' => 3, 'team_size_configured' => true,
        'minimum_members_configured' => true, 'maximum_members_includes_leader' => true,
        'quota_policy' => 'unlimited', 'quota' => null, 'eligibility_configured' => true,
        'eligible_school_levels' => ['sma'], 'duplicate_registration_policy' => 'one_per_account_per_competition',
        'registration_requirements_confirmed' => true, 'registration_enabled' => true,
        'registration_opens_at' => now()->subDay(), 'registration_closes_at' => now()->addDay(),
    ]);
    $availability = app(RegistrationAvailability::class);
    expect($availability->forCompetition($competition)['available'])->toBeFalse();
    CompetitionRequirement::query()->create([
        'competition_id' => $competition->id, 'name' => 'Surat Delegasi Sekolah', 'type' => RequirementType::Document,
        'applies_to' => RequirementScope::Registration, 'is_required' => true,
        'allowed_mime_types' => ['application/pdf'], 'maximum_file_size_kb' => 20480,
    ]);
    expect($availability->forCompetition($competition)['available'])->toBeTrue()
        ->and((new UnavailableDocumentScanner)->inspect('/nonexistent'))->toBe(DocumentSecurityStatus::Unavailable);
});
