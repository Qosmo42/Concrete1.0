<?php

use App\Actions\Registrations\SubmitRegistration;
use App\Models\Competition;
use App\Models\Event;
use App\Models\LegalDocumentVersion;
use App\Models\ParticipantConsent;
use App\Models\Registration;
use App\Models\TermsAcceptance;
use App\Models\User;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Illuminate\Validation\ValidationException;

uses(DatabaseTransactions::class);

it('requires current legal acceptance even when submission is called directly', function (): void {
    $event = Event::factory()->published()->create(['year' => 2028]);
    $competition = Competition::factory()->create(['event_id' => $event->id]);
    $participant = User::factory()->create();
    $registration = Registration::factory()->create(['competition_id' => $competition->id, 'user_id' => $participant->id]);
    try {
        app(SubmitRegistration::class)->handle($registration);
        $this->fail('Submission without published legal documents was accepted.');
    } catch (ValidationException $exception) {
        expect($exception->errors())->toHaveKey('legal');
    }
    $admin = User::factory()->admin()->withTwoFactor()->create();
    foreach (['privacy', 'terms'] as $type) {
        $document = LegalDocumentVersion::query()->where('type', $type)->firstOrFail();
        $document->effective_date = now('Asia/Jakarta')->subDay()->toDateString();
        $document->save();
        $document->publish($admin);
    }
    try {
        app(SubmitRegistration::class)->handle($registration);
        $this->fail('Submission without participant acceptance was accepted.');
    } catch (ValidationException $exception) {
        expect($exception->errors())->toHaveKey('legal');
    }
    $privacy = LegalDocumentVersion::current('privacy');
    $terms = LegalDocumentVersion::current('terms');
    ParticipantConsent::create(['user_id' => $participant->id, 'privacy_policy_version' => $privacy->version, 'legal_document_version_id' => $privacy->id, 'accepted_at' => now()]);
    TermsAcceptance::create(['user_id' => $participant->id, 'terms_version' => $terms->version, 'legal_document_version_id' => $terms->id, 'accepted_at' => now()]);
    try {
        app(SubmitRegistration::class)->handle($registration);
        $this->fail('Draft competition must not accept submissions.');
    } catch (ValidationException $exception) {
        expect($exception->errors())->toHaveKey('registration')->not->toHaveKey('legal');
    }
});
