<?php

namespace App\Models;

use App\Enums\MemberRole;
use App\Enums\SchoolLevel;
use Database\Factories\RegistrationMemberFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * @property int $id
 * @property int $registration_id
 * @property string $full_name
 * @property SchoolLevel|null $school_level
 * @property MemberRole $member_role
 */
#[Fillable(['full_name', 'school_name', 'school_level', 'member_role', 'nisn', 'nip', 'game_id', 'game_server_id', 'game_nickname', 'advisor_school_status', 'advisor_phone', 'instrument_roles', 'sort_order'])]
class RegistrationMember extends Model
{
    /** @use HasFactory<RegistrationMemberFactory> */
    use HasFactory;

    protected function casts(): array
    {
        return [
            'school_level' => SchoolLevel::class,
            'member_role' => MemberRole::class,
            'sort_order' => 'integer',
            'instrument_roles' => 'array',
        ];
    }

    /** @return BelongsTo<Registration, $this> */
    public function registration(): BelongsTo
    {
        return $this->belongsTo(Registration::class);
    }

    /** @return HasMany<RegistrationDocument, $this> */
    public function documents(): HasMany
    {
        return $this->hasMany(RegistrationDocument::class);
    }
}
