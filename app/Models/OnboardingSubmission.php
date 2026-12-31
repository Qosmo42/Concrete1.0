<?php

namespace App\Models;

use App\Support\Bee2BixConstants;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Support\Str;

class OnboardingSubmission extends Model
{
    public const STATUS_PENDING = 'pending';
    public const STATUS_APPROVED = 'approved';
    public const STATUS_REJECTED = 'rejected';

    protected $fillable = [
        'reference_id',
        'business_name',
        'owner_name',
        'personal_contact',
        'personal_email',
        'business_logo',
        'industry_type',
        'custom_industry',
        'location_address',
        'business_contact',
        'business_email',
        'selected_plan',
        'status',
        'review_notes',
        'reviewed_by',
        'reviewed_at',
    ];

    protected function casts(): array
    {
        return [
            'reviewed_at' => 'datetime',
        ];
    }

    protected static function booted(): void
    {
        static::creating(function (OnboardingSubmission $submission): void {
            if (blank($submission->reference_id)) {
                $submission->reference_id = self::generateReferenceId();
            }

            if (blank($submission->status)) {
                $submission->status = self::STATUS_PENDING;
            }
        });
    }

    public static function generateReferenceId(): string
    {
        do {
            $reference = 'B2B-' . strtoupper(Str::random(6));
        } while (self::where('reference_id', $reference)->exists());

        return $reference;
    }

    public function getResolvedIndustryAttribute(): string
    {
        if (
            $this->industry_type === Bee2BixConstants::OTHER_INDUSTRY_OPTION
            && filled($this->custom_industry)
        ) {
            return (string) $this->custom_industry;
        }

        return (string) $this->industry_type;
    }

    public function reviewer(): BelongsTo
    {
        return $this->belongsTo(User::class, 'reviewed_by');
    }

    public function distributor(): HasOne
    {
        return $this->hasOne(Distributor::class);
    }
}
