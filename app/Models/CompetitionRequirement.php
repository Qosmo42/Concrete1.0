<?php

namespace App\Models;

use App\Enums\RequirementScope;
use App\Enums\RequirementType;
use Database\Factories\CompetitionRequirementFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * @property int $id
 * @property int $competition_id
 * @property RequirementType $type
 * @property RequirementScope $applies_to
 * @property list<string>|null $allowed_mime_types
 */
#[Fillable(['competition_id', 'name', 'description', 'type', 'applies_to', 'is_required', 'allowed_mime_types', 'maximum_file_size_kb', 'sort_order', 'group_key', 'group_option', 'group_part'])]
class CompetitionRequirement extends Model
{
    /** @use HasFactory<CompetitionRequirementFactory> */
    use HasFactory;

    protected function casts(): array
    {
        return [
            'type' => RequirementType::class,
            'applies_to' => RequirementScope::class,
            'is_required' => 'boolean',
            'allowed_mime_types' => 'array',
            'maximum_file_size_kb' => 'integer',
            'sort_order' => 'integer',
        ];
    }

    /** @return BelongsTo<Competition, $this> */
    public function competition(): BelongsTo
    {
        return $this->belongsTo(Competition::class);
    }

    /** @return HasMany<RegistrationDocument, $this> */
    public function documents(): HasMany
    {
        return $this->hasMany(RegistrationDocument::class);
    }
}
