<?php

namespace App\Models\Concerns;

use App\Models\Distributor;
use App\Support\DistributorContext;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

trait BelongsToDistributor
{
    protected static function bootBelongsToDistributor(): void
    {
        static::creating(function ($model): void {
            if (blank($model->distributor_id) && ($distributorId = DistributorContext::id())) {
                $model->distributor_id = $distributorId;
            }
        });
    }

    public function distributor(): BelongsTo
    {
        return $this->belongsTo(Distributor::class);
    }

    public function scopeForCurrentDistributor(Builder $query): Builder
    {
        $distributorId = DistributorContext::id();

        if (! $distributorId) {
            return $query->whereRaw('1 = 0');
        }

        return $query->where($query->qualifyColumn('distributor_id'), $distributorId);
    }
}
