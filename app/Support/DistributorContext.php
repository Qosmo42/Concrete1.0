<?php

namespace App\Support;

use App\Models\Distributor;
use App\Models\SalesRep;
use App\Models\User;
use Illuminate\Support\Facades\Auth;

final class DistributorContext
{
    public static function current(): ?Distributor
    {
        $user = Auth::user();

        if (! $user instanceof User) {
            return null;
        }

        if ($user->isDistributor()) {
            return $user->distributor;
        }

        if ($user->isSalesRep()) {
            return $user->salesRep?->distributor;
        }

        return null;
    }

    public static function id(): ?int
    {
        return self::current()?->id;
    }

    public static function currentSalesRep(): ?SalesRep
    {
        $user = Auth::user();

        if (! $user instanceof User || ! $user->isSalesRep()) {
            return null;
        }

        return $user->salesRep;
    }

    public static function isSalesRep(): bool
    {
        $user = Auth::user();

        return $user instanceof User && $user->isSalesRep();
    }

    public static function isDistributorOwner(): bool
    {
        $user = Auth::user();

        return $user instanceof User && $user->isDistributor();
    }
}
