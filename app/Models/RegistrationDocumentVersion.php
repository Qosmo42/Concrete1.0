<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

#[Fillable(['registration_document_id', 'replaced_by_user_id', 'sha256', 'mime_type', 'file_size', 'replaced_at'])]
class RegistrationDocumentVersion extends Model
{
    public $timestamps = false;

    protected function casts(): array
    {
        return ['file_size' => 'integer', 'replaced_at' => 'immutable_datetime'];
    }

    /** @return BelongsTo<RegistrationDocument, $this> */
    public function document(): BelongsTo
    {
        return $this->belongsTo(RegistrationDocument::class, 'registration_document_id');
    }
}
