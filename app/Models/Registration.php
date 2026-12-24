<?php

namespace App\Models;

use App\Enums\RegistrationStatus;
use Database\Factories\RegistrationFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Carbon;
use Illuminate\Support\Str;

/**
 * @property int $id
 * @property int $competition_id
 * @property int $user_id
 * @property string $registration_code
 * @property RegistrationStatus $status
 * @property Carbon|null $submitted_at
 * @property Carbon|null $reviewed_at
 */
#[Fillable(['competition_id', 'team_name', 'contact_email', 'contact_phone', 'school_name', 'province', 'regency_city', 'school_address', 'province_code', 'regency_code', 'audition_drive_url'])]
class Registration extends Model
{
    /** @use HasFactory<RegistrationFactory> */
    use HasFactory;

    /** @param Builder<Registration> $query
     * @return Builder<Registration>
     */
    public function scopeRetentionAccessible(Builder $query): Builder
    {
        return $query->whereNull('processing_restricted_at')
            ->whereHas('competition.event', fn (Builder $event) => $event->whereNull('officially_closed_at'));
    }

    protected function casts(): array
    {
        return [
            'status' => RegistrationStatus::class,
            'submitted_at' => 'datetime',
            'reviewed_at' => 'datetime',
            'retention_processed_at' => 'datetime',
            'school_consent_declared_at' => 'datetime',
            'processing_restricted_at' => 'datetime',
            'legal_hold_until' => 'datetime',
            'audition_drive_reviewed_at' => 'datetime',
            'participation_agreed_at' => 'datetime',
        ];
    }

    protected static function booted(): void
    {
        static::creating(function (Registration $registration): void {
            if (blank($registration->registration_code)) {
                $registration->registration_code = Str::upper(Str::random(20));
            }
        });
    }

    /** @return BelongsTo<Competition, $this> */
    public function competition(): BelongsTo
    {
        return $this->belongsTo(Competition::class);
    }

    /** @return BelongsTo<User, $this> */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /** @return BelongsTo<User, $this> */
    public function reviewer(): BelongsTo
    {
        return $this->belongsTo(User::class, 'reviewed_by');
    }

    /** @return HasMany<RegistrationMember, $this> */
    public function members(): HasMany
    {
        return $this->hasMany(RegistrationMember::class);
    }

    /** @return HasMany<RegistrationDocument, $this> */
    public function documents(): HasMany
    {
        return $this->hasMany(RegistrationDocument::class);
    }

    /** @return HasMany<RegistrationStatusHistory, $this> */
    public function statusHistory(): HasMany
    {
        return $this->hasMany(RegistrationStatusHistory::class);
    }

    /** @return HasMany<AdminAudit, $this> */
    public function adminAudits(): HasMany
    {
        return $this->hasMany(AdminAudit::class, 'subject_id')->where('subject_type', self::class);
    }

    /** @return HasMany<RegistrationUploadSession, $this> */
    public function uploadSessions(): HasMany
    {
        return $this->hasMany(RegistrationUploadSession::class);
    }
}
