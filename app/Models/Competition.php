<?php

namespace App\Models;

use App\Enums\CompetitionStatus;
use App\Enums\RegistrationType;
use App\Support\CompetitionWizardRules;
use Database\Factories\CompetitionFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Carbon;

/**
 * @property int $id
 * @property int $event_id
 * @property string $name
 * @property string $slug
 * @property RegistrationType|null $registration_type
 * @property CompetitionStatus $status
 * @property int|null $minimum_members
 * @property int|null $maximum_members
 * @property int|null $registration_fee_idr
 * @property int|null $quota
 * @property Carbon|null $registration_opens_at
 * @property Carbon|null $registration_closes_at
 * @property Carbon|null $revision_deadline_at
 * @property Carbon|null $competition_starts_at
 * @property Carbon|null $competition_ends_at
 * @property array<string, mixed>|null $public_content
 * @property string|null $content_sync_fingerprint
 */
#[Fillable(['event_id', 'name', 'slug', 'short_description', 'description', 'registration_type', 'registration_fee_idr', 'quota_policy', 'minimum_members', 'maximum_members', 'team_size_configured', 'minimum_members_configured', 'eligibility_configured', 'eligible_school_levels', 'duplicate_registration_policy', 'registration_requirements_confirmed', 'maximum_members_includes_leader', 'substitute_limit', 'substitutes_required', 'substitute_documents_required', 'teacher_advisor_required', 'game_id_required', 'server_zone_id_required', 'instrument_roles_required', 'revision_deadline_at', 'finalist_limit', 'finalist_selection_enabled', 'registration_enabled', 'quota', 'registration_opens_at', 'registration_closes_at', 'competition_starts_at', 'competition_ends_at', 'guidebook_path', 'status', 'sort_order'])]
class Competition extends Model
{
    /** @use HasFactory<CompetitionFactory> */
    use HasFactory;

    protected function casts(): array
    {
        return [
            'registration_type' => RegistrationType::class,
            'registration_fee_idr' => 'integer',
            'team_size_configured' => 'boolean',
            'minimum_members_configured' => 'boolean',
            'eligibility_configured' => 'boolean',
            'eligible_school_levels' => 'array',
            'registration_requirements_confirmed' => 'boolean',
            'maximum_members_includes_leader' => 'boolean',
            'substitute_limit' => 'integer',
            'substitutes_required' => 'boolean',
            'substitute_documents_required' => 'boolean',
            'teacher_advisor_required' => 'boolean',
            'game_id_required' => 'boolean',
            'server_zone_id_required' => 'boolean',
            'instrument_roles_required' => 'boolean',
            'revision_deadline_at' => 'datetime',
            'finalist_limit' => 'integer',
            'finalist_selection_enabled' => 'boolean',
            'registration_enabled' => 'boolean',
            'status' => CompetitionStatus::class,
            'minimum_members' => 'integer',
            'maximum_members' => 'integer',
            'quota' => 'integer',
            'registration_opens_at' => 'datetime',
            'registration_closes_at' => 'datetime',
            'competition_starts_at' => 'datetime',
            'competition_ends_at' => 'datetime',
            'sort_order' => 'integer',
            'public_content' => 'array',
        ];
    }

    /**
     * @param  Builder<Competition>  $query
     * @return Builder<Competition>
     */
    public function scopePubliclyVisible(Builder $query): Builder
    {
        return $query
            ->whereIn('status', [
                CompetitionStatus::Published->value,
                CompetitionStatus::Closed->value,
                CompetitionStatus::Cancelled->value,
            ])
            ->whereHas('event', fn (Builder $eventQuery) => $eventQuery->publiclyVisible());
    }

    /**
     * Check whether registration settings are complete; this does not authorize or open registration.
     */
    public function hasCompleteRegistrationConfiguration(bool $allowUnconfirmedRequirements = false): bool
    {
        if ($this->event?->slug === 'plai-collectiva-2027' && ! CompetitionWizardRules::matchesConfiguration($this)) {
            return false;
        }
        if ($this->event?->year === 2027 && $this->slug === 'plai-clash'
            && ($this->minimum_members !== 5 || $this->maximum_members !== 5
                || $this->substitute_limit !== 1 || $this->substitutes_required !== false
                || $this->game_id_required !== true || $this->server_zone_id_required !== true)) {
            return false;
        }

        if (
            $this->registration_type === null
            || $this->registration_opens_at === null
            || $this->registration_closes_at === null
            || ($this->quota_policy === 'unconfigured')
            || ($this->quota_policy === 'finite' && $this->quota === null)
            || ($this->quota_policy === 'unlimited' && $this->quota !== null)
        ) {
            return false;
        }

        if ($this->registration_type === RegistrationType::Team
            && (! $this->team_size_configured || ! $this->minimum_members_configured || ($this->maximum_members !== null && $this->maximum_members_includes_leader === null))) {
            return false;
        }

        if (! $this->eligibility_configured || empty($this->eligible_school_levels) || $this->duplicate_registration_policy === 'unconfigured' || (! $this->registration_requirements_confirmed && ! $allowUnconfirmedRequirements)) {
            return false;
        }

        if ($this->substitute_limit !== null && ($this->substitutes_required === null || $this->substitute_documents_required === null)) {
            return false;
        }

        return ! $this->game_id_required || $this->server_zone_id_required !== null;
    }

    public function isPubliclyVisible(): bool
    {
        return in_array($this->status, [
            CompetitionStatus::Published,
            CompetitionStatus::Closed,
            CompetitionStatus::Cancelled,
        ], true) && $this->event()->publiclyVisible()->exists();
    }

    /** @return BelongsTo<Event, $this> */
    public function event(): BelongsTo
    {
        return $this->belongsTo(Event::class);
    }

    /** @return HasMany<CompetitionRequirement, $this> */
    public function requirements(): HasMany
    {
        return $this->hasMany(CompetitionRequirement::class);
    }

    /** @return HasMany<Registration, $this> */
    public function registrations(): HasMany
    {
        return $this->hasMany(Registration::class);
    }

    /** @return HasMany<Timeline, $this> */
    public function timelines(): HasMany
    {
        return $this->hasMany(Timeline::class);
    }

    /** @return HasMany<Announcement, $this> */
    public function announcements(): HasMany
    {
        return $this->hasMany(Announcement::class);
    }
}
