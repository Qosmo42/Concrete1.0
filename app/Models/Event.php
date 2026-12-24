<?php

namespace App\Models;

use App\Enums\EventStatus;
use Carbon\CarbonInterface;
use Database\Factories\EventFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Carbon;

/**
 * @property int $id
 * @property string $name
 * @property string $slug
 * @property int $year
 * @property string|null $organizer
 * @property EventStatus $status
 * @property Carbon|null $start_at
 * @property Carbon|null $end_at
 * @property Carbon|null $published_at
 * @property Carbon|null $officially_closed_at
 */
#[Fillable(['name', 'slug', 'year', 'organizer', 'description', 'venue', 'start_at', 'end_at', 'status', 'published_at', 'registration_privacy_approved'])]
class Event extends Model
{
    /** @use HasFactory<EventFactory> */
    use HasFactory;

    protected function casts(): array
    {
        return [
            'year' => 'integer',
            'status' => EventStatus::class,
            'start_at' => 'datetime',
            'end_at' => 'datetime',
            'published_at' => 'datetime',
            'officially_closed_at' => 'datetime',
            'registration_privacy_approved' => 'boolean',
        ];
    }

    public function retentionDeadlineAt(): ?CarbonInterface
    {
        return $this->officially_closed_at?->copy()->addDays(30);
    }

    public function retentionPreparationAt(): ?CarbonInterface
    {
        return $this->retentionDeadlineAt()?->subDays(7);
    }

    /**
     * @param  Builder<Event>  $query
     * @return Builder<Event>
     */
    public function scopePubliclyVisible(Builder $query): Builder
    {
        return $query
            ->whereIn('status', [EventStatus::Published->value, EventStatus::Completed->value])
            ->whereNotNull('published_at')
            ->where('published_at', '<=', now());
    }

    /** @return HasMany<PartnershipCategory, $this> */
    public function partnershipCategories(): HasMany
    {
        return $this->hasMany(PartnershipCategory::class)->orderBy('display_order')->orderBy('id');
    }

    /** @return HasMany<EventPartner, $this> */
    public function partners(): HasMany
    {
        return $this->hasMany(EventPartner::class);
    }

    /** @return HasMany<Competition, $this> */
    public function competitions(): HasMany
    {
        return $this->hasMany(Competition::class);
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
