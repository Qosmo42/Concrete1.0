<?php

namespace App\Support;

use App\Models\LegalDocumentVersion;
use App\Models\ParticipantConsent;
use App\Models\TermsAcceptance;
use App\Models\User;
use Illuminate\Database\Eloquent\Builder;

class ApplicableLegalDocuments
{
    /** @return array{privacy: ?LegalDocumentVersion, terms: ?LegalDocumentVersion} */
    public function current(): array
    {
        return ['privacy' => LegalDocumentVersion::current('privacy'), 'terms' => LegalDocumentVersion::current('terms')];
    }

    /** @return array{privacy: bool, terms: bool} */
    public function missing(User $user): array
    {
        $documents = $this->current();

        return [
            'privacy' => $documents['privacy'] === null || ! $this->accepted(ParticipantConsent::query(), $user, $documents['privacy'], 'privacy_policy_version'),
            'terms' => $documents['terms'] === null || ! $this->accepted(TermsAcceptance::query(), $user, $documents['terms'], 'terms_version'),
        ];
    }

    /**
     * @template TModel of \Illuminate\Database\Eloquent\Model
     *
     * @param  Builder<TModel>  $query
     */
    private function accepted(Builder $query, User $user, LegalDocumentVersion $document, string $versionColumn): bool
    {
        return $query->where('user_id', $user->id)->where(function (Builder $query) use ($document, $versionColumn): void {
            $query->where('legal_document_version_id', $document->id)
                ->orWhere(function (Builder $query) use ($document, $versionColumn): void {
                    $query->whereNull('legal_document_version_id')->where($versionColumn, $document->version)
                        ->where('content_sha256', hash('sha256', $document->content));
                });
        })->exists();
    }
}
