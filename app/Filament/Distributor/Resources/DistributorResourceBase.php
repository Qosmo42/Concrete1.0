<?php

namespace App\Filament\Distributor\Resources;

use App\Support\DistributorContext;
use Filament\Resources\Resource;
use Illuminate\Database\Eloquent\Builder;

abstract class DistributorResourceBase extends Resource
{
    protected static bool $allowSalesRep = false;

    public static function canAccess(): bool
    {
        if (DistributorContext::isSalesRep()) {
            return static::$allowSalesRep;
        }

        return DistributorContext::isDistributorOwner();
    }

    public static function getEloquentQuery(): Builder
    {
        return parent::getEloquentQuery()->forCurrentDistributor();
    }
}
