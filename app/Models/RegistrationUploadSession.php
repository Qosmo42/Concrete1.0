<?php

namespace App\Models;

use App\Enums\UploadSessionStatus;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Carbon;

/**
 * @property UploadSessionStatus $status
 * @property Carbon $expires_at
 * @property int $expected_size
 * @property int $chunk_size
 * @property int $expected_chunks
 * @property string $original_filename
 */
#[Fillable(['id', 'registration_id', 'competition_id', 'competition_requirement_id', 'registration_member_id', 'user_id', 'original_filename', 'expected_size', 'expected_sha256', 'chunk_size', 'expected_chunks', 'status', 'expires_at', 'completed_at'])]
class RegistrationUploadSession extends Model
{
    public $incrementing = false;

    protected $keyType = 'string';

    protected function casts(): array
    {
        return [
            'status' => UploadSessionStatus::class,
            'expected_size' => 'integer',
            'chunk_size' => 'integer',
            'expected_chunks' => 'integer',
            'expires_at' => 'immutable_datetime',
            'completed_at' => 'immutable_datetime',
        ];
    }

    /** @return BelongsTo<Registration, $this> */
    public function registration(): BelongsTo
    {
        return $this->belongsTo(Registration::class);
    }

    /** @return BelongsTo<CompetitionRequirement, $this> */
    public function requirement(): BelongsTo
    {
        return $this->belongsTo(CompetitionRequirement::class, 'competition_requirement_id');
    }

    /** @return HasMany<RegistrationUploadChunk, $this> */
    public function chunks(): HasMany
    {
        return $this->hasMany(RegistrationUploadChunk::class, 'upload_session_id');
    }
}
