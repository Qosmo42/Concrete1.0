<?php

use App\Models\AdminAudit;
use App\Models\Competition;
use App\Models\Event;
use App\Models\Registration;
use Database\Seeders\OfficialEventInformationSeeder;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Artisan;

uses(RefreshDatabase::class);

it('refuses synchronization when the isolated test database marker is missing', function () {
    if (DB::selectOne('select current_user as role')->role !== 'collectiva_test') {
        $this->markTestSkipped('This check applies to the dedicated local test role.');
    }

    $this->seed(OfficialEventInformationSeeder::class);
    $plan = reviewedPlan();
    DB::statement('COMMENT ON DATABASE plai_collectiva_test IS NULL');
    try {
        $this->artisan('app:sync-event-information', ['--apply' => true, '--plan' => $plan])->assertFailed();
    } finally {
        $nonce = getenv('PLAI_TEST_CLUSTER_NONCE') ?: '';
        $marker = 'collectiva-isolated-test-v1'.($nonce !== '' ? ':'.$nonce : '');
        DB::statement('COMMENT ON DATABASE plai_collectiva_test IS '.DB::getPdo()->quote($marker));
    }
});

function reviewedPlan(bool $createMissing = false): string
{
    Artisan::call('app:sync-event-information', ['--dry-run' => true, '--create-missing' => $createMissing]);
    preg_match('/Plan identifier: ([a-f0-9]{64})/', Artisan::output(), $matches);

    return $matches[1];
}

it('previews without writes and synchronizes only the selected edition idempotently', function () {
    $historic = Event::factory()->create(['year' => 2026]);
    $old = Competition::factory()->create(['event_id' => $historic->id, 'slug' => 'plaithon', 'maximum_members' => 2]);
    $this->seed(OfficialEventInformationSeeder::class);
    $event = Event::where('year', 2027)->sole();
    $competition = $event->competitions()->where('slug', 'plaithon')->sole();
    $registration = Registration::factory()->create(['competition_id' => $competition->id]);

    $this->artisan('app:sync-event-information', ['--edition' => '2027', '--dry-run' => true])->assertSuccessful();
    expect($competition->fresh()->minimum_members)->toBeNull();
    $this->artisan('app:sync-event-information', ['--edition' => '2027', '--apply' => true, '--plan' => reviewedPlan()])->assertSuccessful();
    $this->artisan('app:sync-event-information', ['--edition' => '2027', '--apply' => true, '--plan' => reviewedPlan()])->assertSuccessful();
    expect($competition->fresh()->minimum_members)->toBe(2)
        ->and($competition->fresh()->maximum_members)->toBe(5)
        ->and($competition->fresh()->registration_enabled)->toBeFalse()
        ->and($old->fresh()->maximum_members)->toBe(2);
    $this->assertDatabaseHas('registrations', ['id' => $registration->id, 'competition_id' => $competition->id]);
    $this->assertDatabaseHas('admin_audits', [
        'user_id' => null,
        'action' => 'event_information.synchronized',
        'subject_id' => $event->id,
    ]);
});

it('blocks applying roster changes when submitted registrations conflict', function () {
    $this->seed(OfficialEventInformationSeeder::class);
    $competition = Competition::where('slug', 'plaithon')->sole();
    Registration::factory()->create(['competition_id' => $competition->id, 'status' => 'submitted', 'submitted_at' => now()]);
    $this->artisan('app:sync-event-information', ['--apply' => true, '--plan' => reviewedPlan()])
        ->expectsOutputToContain('registrations requiring review: 1')
        ->assertFailed();
    expect($competition->fresh()->minimum_members)->toBeNull();
    $this->assertDatabaseMissing('admin_audits', [
        'action' => 'event_information.synchronized',
    ]);
});

