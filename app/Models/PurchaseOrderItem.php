<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class PurchaseOrderItem extends Model
{
    protected $fillable = [
        'purchase_order_id',
        'product_id',
        'barcode',
        'product_code',
        'product_name',
        'product_size',
        'measurement_label',
        'packaging_type',
        'pack_quantity',
        'items_per_pack',
        'ordered_quantity',
    ];

    protected function casts(): array
    {
        return [
            'pack_quantity' => 'decimal:2',
            'items_per_pack' => 'decimal:2',
            'ordered_quantity' => 'decimal:2',
        ];
    }

    public function purchaseOrder(): BelongsTo
    {
        return $this->belongsTo(PurchaseOrder::class);
    }

    public function product(): BelongsTo
    {
        return $this->belongsTo(Product::class);
    }
}
