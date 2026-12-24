<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

#[Fillable(['name', 'display_order', 'visual_priority', 'is_active'])]
class PartnershipCategory extends Model
{
    protected function casts(): array
    {
        return ['is_active' => 'boolean'];
    }

    /** @return HasMany<EventPartner, $this> */
    public function partners(): HasMany
    {
        return $this->hasMany(EventPartner::class)->orderBy('display_order')->orderBy('id');
    }
}
