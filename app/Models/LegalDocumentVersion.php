<?php

namespace App\Models;

use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rule;

/** @property CarbonImmutable|null $effective_date */
#[Fillable(['type', 'title', 'version', 'content', 'effective_date'])]
class LegalDocumentVersion extends Model
{
    protected function casts(): array
    {
        return ['effective_date' => 'immutable_date', 'published_at' => 'immutable_datetime'];
    }

    public static function current(string $type): ?self
    {
        return self::query()->where('type', $type)->whereNotNull('published_at')
            ->where('published_at', '<=', now())
            ->whereDate('effective_date', '<=', now('Asia/Jakarta')->toDateString())
            ->orderByDesc('effective_date')->orderByDesc('published_at')->orderByDesc('id')->first();
    }

    /** @param array<string, mixed> $input */
    public static function saveDraft(User $actor, array $input, ?self $existing = null): self
    {
        abort_unless($actor->canAccessAdministration(), 403);
        $data = Validator::make($input, [
            'type' => ['required', Rule::in(['privacy', 'terms', 'school_consent'])],
            'title' => ['required', 'string', 'max:255'],
            'version' => ['required', 'string', 'max:80', Rule::unique('legal_document_versions')->where('type', $input['type'] ?? null)->ignore($existing?->id)],
            'content' => ['required', 'string'],
            'effective_date' => ['required', 'date_format:Y-m-d'],
        ])->validate();

        return DB::transaction(function () use ($actor, $data, $existing): self {
            $document = $existing === null ? new self : self::query()->lockForUpdate()->findOrFail($existing->id);
            abort_if($document->published_at !== null, 409);
            $document->fill($data)->save();
            AdminAudit::create(['user_id' => $actor->id, 'action' => $existing === null ? 'legal_document.created' : 'legal_document.updated',
                'subject_type' => self::class, 'subject_id' => $document->id]);

            return $document;
        });
    }

    public function publish(User $actor): void
    {
        abort_unless($actor->canAccessAdministration(), 403);

        DB::transaction(function () use ($actor): void {
            $document = self::query()->lockForUpdate()->findOrFail($this->id);
            if ($document->published_at !== null || $document->effective_date === null || trim($document->content) === '') {
                throw new \LogicException('Only complete draft legal documents can be published.');
            }
            $document->forceFill(['published_at' => now(), 'approved_by' => $actor->id])->save();
            if (in_array($document->type, ['privacy', 'terms'], true)) {
                $table = $document->type === 'privacy' ? 'participant_consents' : 'terms_acceptances';
                $versionColumn = $document->type === 'privacy' ? 'privacy_policy_version' : 'terms_version';
                DB::table($table)->whereNull('legal_document_version_id')
                    ->where($versionColumn, $document->version)
                    ->where('content_sha256', hash('sha256', $document->content))
                    ->update(['legal_document_version_id' => $document->id]);
            } elseif ($document->type !== 'school_consent') {
                throw new \LogicException('Unsupported legal document type.');
            }
            AdminAudit::create(['user_id' => $actor->id, 'action' => 'legal_document.published',
                'subject_type' => self::class, 'subject_id' => $document->id]);
        });
        $this->refresh();
    }
}
