<?php

namespace App\Support;

use App\Models\Produk;
use App\Models\Toko;
use Illuminate\Database\Eloquent\Builder;

class StorefrontProducts
{
    public static function query(): Builder
    {
        return Produk::where('status', 1)
            ->whereHas('toko', fn (Builder $query) => $query->where('status', Toko::STATUS_APPROVED));
    }

    public static function photoUrl(string $photo): string
    {
        return asset($photo === 'img-default.jpg' ? 'image/img-default.jpg' : 'storage/img-produk/'.$photo);
    }
}
