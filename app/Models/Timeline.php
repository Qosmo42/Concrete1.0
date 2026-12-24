<?php

namespace App\Models;

use Database\Factories\TimelineFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * @property int $id
 * @property int $event_id
 * @property int|null $competition_id
 * @property Carbon|null $starts_at
 * @property Carbon|null $ends_at
 */
#[Fillable(['event_id', 'competition_id', 'title', 'description', 'starts_at', 'ends_at', 'location', 'sort_order', 'sync_key', 'sync_fingerprint'])]
class Timeline extends Model
{
    /** @use HasFactory<TimelineFactory> */
    use HasFactory;

    public function syncFingerprint(): string
    {
        return hash('sha256', json_encode([
            'competition_id' => $this->competition_id,
            'title' => $this->title,
            'description' => $this->description,
            'starts_at' => $this->starts_at?->utc()->format('Y-m-d H:i:s'),
            'ends_at' => $this->ends_at?->utc()->format('Y-m-d H:i:s'),
            'location' => $this->location,
            'sort_order' => $this->sort_order,
        ], JSON_THROW_ON_ERROR));
    }

    protected function casts(): array
    {
        return [
            'starts_at' => 'datetime',
            'ends_at' => 'datetime',
            'sort_order' => 'integer',
        ];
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
