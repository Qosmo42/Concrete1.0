<?php

use App\Enums\CompetitionStatus;
use App\Enums\RegistrationType;
use App\Models\Competition;
use App\Models\CompetitionRequirement;
use App\Models\Event;
use App\Models\Registration;
use App\Models\User;
use App\Services\Documents\DocumentScanner;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\Support\LegalFixtures;

uses(RefreshDatabase::class);

it('applies the same requirement and closure gates on public pages and participant registration summaries', function (): void {
    $this->mock(DocumentScanner::class)->shouldReceive('isAvailable')->andReturn(true);
    $event = Event::factory()->published()->create(['year' => 2027, 'slug' => 'plai-collectiva-2027', 'registration_privacy_approved' => true]);
    $competition = Competition::factory()->create([
        'event_id' => $event->id, 'slug' => 'plai-flaghunt', 'status' => CompetitionStatus::Published,
        'registration_type' => RegistrationType::Team, 'registration_fee_idr' => 0,
        'quota_policy' => 'unlimited', 'quota' => null, 'team_size_configured' => true,
        'minimum_members_configured' => true, 'eligibility_configured' => true,
        'eligible_school_levels' => ['sma'], 'duplicate_registration_policy' => 'multiple_per_account_per_competition',
        'registration_requirements_confirmed' => true, 'minimum_members' => 2, 'maximum_members' => 2,
        'maximum_members_includes_leader' => true, 'teacher_advisor_required' => true,
        'substitute_limit' => 0, 'substitutes_required' => false, 'substitute_documents_required' => false, 'registration_enabled' => true,
        'registration_opens_at' => now()->subHour(), 'registration_closes_at' => now()->addDay(),
    ]);
    foreach ([
        ['Surat Delegasi Sekolah', 'registration', ['application/pdf'], 20480],
        ['Pas Foto Peserta', 'participant', ['image/jpeg', 'image/png'], 2048],
        ['Kartu Pelajar Peserta', 'participant', ['application/pdf', 'image/jpeg', 'image/png'], 5120],
        ['Pas Foto Guru Pendamping', 'advisor', ['image/jpeg', 'image/png'], 2048],
    ] as [$name, $scope, $types, $size]) {
        CompetitionRequirement::factory()->create(['competition_id' => $competition->id, 'name' => $name,
            'type' => 'document', 'applies_to' => $scope, 'is_required' => true,
            'allowed_mime_types' => $types, 'maximum_file_size_kb' => $size]);
    }
    $participant = User::factory()->create(['email_verified_at' => now()]);

    LegalFixtures::accept($participant);
    Registration::factory()->create(['user_id' => $participant->id, 'competition_id' => $competition->id, 'status' => 'draft']);

    $this->get('/')->assertInertia(fn (Assert $page) => $page->where('competitions.0.registrationAvailable', true));
    $this->get('/competitions')->assertInertia(fn (Assert $page) => $page->where('competitions.0.registrationAvailable', true));
    $this->get('/competitions/'.$competition->slug)->assertInertia(fn (Assert $page) => $page->where('competition.registrationAvailable', true));
    $this->actingAs($participant)->get(route('participant.registrations.index'))->assertInertia(fn (Assert $page) => $page->where('registrations.0.canContinue', true));

    $competition->requirements()->where('name', 'Pas Foto Peserta')->delete();
    $this->get('/')->assertInertia(fn (Assert $page) => $page->where('competitions.0.registrationAvailable', false));
    $this->get('/competitions/'.$competition->slug)->assertInertia(fn (Assert $page) => $page->where('competition.registrationAvailable', false));
    $this->get(route('participant.registrations.index'))->assertInertia(fn (Assert $page) => $page->where('registrations.0.canContinue', false));

    $event->forceFill(['officially_closed_at' => now(), 'officially_closed_by' => User::factory()->admin()->create()->id])->save();
    $this->get('/')->assertInertia(fn (Assert $page) => $page->where('competitions.0.registrationStatus', 'Pendaftaran ditutup'));
    $this->get(route('participant.registrations.index'))->assertInertia(fn (Assert $page) => $page->has('registrations', 0));
});
