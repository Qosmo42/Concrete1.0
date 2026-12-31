<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ShopStockBatch extends Model
{
    protected $fillable = [
        'user_id',
        'shop_product_id',
        'distributor_id',
        'order_id',
        'order_item_id',
        'order_number',
        'distributor_name',
        'received_quantity',
        'remaining_quantity',
        'unit_cost',
        'received_date',
        'expiry_date',
    ];

    protected function casts(): array
    {
        return [
            'received_quantity' => 'decimal:4',
            'remaining_quantity' => 'decimal:4',
            'unit_cost' => 'decimal:2',
            'received_date' => 'date',
            'expiry_date' => 'date',
        ];
    }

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

    public function order(): BelongsTo
    {
        return $this->belongsTo(Order::class);
    }

    public function orderItem(): BelongsTo
    {
        return $this->belongsTo(OrderItem::class);
    }
}
