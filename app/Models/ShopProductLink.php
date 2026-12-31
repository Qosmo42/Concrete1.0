<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ShopProductLink extends Model
{
    protected $fillable = [
        'user_id',
        'shop_product_id',
        'distributor_id',
        'distributor_product_id',
    ];

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function shopProduct(): BelongsTo
    {
        return $this->belongsTo(ShopProduct::class);
    }

    public function distributor(): BelongsTo
    {
        return $this->belongsTo(Distributor::class);
    }

    public function distributorProduct(): BelongsTo
    {
        return $this->belongsTo(Product::class, 'distributor_product_id');
    }
}
