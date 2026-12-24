<?php

use App\Actions\Retention\ExecuteRetention;
use App\Actions\Retention\ManageRetention;
use App\Models\Competition;
use App\Models\CompetitionRequirement;
use App\Models\Event;
use App\Models\Registration;
use App\Models\RegistrationDocument;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

uses(RefreshDatabase::class);

function retentionAdmin(): User
{
    return User::factory()->create([
        'role' => 'admin',
        'two_factor_secret' => encrypt('test-secret'),
        'two_factor_confirmed_at' => now(),
    ]);
}

it('requires confirmed admin two factor and isolates an event preview', function (): void {
    $admin = retentionAdmin();
    $action = app(ManageRetention::class);
    $event = Event::factory()->create(['end_at' => now()->subDays(2)]);
    $other = Event::factory()->create();
    Registration::factory()->create(['competition_id' => Competition::factory()->create(['event_id' => $event->id])->id]);
    Registration::factory()->create(['competition_id' => Competition::factory()->create(['event_id' => $other->id])->id]);

    $action->close($admin, $event, now()->subDay()->toDateTimeString(), 'Test chair', 'Test confirmation');
    expect($event->fresh()->retentionDeadlineAt())->not->toBeNull()
        ->and($action->preview($admin, $event)['registrations'])->toBe(1)
        ->and($action->counts($event)['accounts_for_review'])->toBe(1)
        ->and(DB::table('retention_cases')->where('event_id', $event->id)->value('status'))->toBe('previewed');

    $closedRegistration = Registration::query()->whereHas('competition', fn ($query) => $query->where('event_id', $event->id))->firstOrFail();
    expect(Gate::forUser($closedRegistration->user)->allows('view', $closedRegistration))->toBeFalse();

    $this->actingAs($admin)->get('/admin-v2/data-retention')->assertOk();
    $this->actingAs(User::factory()->create())->get('/admin-v2/data-retention')->assertForbidden();
});

it('prepares an aggregate preview before the seven-day deadline without deleting data', function (): void {
    $admin = retentionAdmin();
    $event = Event::factory()->create(['end_at' => now()->subDays(25)]);
    $registration = Registration::factory()->create([
        'competition_id' => Competition::factory()->create(['event_id' => $event->id])->id,
    ]);
    app(ManageRetention::class)->close($admin, $event, now()->subDays(24)->toDateTimeString(), 'Test chair', 'Test confirmation');
    $this->artisan('retention:process')->assertExitCode(0);

    expect(DB::table('retention_cases')->where('event_id', $event->id)->value('status'))->toBe('previewed')
        ->and(Registration::query()->whereKey($registration->id)->exists())->toBeTrue();
});

it('keeps execution disabled by default and preserves held records in an isolated test database', function (): void {
    $admin = retentionAdmin();
    $event = Event::factory()->create(['end_at' => now()->subDays(32)]);
    $competition = Competition::factory()->create(['event_id' => $event->id]);
    $first = Registration::factory()->create(['competition_id' => $competition->id]);
    $held = Registration::factory()->create(['competition_id' => $competition->id]);
    $nextEdition = Event::factory()->create();
    $nextCompetition = Competition::factory()->create(['event_id' => $nextEdition->id]);
    $nextRegistration = Registration::factory()->create(['competition_id' => $nextCompetition->id, 'user_id' => $first->user_id]);
    config(['filesystems.disks.participant-private.root' => storage_path('framework/testing/disks/participant-private')]);
    Storage::fake('participant-private');
    $path = 'registrations/'.$first->id.'/document.pdf';
    Storage::disk('participant-private')->put($path, '%PDF-1.4 test');
    Storage::disk('participant-private')->put('.quarantine/registrations/'.$first->id.'/orphan.pdf', 'quarantined');
    RegistrationDocument::factory()->create(['registration_id' => $first->id, 'competition_id' => $competition->id, 'file_path' => $path]);
    $sessionId = (string) Str::uuid();
    $requirement = CompetitionRequirement::factory()->create(['competition_id' => $competition->id]);
    DB::table('registration_upload_sessions')->insert([
        'id' => $sessionId, 'registration_id' => $first->id, 'competition_id' => $competition->id,
        'competition_requirement_id' => $requirement->id, 'user_id' => $first->user_id,
        'original_filename' => 'temporary.pdf', 'expected_size' => 1, 'chunk_size' => 1,
        'expected_chunks' => 1, 'status' => 'uploading', 'expires_at' => now()->addDay(),
        'created_at' => now(), 'updated_at' => now(),
    ]);
    Storage::disk('participant-private')->put('.staging/'.$sessionId.'/chunks/0.part', 'x');
    DB::table('registration_upload_chunks')->insert([
        'upload_session_id' => $sessionId, 'chunk_index' => 0, 'sha256' => hash('sha256', 'x'),
        'byte_size' => 1, 'storage_path' => '.staging/'.$sessionId.'/chunks/0.part', 'created_at' => now(),
    ]);
    $action = app(ManageRetention::class);
    $action->close($admin, $event, now()->subDays(29)->toDateTimeString(), 'Test chair', 'Test confirmation');
    $action->hold($admin, $event, [
        'registration_id' => $held->id, 'reason' => 'Documented dispute', 'legal_basis' => 'Test basis',
        'custodian' => 'Test custodian', 'review_at' => now()->addWeek()->toDateTimeString(),
    ]);
    $action->preview($admin, $event);
    $action->approve($admin, $event, 'Test authorization');

    expect(fn () => app(ExecuteRetention::class)->handle($event))->toThrow(RuntimeException::class);
    config(['collectiva.retention.execution_enabled' => true]);
    $this->travel(2)->days();
    $report = app(ExecuteRetention::class)->handle($event);

    expect($report['verified'])->toBeTrue()
        ->and($report['active_exceptions'])->toBe(1)
        ->and(Registration::query()->whereKey($first->id)->exists())->toBeFalse()
        ->and(Registration::query()->whereKey($held->id)->exists())->toBeTrue()
        ->and(Registration::query()->whereKey($nextRegistration->id)->exists())->toBeTrue()
        ->and(User::query()->whereKey($first->user_id)->exists())->toBeTrue()
        ->and(Storage::disk('participant-private')->exists($path))->toBeFalse()
        ->and(Storage::disk('participant-private')->allFiles('.quarantine/registrations/'.$first->id))->toBe([])
        ->and(Storage::disk('participant-private')->allFiles('.staging/'.$sessionId))->toBe([]);
    $this->actingAs($admin)->get('/admin-v2/data-retention')->assertOk();
});

