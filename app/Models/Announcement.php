<?php

namespace App\Models;

use App\Enums\AnnouncementCategory;
use App\Enums\AnnouncementStatus;
use Database\Factories\AnnouncementFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * @property int $id
 * @property int $event_id
 * @property int|null $competition_id
 * @property AnnouncementCategory $category
 * @property string|null $summary
 * @property bool $is_important
 * @property bool $is_pinned
 * @property AnnouncementStatus $status
 * @property Carbon|null $published_at
 */
#[Fillable(['event_id', 'competition_id', 'title', 'slug', 'content', 'category', 'summary', 'is_important', 'is_pinned', 'status', 'published_at'])]
class Announcement extends Model
{
    /** @use HasFactory<AnnouncementFactory> */
    use HasFactory;

    protected function casts(): array
    {
        return [
            'status' => AnnouncementStatus::class,
            'category' => AnnouncementCategory::class,
            'published_at' => 'datetime',
            'is_important' => 'boolean',
            'is_pinned' => 'boolean',
        ];
    }

    /**
     * @param  Builder<Announcement>  $query
     * @return Builder<Announcement>
     */
    public function scopePubliclyVisible(Builder $query): Builder
    {
        return $query
            ->where('status', AnnouncementStatus::Published->value)
            ->whereNotNull('published_at')
            ->where('published_at', '<=', now())
            ->whereHas('event', fn (Builder $eventQuery) => $eventQuery->publiclyVisible());
    }

    /** @return BelongsTo<Event, $this> */
    public function event(): BelongsTo
    {
        return $this->belongsTo(Event::class);
    }

    /** @return BelongsTo<Competition, $this> */
    public function competition(): BelongsTo
    {
        return $this->belongsTo(Competition::class);
    }
}
