<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ProgramMember extends Model
{
    protected $fillable = ['user_id', 'program_id', 'start_date', 'end_date', 'status'];

    protected $hidden = ['id', 'user_id', 'program_id', 'referral_code', 'initial_weight_kg', 'initial_height_cm'];

    protected function casts(): array
    {
        return ['initial_weight_kg' => 'decimal:2', 'initial_height_cm' => 'decimal:2'];
    }

    public function scopeAccessible(Builder $query): Builder
    {
        return $query->whereIn('status', ['approved', 'active', 'completed']);
    }

    public function scopeForKol(Builder $query): Builder
    {
        return $query->whereRelation('user', 'role', User::MEMBER);
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function program(): BelongsTo
    {
        return $this->belongsTo(Program::class);
    }
}