it('records a failed deletion and can retry after the unsafe path is corrected', function (): void {
    $admin = retentionAdmin();
    $event = Event::factory()->create(['end_at' => now()->subDays(32)]);
    $competition = Competition::factory()->create(['event_id' => $event->id]);
    $registration = Registration::factory()->create(['competition_id' => $competition->id]);
    $document = RegistrationDocument::factory()->create([
        'registration_id' => $registration->id, 'competition_id' => $competition->id,
        'file_path' => 'unscoped/test.pdf',
    ]);
    $action = app(ManageRetention::class);
    $action->close($admin, $event, now()->subDays(29)->toDateTimeString(), 'Test chair', 'Test confirmation');
    $action->preview($admin, $event);
    $action->approve($admin, $event, 'Test authorization');
    config(['collectiva.retention.execution_enabled' => true,
        'filesystems.disks.participant-private.root' => storage_path('framework/testing/disks/participant-private')]);
    Storage::fake('participant-private');
    $this->travel(2)->days();

    expect(fn () => app(ExecuteRetention::class)->handle($event))->toThrow(RuntimeException::class)
        ->and(DB::table('retention_cases')->where('event_id', $event->id)->value('status'))->toBe('failed')
        ->and(Registration::query()->whereKey($registration->id)->exists())->toBeTrue();

    $document->forceFill(['file_path' => 'registrations/'.$registration->id.'/safe.pdf'])->save();
    $report = app(ExecuteRetention::class)->handle($event);
    expect($report['verified'])->toBeTrue()
        ->and(Registration::query()->whereKey($registration->id)->exists())->toBeFalse();
});

it('requires identity assessment for an early subject request and preserves its evidence', function (): void {
    $admin = retentionAdmin();
    $event = Event::factory()->create(['end_at' => now()->subDay()]);
    $competition = Competition::factory()->create(['event_id' => $event->id]);
    $registration = Registration::factory()->create(['competition_id' => $competition->id]);
    $action = app(ManageRetention::class);
    $requestId = $action->recordRequest($admin, $event, [
        'registration_id' => $registration->id, 'requester_authority' => 'guardian',
        'channel_reference' => 'test-channel-1', 'received_at' => now()->toDateTimeString(),
    ]);
    expect(fn () => $action->assessRequest($admin, $event, $requestId, [
        'identity_verified' => false, 'decision' => 'approved', 'decision_reason' => 'Test',
    ]))->toThrow(ValidationException::class);

    $action->assessRequest($admin, $event, $requestId, [
        'identity_verified' => true, 'decision' => 'approved', 'decision_reason' => 'Identity and scope reviewed',
    ]);
    config(['collectiva.retention.execution_enabled' => true,
        'filesystems.disks.participant-private.root' => storage_path('framework/testing/disks/participant-private')]);
    Storage::fake('participant-private');
    $this->travel(3)->hours();
    $result = app(ExecuteRetention::class)->handleRequest($admin, $event, $requestId);
    $action->recordResponse($admin, $event, $requestId, 'test-response-1');

    expect($result['deleted'])->toBe(1)
        ->and(Registration::query()->whereKey($registration->id)->exists())->toBeFalse()
        ->and(DB::table('retention_requests')->where('id', $requestId)->value('registration_id'))->toBeNull()
        ->and(DB::table('retention_requests')->where('id', $requestId)->value('processed_at'))->not->toBeNull()
        ->and(DB::table('retention_requests')->where('id', $requestId)->value('response_reference'))->toBe('test-response-1');

    $action->close($admin, $event, now()->toDateTimeString(), 'Test chair', 'Test confirmation');
    $action->preview($admin, $event);
    $action->approve($admin, $event, 'Test authorization');
    $this->travel(31)->days();
    app(ExecuteRetention::class)->handle($event);
    expect(DB::table('retention_statistics')->where('event_id', $event->id)->value('registration_count'))->toBe(1);
});
