<?php

namespace App\Models;

use App\Models\Concerns\BelongsToDistributor;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class StockBatch extends Model
{
    use BelongsToDistributor;

    protected $fillable = [
        'distributor_id',
        'product_id',
        'grn_id',
        'grn_item_id',
        'supplier_id',
        'grn_invoice_no',
        'received_date',
        'expiry_date',
        'packaging_type',
        'pack_quantity',
        'items_per_pack',
        'pack_cost',
        'unit_cost',
        'selling_pack_price',
        'selling_unit_price',
        'received_quantity',
        'remaining_quantity',
    ];

    protected function casts(): array
    {
        return [
            'received_date' => 'date',
            'expiry_date' => 'date',
            'pack_quantity' => 'decimal:2',
            'items_per_pack' => 'decimal:2',
            'pack_cost' => 'decimal:2',
            'unit_cost' => 'decimal:2',
            'selling_pack_price' => 'decimal:2',
            'selling_unit_price' => 'decimal:2',
            'received_quantity' => 'decimal:2',
            'remaining_quantity' => 'decimal:2',
        ];
    }

    public function product(): BelongsTo
    {
        return $this->belongsTo(Product::class);
    }

    public function grn(): BelongsTo
    {
        return $this->belongsTo(Grn::class);
    }

    public function grnItem(): BelongsTo
    {
        return $this->belongsTo(GrnItem::class);
    }

    public function supplier(): BelongsTo
    {
        return $this->belongsTo(Supplier::class);
    }
}
