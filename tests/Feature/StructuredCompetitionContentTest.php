<?php

use App\Actions\Competitions\SaveDraftPublicContent;
use App\Models\Competition;
use App\Models\Event;
use App\Models\User;
use App\Support\OfficialCompetitionContent;
use Database\Seeders\OfficialEventInformationSeeder;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Artisan;
use Inertia\Testing\AssertableInertia as Assert;

uses(RefreshDatabase::class);

it('provisions the four editions of official content with valid judging stages', function () {
    $this->seed(OfficialEventInformationSeeder::class);
    $event = Event::where('year', 2027)->sole();
    foreach (OfficialCompetitionContent::definitions() as $slug => $expected) {
        $competition = $event->competitions()->where('slug', $slug)->sole();
        expect($competition->public_content)->toEqual($expected);
        OfficialCompetitionContent::validate($competition->public_content);
    }
    $sonic = $event->competitions()->where('slug', 'plai-sonic')->sole()->public_content;
    expect(array_column($sonic['judging'], 'id'))->toBe(['audition', 'final']);
    expect($event->competitions()->where('slug', 'plai-flaghunt')->sole()->public_content['judging'])->toBe([]);
});

it('rejects invalid totals and duplicate criterion identities', function () {
    $content = OfficialCompetitionContent::definitions()['plaithon'];
    $content['judging'][0]['criteria'][0]['weight'] = 29;
    expect(fn () => OfficialCompetitionContent::validate($content))->toThrow(InvalidArgumentException::class);
    $content = OfficialCompetitionContent::definitions()['plaithon'];
    $content['judging'][0]['criteria'][1]['id'] = $content['judging'][0]['criteria'][0]['id'];
    expect(fn () => OfficialCompetitionContent::validate($content))->toThrow(InvalidArgumentException::class);
});

it('protects modified structured content and rolls back all planned changes', function () {
    $this->seed(OfficialEventInformationSeeder::class);
    $event = Event::where('year', 2027)->sole();
    $competition = $event->competitions()->where('slug', 'plaithon')->sole();
    $content = $competition->public_content;
    $content['sections'][0]['title'] = 'Diubah panitia';
    $competition->forceFill(['public_content' => $content])->save();
    $event->timelines()->where('sync_key', 'registration_close')->delete();
    Artisan::call('app:sync-event-information', ['--dry-run' => true]);
    preg_match('/Plan identifier: ([a-f0-9]{64})/', Artisan::output(), $matches);
    $this->artisan('app:sync-event-information', ['--apply' => true, '--plan' => $matches[1]])->assertFailed();
    expect($competition->fresh()->public_content['sections'][0]['title'])->toBe('Diubah panitia')
        ->and($event->timelines()->where('sync_key', 'registration_close')->exists())->toBeFalse();
    $this->assertDatabaseMissing('admin_audits', ['action' => 'event_information.synchronized']);
});

it('exposes only verified structured content of publicly visible competitions', function () {
    $this->seed(OfficialEventInformationSeeder::class);
    $event = Event::where('year', 2027)->sole();
    $competition = $event->competitions()->where('slug', 'plaithon')->sole();
    $event->forceFill(['status' => 'published', 'published_at' => now()])->save();
    $competition->forceFill(['status' => 'published'])->save();
    $this->get('/competitions/plaithon')->assertInertia(fn (Assert $page) => $page
        ->where('competition.structuredContent.judging.0.id', 'final')
        ->where('competition.structuredContent.judging.0.criteria.0.weight', 30)
        ->missing('competition.content_sync_fingerprint'));
    $competition->forceFill(['content_sync_fingerprint' => str_repeat('0', 64)])->save();
    $this->get('/competitions/plaithon')->assertInertia(fn (Assert $page) => $page->where('competition.structuredContent', null));
});

it('restores missing structured content during existing edition synchronization', function () {
    $this->seed(OfficialEventInformationSeeder::class);
    $event = Event::where('year', 2027)->sole();
    $competition = $event->competitions()->where('slug', 'plaithon')->sole();
    $competition->forceFill(['public_content' => null, 'content_sync_fingerprint' => null])->save();
    Artisan::call('app:sync-event-information', ['--dry-run' => true]);
    preg_match('/Plan identifier: ([a-f0-9]{64})/', Artisan::output(), $matches);
    $this->artisan('app:sync-event-information', ['--apply' => true, '--plan' => $matches[1]])->assertSuccessful();
    expect($competition->fresh()->public_content)->toEqual(OfficialCompetitionContent::definitions()['plaithon']);
});

it('rejects a plan when structured content changes after review', function () {
    $this->seed(OfficialEventInformationSeeder::class);
    $competition = Competition::where('slug', 'plaithon')->sole();
    Artisan::call('app:sync-event-information', ['--dry-run' => true]);
    preg_match('/Plan identifier: ([a-f0-9]{64})/', Artisan::output(), $matches);
    $content = $competition->public_content;
    $content['sections'][0]['title'] = 'Diperbarui';
    $competition->forceFill(['public_content' => $content])->save();
    $this->artisan('app:sync-event-information', ['--apply' => true, '--plan' => $matches[1]])->assertFailed();
    expect($competition->fresh()->minimum_members)->toBeNull();
});

it('requires an administrator with confirmed two-factor to save validated content drafts', function () {
    $this->seed(OfficialEventInformationSeeder::class);
    $competition = Competition::where('slug', 'plaithon')->sole();
    $content = OfficialCompetitionContent::definitions()['plaithon'];
    $service = app(SaveDraftPublicContent::class);
    $participant = User::factory()->create();
    $adminWithoutTwoFactor = User::factory()->admin()->create();
    $admin = User::factory()->admin()->withTwoFactor()->create();
    expect(fn () => $service->handle($participant, $competition, $content))->toThrow(AuthorizationException::class);
    expect(fn () => $service->handle($adminWithoutTwoFactor, $competition, $content))->toThrow(AuthorizationException::class);
    $invalid = $content;
    $invalid['judging'][0]['criteria'][0]['weight'] = 29;
    expect(fn () => $service->handle($admin, $competition, $invalid))->toThrow(InvalidArgumentException::class);
    $service->handle($admin, $competition, $content);
    expect($competition->fresh()->content_sync_fingerprint)->toBeNull();
    $this->assertDatabaseHas('admin_audits', ['user_id' => $admin->id, 'action' => 'competition.content_drafted', 'subject_id' => $competition->id]);
});
