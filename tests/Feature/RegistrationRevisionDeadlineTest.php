<?php

use App\Enums\RegistrationStatus;
use App\Models\Competition;
use App\Models\Event;
use App\Models\Registration;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Schema;

uses(RefreshDatabase::class);
afterEach(fn () => Carbon::setTestNow());

it('allows roster changes only in draft or an open requested revision', function (): void {
    Carbon::setTestNow(Carbon::parse('2027-01-09 23:59:59', 'Asia/Jakarta'));
    $user = User::factory()->create();
    $competition = Competition::factory()->create([
        'revision_deadline_at' => Carbon::parse('2027-01-10 00:00:00', 'Asia/Jakarta'),
    ]);
    $registration = Registration::factory()->create(['competition_id' => $competition->id, 'user_id' => $user->id]);
    $member = $registration->members()->create(['full_name' => 'Peserta Uji', 'member_role' => 'member', 'sort_order' => 1]);

    expect($user->can('update', $registration))->toBeTrue()
        ->and($user->can('update', $member))->toBeTrue();

    $registration->forceFill(['status' => RegistrationStatus::Submitted, 'submitted_at' => now()])->save();
    expect($user->can('update', $registration))->toBeFalse()
        ->and($user->can('update', $member))->toBeFalse();

    $registration->forceFill(['status' => RegistrationStatus::RevisionRequired, 'reviewed_by' => $user->id, 'reviewed_at' => now()])->save();
    expect($user->can('update', $registration))->toBeTrue()
        ->and($user->can('update', $member))->toBeTrue();

    Carbon::setTestNow(Carbon::parse('2027-01-10 00:00:00', 'Asia/Jakarta'));
    expect($user->can('update', $registration))->toBeFalse()
        ->and($user->can('update', $member))->toBeFalse();
});

it('stores additive retention metadata and computes the maximum deadline from official closure', function (): void {
    expect(Schema::hasColumns('events', ['officially_closed_at', 'officially_closed_by']))->toBeTrue()
        ->and(Schema::hasColumns('registrations', ['retention_processed_at', 'legal_hold_until', 'legal_hold_reason']))->toBeTrue();

    $event = Event::factory()->create();
    expect($event->retentionDeadlineAt())->toBeNull();

    $event->forceFill([
        'officially_closed_at' => Carbon::parse('2027-03-01 12:00:00', 'Asia/Jakarta'),
        'officially_closed_by' => User::factory()->create()->id,
    ])->save();
    expect($event->fresh()->retentionDeadlineAt()?->toIso8601String())
        ->toBe(Carbon::parse('2027-03-31 12:00:00', 'Asia/Jakarta')->toIso8601String());
});