it('provisions a separate draft edition only in the isolated database', function () {
    $historic = Event::factory()->create(['year' => 2026]);
    $this->artisan('app:sync-event-information', ['--dry-run' => true, '--create-missing' => true])->assertSuccessful();
    expect(Event::where('year', 2027)->exists())->toBeFalse();
    $this->artisan('app:sync-event-information', ['--apply' => true, '--create-missing' => true, '--plan' => reviewedPlan(true)])->assertSuccessful();
    $event = Event::where('year', 2027)->sole();
    expect($event->status->value)->toBe('draft')
        ->and($event->competitions()->count())->toBe(4)
        ->and($event->timelines()->count())->toBe(14)
        ->and($event->competitions()->where('registration_enabled', true)->count())->toBe(0)
        ->and($event->competitions()->where('quota_policy', 'unlimited')->count())->toBe(4)
        ->and($historic->fresh()->year)->toBe(2026);
    $this->artisan('app:sync-event-information', ['--apply' => true, '--create-missing' => true, '--plan' => reviewedPlan(true)])->assertSuccessful();
    expect(Event::where('year', 2027)->count())->toBe(1)->and($event->timelines()->count())->toBe(14);
});

it('rejects a stale reviewed plan without writes', function () {
    $this->seed(OfficialEventInformationSeeder::class);
    $plan = reviewedPlan();
    $competition = Competition::where('slug', 'plaithon')->sole();
    $competition->update(['short_description' => 'Changed by administrator']);
    $this->artisan('app:sync-event-information', ['--apply' => true, '--plan' => $plan])->assertFailed();
    expect($competition->fresh()->minimum_members)->toBeNull();
    $this->assertDatabaseMissing('admin_audits', ['action' => 'event_information.synchronized']);
});

it('preserves administrator descriptions and refuses conflicting synchronization', function () {
    $this->seed(OfficialEventInformationSeeder::class);
    $competition = Competition::where('slug', 'plaithon')->sole();
    $competition->update(['description' => 'Approved administrator content']);
    $plan = reviewedPlan();
    $this->artisan('app:sync-event-information', ['--apply' => true, '--plan' => $plan])->assertFailed();
    expect($competition->fresh()->description)->toBe('Approved administrator content')
        ->and($competition->fresh()->minimum_members)->toBeNull();
    $this->assertDatabaseMissing('admin_audits', ['action' => 'event_information.synchronized']);
});

it('populates missing approved descriptions without replacing finite capacity', function () {
    $this->seed(OfficialEventInformationSeeder::class);
    $competition = Competition::where('slug', 'plaithon')->sole();
    $competition->forceFill(['description' => null, 'quota_policy' => 'finite', 'quota' => 24])->save();
    $this->artisan('app:sync-event-information', ['--apply' => true, '--plan' => reviewedPlan()])->assertSuccessful();
    expect($competition->fresh()->description)->toContain('teknologi')
        ->and($competition->fresh()->quota_policy)->toBe('finite')
        ->and($competition->fresh()->quota)->toBe(24)
        ->and($competition->fresh()->finalist_limit)->toBe(10);
});

it('creates missing and updates previously synchronized timeline entries while preserving manual entries', function () {
    $this->seed(OfficialEventInformationSeeder::class);
    $event = Event::where('year', 2027)->sole();
    $webinar = $event->timelines()->where('sync_key', 'plaithon_webinar')->sole();
    $webinar->forceFill(['starts_at' => '2027-01-06 00:00:00+07:00'])->save();
    $webinar->forceFill(['sync_fingerprint' => $webinar->fresh()->syncFingerprint()])->save();
    $event->timelines()->where('sync_key', 'registration_close')->delete();
    $manual = $event->timelines()->create(['title' => 'Agenda panitia', 'starts_at' => '2027-01-02 00:00:00+07:00']);
    $this->artisan('app:sync-event-information', ['--dry-run' => true])->assertSuccessful();
    expect($event->timelines()->count())->toBe(14);
    $this->artisan('app:sync-event-information', ['--apply' => true, '--plan' => reviewedPlan()])->assertSuccessful();
    expect($event->timelines()->count())->toBe(15)
        ->and($webinar->fresh()->starts_at->setTimezone('Asia/Jakarta')->toDateString())->toBe('2027-01-07')
        ->and($webinar->fresh()->competition_id)->toBe(Competition::where('slug', 'plaithon')->sole()->id)
        ->and($manual->fresh()->title)->toBe('Agenda panitia');
    $this->artisan('app:sync-event-information', ['--apply' => true, '--plan' => reviewedPlan()])->assertSuccessful();
    expect($event->timelines()->count())->toBe(15)
        ->and($event->timelines()->orderBy('starts_at')->first()->starts_at->setTimezone('Asia/Jakarta')->toDateString())->toBe('2026-12-10');
});

