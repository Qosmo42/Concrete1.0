<?php

namespace App\Models;

use Database\Factories\RegistrationDocumentFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Carbon;

/**
 * Stores metadata for files on private storage; never expose file paths through public serialization.
 *
 * @property int $id
 * @property int $registration_id
 * @property int $competition_id
 * @property int $competition_requirement_id
 * @property int|null $registration_member_id
 * @property string $disk
 * @property string $file_path
 * @property string $original_filename
 * @property string $mime_type
 * @property int $file_size
 * @property string|null $sha256
 * @property string $upload_status
 * @property string $security_status
 * @property string $review_status
 * @property string|null $review_notes
 * @property Carbon|null $uploaded_at
 * @property Carbon|null $created_at
 */
#[Fillable(['registration_id', 'competition_id', 'competition_requirement_id', 'registration_member_id', 'disk', 'file_path', 'original_filename', 'mime_type', 'file_size', 'sha256', 'upload_status', 'security_status', 'review_status', 'reviewed_by', 'security_checked_at', 'reviewed_at', 'review_notes', 'uploaded_at', 'removed_at'])]
class RegistrationDocument extends Model
{
    /** @use HasFactory<RegistrationDocumentFactory> */
    use HasFactory;

    protected function casts(): array
    {
        return [
            'file_size' => 'integer',
            'security_checked_at' => 'immutable_datetime',
            'reviewed_at' => 'immutable_datetime',
            'uploaded_at' => 'immutable_datetime',
            'removed_at' => 'immutable_datetime',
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

    /** @return BelongsTo<RegistrationMember, $this> */
    public function member(): BelongsTo
    {
        return $this->belongsTo(RegistrationMember::class, 'registration_member_id');
    }

    /** @return BelongsTo<User, $this> */
    public function reviewer(): BelongsTo
    {
        return $this->belongsTo(User::class, 'reviewed_by');
    }

    /** @return HasMany<RegistrationDocumentVersion, $this> */
    public function versions(): HasMany
    {
        return $this->hasMany(RegistrationDocumentVersion::class);
    }
}
