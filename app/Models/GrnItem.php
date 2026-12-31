<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasOne;

class GrnItem extends Model
{
    protected $fillable = [
        'grn_id',
        'product_id',
        'barcode',
        'product_code',
        'product_name',
        'product_size',
        'measurement_label',
        'packaging_type',
        'pack_quantity',
        'items_per_pack',
        'pack_price',
        'unit_price',
        'quantity',
        'total_price',
        'selling_pack_price',
        'selling_unit_price',
        'expiry_date',
    ];

    protected function casts(): array
    {
        return [
            'pack_quantity' => 'decimal:2',
            'items_per_pack' => 'decimal:2',
            'pack_price' => 'decimal:2',
            'unit_price' => 'decimal:2',
            'quantity' => 'decimal:2',
            'total_price' => 'decimal:2',
            'selling_pack_price' => 'decimal:2',
            'selling_unit_price' => 'decimal:2',
            'expiry_date' => 'date',
        ];
    }

    public function grn(): BelongsTo
    {
        return $this->belongsTo(Grn::class);
    }

    public function product(): BelongsTo
    {
        return $this->belongsTo(Product::class);
    }

    public function stockBatch(): HasOne
    {
        return $this->hasOne(StockBatch::class);
    }
}
