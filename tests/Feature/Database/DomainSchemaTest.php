<?php

namespace Tests\Feature\Database;

use App\Enums\AnnouncementStatus;
use App\Enums\CompetitionStatus;
use App\Enums\EventStatus;
use App\Enums\MemberRole;
use App\Enums\RegistrationStatus;
use App\Enums\RegistrationType;
use App\Enums\RequirementScope;
use App\Enums\RequirementType;
use App\Enums\SchoolLevel;
use App\Enums\UserRole;
use App\Models\Announcement;
use App\Models\Competition;
use App\Models\CompetitionRequirement;
use App\Models\Event;
use App\Models\Registration;
use App\Models\RegistrationDocument;
use App\Models\RegistrationMember;
use App\Models\Timeline;
use App\Models\User;
use Database\Seeders\DatabaseSeeder;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class DomainSchemaTest extends TestCase
{
    use RefreshDatabase;

    public function test_new_users_default_to_participant_and_role_is_not_mass_assignable(): void
    {
        $user = User::factory()->create();

        $this->assertSame(UserRole::Participant, $user->role);

        $user->fill(['role' => UserRole::Admin->value]);
        $user->save();

        $this->assertSame(UserRole::Participant, $user->fresh()->role);
        $this->assertSame(UserRole::Admin, User::factory()->admin()->create()->role);
    }

    public function test_event_and_competition_relationships_and_visibility_are_scoped(): void
    {
        $publishedEvent = Event::factory()->published()->create();
        $publishedCompetition = Competition::factory()->create([
            'event_id' => $publishedEvent->id,
            'status' => CompetitionStatus::Published,
        ]);
        $draftEvent = Event::factory()->create();
        Competition::factory()->create([
            'event_id' => $draftEvent->id,
            'status' => CompetitionStatus::Published,
        ]);

        $this->assertCount(1, Event::publiclyVisible()->get());
        $this->assertSame($publishedEvent->id, $publishedCompetition->event->id);
        $this->assertSame($publishedCompetition->id, Competition::publiclyVisible()->sole()->id);
        $this->assertFalse($publishedCompetition->hasCompleteRegistrationConfiguration());
    }

    public function test_event_year_is_unique_and_competition_slug_is_unique_per_event(): void
    {
        $event = Event::factory()->create(['year' => 2026]);

        $this->expectException(QueryException::class);
        Event::factory()->create(['year' => $event->year]);
    }

    public function test_competition_slug_can_repeat_between_events_but_not_within_one_event(): void
    {
        $firstEvent = Event::factory()->create();
        $secondEvent = Event::factory()->create();

        Competition::factory()->create(['event_id' => $firstEvent->id, 'slug' => 'ctf']);
        Competition::factory()->create(['event_id' => $secondEvent->id, 'slug' => 'ctf']);

        $this->expectException(QueryException::class);
        Competition::factory()->create(['event_id' => $firstEvent->id, 'slug' => 'ctf']);
    }

    public function test_database_rejects_invalid_event_and_competition_date_ranges(): void
    {
        $this->expectException(QueryException::class);
        Event::factory()->create([
            'start_at' => '2026-12-10 10:00:00+07',
            'end_at' => '2026-12-09 10:00:00+07',
        ]);
    }

    public function test_database_rejects_invalid_competition_team_size_and_registration_period(): void
    {
        $this->expectException(QueryException::class);
        Competition::factory()->create([
            'registration_type' => RegistrationType::Team,
            'minimum_members' => 5,
            'maximum_members' => 2,
            'registration_opens_at' => '2026-12-10 10:00:00+07',
            'registration_closes_at' => '2026-12-09 10:00:00+07',
        ]);
    }

    public function test_registration_has_an_opaque_code_owner_and_allows_multiple_entries(): void
    {
        $user = User::factory()->create();
        $competition = Competition::factory()->create();
        $first = Registration::factory()->create([
            'user_id' => $user->id,
            'competition_id' => $competition->id,
        ]);
        $second = Registration::factory()->create([
            'user_id' => $user->id,
            'competition_id' => $competition->id,
        ]);

        $this->assertSame($user->id, $first->user->id);
        $this->assertCount(2, $user->registrations);
        $this->assertSame(RegistrationStatus::Draft, $first->status);
        $this->assertMatchesRegularExpression('/^[A-Z0-9]{20}$/', $first->registration_code);
        $this->assertNotSame((string) $first->id, $first->registration_code);
        $this->assertNotSame($first->registration_code, $second->registration_code);

        $first->fill([
            'user_id' => User::factory()->create()->id,
            'status' => RegistrationStatus::Approved->value,
            'reviewed_by' => $user->id,
        ])->save();

        $this->assertSame($user->id, $first->fresh()->user_id);
        $this->assertSame(RegistrationStatus::Draft, $first->fresh()->status);
    }

    public function test_review_states_require_an_existing_reviewer_and_review_timestamp(): void
    {
        $this->expectException(QueryException::class);
        Registration::factory()->create([
            'status' => RegistrationStatus::Approved,
            'submitted_at' => now(),
        ]);
    }

    public function test_registration_members_cast_school_and_member_enums_and_allow_only_one_leader(): void
    {
        $registration = Registration::factory()->create();
        $leader = RegistrationMember::factory()->for($registration)->leader()->atSchoolLevel(SchoolLevel::SMK)->create();

        $this->assertSame(MemberRole::Leader, $leader->member_role);
        $this->assertSame(SchoolLevel::SMK, $leader->school_level);
        $this->assertSame($registration->id, $leader->registration->id);

        $this->expectException(QueryException::class);
        RegistrationMember::factory()->for($registration)->leader()->create();
    }

    public function test_requirement_enums_and_mime_list_are_cast(): void
    {
        $requirement = CompetitionRequirement::factory()->create([
            'type' => RequirementType::Document,
            'applies_to' => RequirementScope::Member,
            'allowed_mime_types' => ['application/pdf'],
        ]);

        $this->assertSame(RequirementType::Document, $requirement->type);
        $this->assertSame(RequirementScope::Member, $requirement->applies_to);
        $this->assertSame(['application/pdf'], $requirement->allowed_mime_types);
    }

    public function test_document_requirement_and_registration_must_share_a_competition(): void
    {
        $registration = Registration::factory()->create();
        $otherCompetitionRequirement = CompetitionRequirement::factory()->create();

        $this->expectException(QueryException::class);
        RegistrationDocument::factory()->create([
            'registration_id' => $registration->id,
            'competition_requirement_id' => $otherCompetitionRequirement->id,
        ]);
    }

    public function test_document_member_must_belong_to_the_same_registration(): void
    {
        $registration = Registration::factory()->create();
        $otherRegistrationMember = RegistrationMember::factory()->create();
        $requirement = CompetitionRequirement::factory()->create([
            'competition_id' => $registration->competition_id,
        ]);

        $this->expectException(QueryException::class);
        RegistrationDocument::factory()->create([
            'registration_id' => $registration->id,
            'competition_requirement_id' => $requirement->id,
            'registration_member_id' => $otherRegistrationMember->id,
        ]);
    }

    public function test_competition_specific_timeline_must_belong_to_the_same_event(): void
    {
        $competition = Competition::factory()->create();
        $otherEvent = Event::factory()->create();

        $this->expectException(QueryException::class);
        Timeline::factory()->create([
            'event_id' => $otherEvent->id,
            'competition_id' => $competition->id,
        ]);
    }

    public function test_competition_specific_announcement_must_belong_to_the_same_event(): void
    {
        $competition = Competition::factory()->create();
        $otherEvent = Event::factory()->create();

        $this->expectException(QueryException::class);
        Announcement::factory()->create([
            'event_id' => $otherEvent->id,
            'competition_id' => $competition->id,
        ]);
    }

    public function test_public_announcements_require_a_published_event_and_reached_publication_time(): void
    {
        $event = Event::factory()->published()->create();
        $visible = Announcement::factory()->published()->create(['event_id' => $event->id]);
        Announcement::factory()->create(['event_id' => $event->id]);

        $this->assertSame($visible->id, Announcement::publiclyVisible()->sole()->id);
        $this->assertSame(AnnouncementStatus::Published, $visible->status);
    }

    public function test_historical_registration_references_restrict_owner_deletion(): void
    {
        $registration = Registration::factory()->create();

        $this->expectException(QueryException::class);
        $registration->user->delete();
    }

    public function test_historical_registration_references_restrict_event_deletion(): void
    {
        $registration = Registration::factory()->create();

        $this->expectException(QueryException::class);
        $registration->competition->event->delete();
    }

    public function test_valid_registration_document_metadata_keeps_related_rows_consistent(): void
    {
        $registration = Registration::factory()->create();
        $member = RegistrationMember::factory()->for($registration)->create();
        $requirement = CompetitionRequirement::factory()->create([
            'competition_id' => $registration->competition_id,
            'type' => RequirementType::Document,
            'applies_to' => RequirementScope::Member,
        ]);

        $document = RegistrationDocument::factory()->create([
            'registration_id' => $registration->id,
            'competition_requirement_id' => $requirement->id,
            'registration_member_id' => $member->id,
        ]);

        $this->assertSame($registration->id, $document->registration->id);
        $this->assertSame($requirement->id, $document->requirement->id);
        $this->assertSame($member->id, $document->member->id);
        $this->assertSame('participant-private', $document->disk);
    }

    public function test_database_seeder_is_idempotent_and_scopes_business_rules_to_the_2027_edition(): void
    {
        $this->seed(DatabaseSeeder::class);
        $requirementCount = CompetitionRequirement::query()->count();
        $this->seed(DatabaseSeeder::class);

        $event = Event::query()->where('year', 2026)->sole();
        $officialEvent = Event::query()->where('year', 2027)->sole();

        $this->assertSame('PLAI COLLECTIVA', $event->name);
        $this->assertSame(2026, $event->year);
        $this->assertSame(EventStatus::Draft, $event->status);
        $this->assertSame(4, $event->competitions()->count());
        $this->assertSame(CompetitionStatus::Draft, $event->competitions()->first()->status);
        $this->assertNull($event->competitions()->first()->registration_type);
        $this->assertNull($event->competitions()->first()->quota);
        $this->assertSame(0, CompetitionRequirement::query()->whereIn('competition_id', $event->competitions()->select('id'))->count());
        $this->assertGreaterThan(0, CompetitionRequirement::query()->whereIn('competition_id', $officialEvent->competitions()->select('id'))->count());
        $this->assertSame($requirementCount, CompetitionRequirement::query()->count());
        $this->assertSame(0, User::query()->count());
    }
}
