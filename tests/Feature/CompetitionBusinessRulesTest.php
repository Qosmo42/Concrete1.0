<?php

namespace Tests\Feature;

use App\Actions\Registrations\StartRegistration;
use App\Actions\Registrations\SubmitRegistration;
use App\Actions\Registrations\VerifySchoolConsent;
use App\Enums\CompetitionStatus;
use App\Enums\MemberRole;
use App\Enums\RegistrationStatus;
use App\Enums\RegistrationType;
use App\Enums\SchoolLevel;
use App\Models\Competition;
use App\Models\CompetitionRequirement;
use App\Models\Event;
use App\Models\Registration;
use App\Models\RegistrationDocument;
use App\Models\RegistrationMember;
use App\Models\User;
use App\Notifications\RegistrationSubmittedNotification;
use App\Services\Documents\DocumentScanner;
use App\Services\RegistrationAvailability;
use Database\Seeders\CompetitionBusinessRulesSeeder;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\ValidationException;
use Tests\Support\LegalFixtures;
use Tests\TestCase;

class CompetitionBusinessRulesTest extends TestCase
{
    use DatabaseTransactions;

    public function test_registration_window_uses_inclusive_open_and_exclusive_close(): void
    {
        $event = Event::factory()->published()->create(['year' => 2027, 'registration_privacy_approved' => true, 'published_at' => '2026-12-01 00:00:00+07:00']);
        $competition = $this->readyCompetition($event, [
            'registration_opens_at' => '2026-12-10 00:00:00+07:00',
            'registration_closes_at' => '2027-01-10 00:00:00+07:00',
        ])->load('event');
        try {
            Carbon::setTestNow('2026-12-09 23:59:59+07:00');
            $this->assertFalse(app(RegistrationAvailability::class)->forCompetition($competition)['available']);
            Carbon::setTestNow('2026-12-10 00:00:00+07:00');
            $this->assertTrue(app(RegistrationAvailability::class)->forCompetition($competition)['available']);
            Carbon::setTestNow('2027-01-09 23:59:59+07:00');
            $this->assertTrue(app(RegistrationAvailability::class)->forCompetition($competition)['available']);
            Carbon::setTestNow('2027-01-10 00:00:00+07:00');
            $this->assertFalse(app(RegistrationAvailability::class)->forCompetition($competition)['available']);
        } finally {
            Carbon::setTestNow();
        }
    }

    public function test_unlimited_capacity_with_null_quota_is_valid_but_does_not_bypass_activation_gates(): void
    {
        $event = Event::factory()->published()->create([
            'year' => 2027,
            'registration_privacy_approved' => true,
        ]);
        $competition = $this->readyCompetition($event);
        $availability = app(RegistrationAvailability::class)->forCompetition($competition->load('event'));

        $this->assertSame('unlimited', $competition->quota_policy);
        $this->assertNull($competition->quota);
        $this->assertTrue($availability['available']);

        $competition->forceFill(['registration_enabled' => false])->save();
        $closed = app(RegistrationAvailability::class)->forCompetition($competition->fresh()->load('event'));
        $this->assertFalse($closed['available']);
        $this->assertStringContainsString('diaktifkan', mb_strtolower($closed['reason'] ?? ''));
    }

