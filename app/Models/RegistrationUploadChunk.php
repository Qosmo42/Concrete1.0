<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

#[Fillable(['upload_session_id', 'chunk_index', 'sha256', 'byte_size', 'storage_path'])]
class RegistrationUploadChunk extends Model
{
    public $timestamps = false;

    protected function casts(): array
    {
        return ['chunk_index' => 'integer', 'byte_size' => 'integer', 'created_at' => 'immutable_datetime'];
    }

    /** @return BelongsTo<RegistrationUploadSession, $this> */
    public function session(): BelongsTo
    {
        return $this->belongsTo(RegistrationUploadSession::class, 'upload_session_id');
    }
}
