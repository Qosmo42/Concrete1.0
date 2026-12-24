<?php

namespace Tests\Support;

use App\Models\LegalDocumentVersion;
use App\Models\ParticipantConsent;
use App\Models\TermsAcceptance;
use App\Models\User;

class LegalFixtures
{
    public static function publish(): void
    {
        $admin = User::factory()->admin()->withTwoFactor()->create();
        foreach (['privacy', 'terms', 'school_consent'] as $type) {
            $document = LegalDocumentVersion::query()->where('type', $type)->firstOrFail();
            if ($document->published_at !== null) {
                continue;
            }
            $document->effective_date = now('Asia/Jakarta')->subDay()->toDateString();
            $document->save();
            $document->publish($admin);
        }
    }

    public static function accept(User $user): void
    {
        self::publish();
        $privacy = LegalDocumentVersion::current('privacy');
        $terms = LegalDocumentVersion::current('terms');
        ParticipantConsent::create(['user_id' => $user->id, 'privacy_policy_version' => $privacy->version, 'legal_document_version_id' => $privacy->id, 'accepted_at' => now()]);
        TermsAcceptance::create(['user_id' => $user->id, 'terms_version' => $terms->version, 'legal_document_version_id' => $terms->id, 'accepted_at' => now()]);
    }
}