it('rejects edited official timelines and stale timeline plans without partial updates', function () {
    $this->seed(OfficialEventInformationSeeder::class);
    $event = Event::where('year', 2027)->sole();
    $webinar = $event->timelines()->where('sync_key', 'plaithon_webinar')->sole();
    $plan = reviewedPlan();
    $webinar->update(['title' => 'Perubahan panitia']);
    $this->artisan('app:sync-event-information', ['--apply' => true, '--plan' => $plan])->assertFailed();
    $this->artisan('app:sync-event-information', ['--apply' => true, '--plan' => reviewedPlan()])->assertFailed();
    expect($webinar->fresh()->title)->toBe('Perubahan panitia')
        ->and(Competition::where('slug', 'plaithon')->sole()->minimum_members)->toBeNull();
    $this->assertDatabaseMissing('admin_audits', ['action' => 'event_information.synchronized']);
});

it('rejects duplicate official timeline identities within an edition', function () {
    $this->seed(OfficialEventInformationSeeder::class);
    $event = Event::where('year', 2027)->sole();
    expect(fn () => $event->timelines()->create([
        'title' => 'Duplicate',
        'sync_key' => 'plaithon_webinar',
    ]))->toThrow(QueryException::class);
});

it('rolls back timeline and competition changes when the audit write fails', function () {
    $this->seed(OfficialEventInformationSeeder::class);
    $event = Event::where('year', 2027)->sole();
    $event->forceFill(['organizer' => null])->save();
    $competition = Competition::where('slug', 'plaithon')->sole();
    $competition->forceFill(['public_content' => null, 'content_sync_fingerprint' => null])->save();
    $registration = Registration::factory()->create(['competition_id' => $competition->id]);
    $event->timelines()->where('sync_key', 'registration_close')->delete();
    $plan = reviewedPlan();
    AdminAudit::creating(fn () => throw new RuntimeException('Synthetic audit failure'));
    try {
        expect(fn () => Artisan::call('app:sync-event-information', ['--apply' => true, '--plan' => $plan]))
            ->toThrow(RuntimeException::class, 'Synthetic audit failure');
    } finally {
        AdminAudit::flushEventListeners();
    }
    expect($event->timelines()->where('sync_key', 'registration_close')->exists())->toBeFalse()
        ->and($event->fresh()->organizer)->toBeNull()
        ->and($competition->fresh()->minimum_members)->toBeNull()
        ->and($competition->fresh()->public_content)->toBeNull()
        ->and($registration->fresh()->status->value)->toBe('draft');
    $this->assertDatabaseMissing('admin_audits', ['action' => 'event_information.synchronized']);
});

it('rejects a production environment even when the connection uses the isolated test database', function () {
    $this->seed(OfficialEventInformationSeeder::class);
    $plan = reviewedPlan();
    app()->instance('env', 'production');
    try {
        $this->artisan('app:sync-event-information', ['--apply' => true, '--plan' => $plan])->assertFailed();
    } finally {
        app()->instance('env', 'testing');
    }
    expect(Competition::where('slug', 'plaithon')->sole()->minimum_members)->toBeNull();
    $this->assertDatabaseMissing('admin_audits', ['action' => 'event_information.synchronized']);
});

it('does not treat a local environment or an unbound permit as authority for a test-named database', function () {
    $this->seed(OfficialEventInformationSeeder::class);
    $plan = reviewedPlan();
    app()->instance('env', 'local');
    try {
        $this->artisan('app:sync-event-information', [
            '--apply' => true,
            '--plan' => $plan,
            '--authorization-file' => '/tmp/nonexistent-release-permit.json',
        ])->assertFailed();
    } finally {
        app()->instance('env', 'testing');
    }
    expect(Competition::where('slug', 'plaithon')->sole()->minimum_members)->toBeNull();
    $this->assertDatabaseMissing('admin_audits', ['action' => 'event_information.synchronized']);
});
