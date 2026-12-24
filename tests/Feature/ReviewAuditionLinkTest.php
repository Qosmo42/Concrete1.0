<?php

use App\Actions\ReviewRegistration;
use App\Models\Competition;
use App\Models\Event;
use App\Models\Registration;
use App\Models\User;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;

uses(RefreshDatabase::class);

it('records manual video link verification only for an authorized two-factor administrator', function (): void {
    $event = Event::factory()->create(['year' => 2027, 'slug' => 'plai-collectiva-2027']);
    $competition = Competition::factory()->create(['event_id' => $event->id, 'slug' => 'plai-sonic']);
    $registration = Registration::factory()->create(['competition_id' => $competition->id, 'status' => 'submitted', 'submitted_at' => now()]);
    $registration->forceFill(['audition_drive_url' => 'https://drive.google.com/file/d/ABCdef_123456/view'])->save();
    $unconfirmedAdmin = User::factory()->admin()->create();
    $admin = User::factory()->admin()->withTwoFactor()->create();
    expect(fn () => app(ReviewRegistration::class)->verifyAuditionLink($unconfirmedAdmin, $registration))->toThrow(AuthorizationException::class);
    app(ReviewRegistration::class)->verifyAuditionLink($admin, $registration);
    expect($registration->fresh()->audition_drive_reviewed_by)->toBe($admin->id)
        ->and($registration->fresh()->audition_drive_reviewed_at)->not->toBeNull()
        ->and(DB::table('admin_audits')->where('action', 'registration.audition_link_verified')->count())->toBe(1);
});