    public function test_submission_counts_only_main_roster_against_maximum_and_records_status_history(): void
    {
        LegalFixtures::publish();
        Notification::fake();
        $event = Event::factory()->published()->create([
            'year' => 2027,
            'registration_privacy_approved' => true,
        ]);
        $competition = $this->readyCompetition($event, [
            'maximum_members' => 5,
            'maximum_members_includes_leader' => true,
            'teacher_advisor_required' => true,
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

        RegistrationMember::factory()->leader()->create([
            'registration_id' => $registration->id,
            'full_name' => 'Ketua Uji',
            'school_name' => 'SMK Contoh',
            'school_level' => SchoolLevel::SMK,
            'nisn' => '0000000001',
            'sort_order' => 0,
        ]);
        foreach (range(1, 4) as $order) {
            RegistrationMember::factory()->create([
                'registration_id' => $registration->id,
                'full_name' => 'Anggota '.$order,
                'school_name' => 'SMK Contoh',
                'school_level' => SchoolLevel::SMK,
                'nisn' => '000000001'.$order,
                'member_role' => MemberRole::Member,
                'sort_order' => $order,
            ]);
        }
        RegistrationMember::factory()->create([
            'registration_id' => $registration->id,
            'full_name' => 'Guru Pembimbing',
            'nip' => '1980010100000001',
            'member_role' => MemberRole::Advisor,
            'sort_order' => 5,
        ]);

        $delegation = $competition->requirements()->where('name', 'Surat Delegasi Sekolah')->sole();
        Storage::fake('participant-private');
        $document = RegistrationDocument::factory()->create([
            'registration_id' => $registration->id,
            'competition_id' => $competition->id,
            'competition_requirement_id' => $delegation->id,
        ]);
        Storage::disk('participant-private')->put($document->file_path, "%PDF-1.7\nSynthetic school delegation test file\n%%EOF");

        $submitted = app(SubmitRegistration::class)->handle($registration);

        $this->assertSame(RegistrationStatus::Submitted, $submitted->status);
        $this->assertSame(6, $submitted->members()->count());
        $this->assertDatabaseHas('registration_status_histories', [
            'registration_id' => $registration->id,
            'from_status' => 'draft',
            'to_status' => 'submitted',
            'actor_user_id' => $user->id,
        ]);
        Notification::assertSentTo($user, RegistrationSubmittedNotification::class);
    }

    public function test_one_per_account_policy_rejects_a_second_registration_for_the_same_competition(): void
    {
        $event = Event::factory()->published()->create([
            'year' => 2027,
            'registration_privacy_approved' => true,
        ]);
        $competition = $this->readyCompetition($event, [
            'duplicate_registration_policy' => 'one_per_account_per_competition',
        ]);
        $user = User::factory()->create(['email_verified_at' => now()]);
        Registration::factory()->create([
            'competition_id' => $competition->id,
            'user_id' => $user->id,
            'status' => RegistrationStatus::Submitted,
            'submitted_at' => now(),
        ]);

        $this->expectException(ValidationException::class);

        app(StartRegistration::class)->handle($user, $competition);
    }

    public function test_one_per_account_policy_rejects_a_second_competition_in_the_same_edition(): void
    {
        $event = Event::factory()->published()->create(['year' => 2027, 'registration_privacy_approved' => true]);
        $first = $this->readyCompetition($event, ['duplicate_registration_policy' => 'one_per_account_per_competition']);
        $second = $this->readyCompetition($event, ['duplicate_registration_policy' => 'one_per_account_per_competition']);
        $user = User::factory()->create(['email_verified_at' => now()]);
        Registration::factory()->create([
            'competition_id' => $first->id,
            'user_id' => $user->id,
            'status' => RegistrationStatus::Submitted,
            'submitted_at' => now(),
        ]);

        $this->expectException(ValidationException::class);
        app(StartRegistration::class)->handle($user, $second);
    }

    public function test_business_rules_seeder_is_idempotent_and_keeps_activation_and_finalist_selection_off(): void
    {
        $event = Event::factory()->create(['year' => 2027]);
        foreach (['plai-flaghunt', 'plai-clash', 'plaithon', 'plai-sonic'] as $slug) {
            Competition::factory()->create(['event_id' => $event->id, 'slug' => $slug]);
        }

        $this->seed(CompetitionBusinessRulesSeeder::class);
        $firstRequirementCount = CompetitionRequirement::query()->count();
        CompetitionRequirement::query()->where('name', 'Proposal Inovasi')->update([
            'description' => 'Catatan yang ditetapkan administrator.',
            'is_required' => false,
        ]);
        $this->seed(CompetitionBusinessRulesSeeder::class);

        $this->assertSame($firstRequirementCount, CompetitionRequirement::query()->count());
        $this->assertDatabaseHas('competition_requirements', [
            'name' => 'Proposal Inovasi',
            'description' => 'Catatan yang ditetapkan administrator.',
            'is_required' => false,
        ]);
        $this->assertDatabaseHas('competitions', [
            'event_id' => $event->id,
            'slug' => 'plaithon',
            'registration_fee_idr' => 0,
            'quota_policy' => 'unconfigured',
            'quota' => null,
            'maximum_members' => 5,
            'minimum_members' => 2,
            'finalist_limit' => 10,
            'registration_enabled' => false,
            'finalist_selection_enabled' => false,
        ]);
        $this->assertDatabaseHas('competitions', [
            'event_id' => $event->id,
            'slug' => 'plai-clash',
            'minimum_members' => 5,
            'maximum_members' => 5,
            'maximum_members_includes_leader' => true,
            'substitute_limit' => 1,
            'substitutes_required' => false,
            'substitute_documents_required' => true,
            'game_id_required' => true,
            'server_zone_id_required' => true,
        ]);
        $this->assertDatabaseHas('competitions', [
            'event_id' => $event->id,
            'slug' => 'plai-sonic',
            'minimum_members' => 3,
            'maximum_members' => 8,
            'finalist_limit' => 10,
            'instrument_roles_required' => true,
        ]);
        $this->assertDatabaseMissing('competition_requirements', [
            'name' => 'Video Penampilan Band',
        ]);
    }

    private function readyCompetition(Event $event, array $overrides = []): Competition
    {
        $scanner = \Mockery::mock(DocumentScanner::class);
        $scanner->shouldReceive('isAvailable')->andReturn(true);
        $this->app->instance(DocumentScanner::class, $scanner);

        $competition = Competition::factory()->create(array_merge([
            'event_id' => $event->id,
            'status' => CompetitionStatus::Published,
            'registration_type' => RegistrationType::Team,
            'registration_fee_idr' => 0,
            'quota_policy' => 'unlimited',
            'quota' => null,
            'team_size_configured' => true,
            'minimum_members_configured' => true,
            'eligibility_configured' => true,
            'eligible_school_levels' => ['sma', 'smk', 'ma', 'sederajat'],
            'duplicate_registration_policy' => 'multiple_per_account_per_competition',
            'registration_requirements_confirmed' => true,
            'maximum_members' => null,
            'maximum_members_includes_leader' => null,
            'teacher_advisor_required' => false,
            'game_id_required' => false,
            'instrument_roles_required' => false,
            'registration_enabled' => true,
            'minimum_members' => null,
            'registration_opens_at' => now()->subHour(),
            'registration_closes_at' => now()->addDay(),
        ], $overrides));
        CompetitionRequirement::factory()->create([
            'competition_id' => $competition->id,
            'name' => 'Surat Delegasi Sekolah',
            'type' => 'document',
            'applies_to' => 'registration',
            'is_required' => true,
            'allowed_mime_types' => ['application/pdf'],
            'maximum_file_size_kb' => 20480,
        ]);

        return $competition;
    }
}
