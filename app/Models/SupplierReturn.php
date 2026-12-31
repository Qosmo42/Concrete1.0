<?php

namespace App\Models;

use App\Models\Concerns\BelongsToDistributor;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Str;

class SupplierReturn extends Model
{
    use BelongsToDistributor;

    public const STATUS_PENDING = 'pending';
    public const STATUS_COMPLETED = 'completed';

    protected $fillable = [
        'distributor_id',
        'supplier_id',
        'grn_id',
        'stock_batch_id',
        'product_id',
        'return_no',
        'quantity',
        'unit_cost',
        'total_amount',
        'reason',
        'return_date',
        'status',
        'notes',
    ];

    protected function casts(): array
    {
        return [
            'quantity' => 'decimal:2',
            'unit_cost' => 'decimal:2',
            'total_amount' => 'decimal:2',
            'return_date' => 'date',
        ];
    }

    protected static function booted(): void
    {
        static::creating(function (SupplierReturn $return): void {
            if (blank($return->return_no)) {
                $return->return_no = 'SRET-' . now()->format('ymd') . '-' . strtoupper(Str::random(4));
            }
            if (blank($return->return_date)) {
                $return->return_date = now()->toDateString();
            }
            $return->total_amount = round((float) $return->quantity * (float) $return->unit_cost, 2);
        });
    }

    public function supplier(): BelongsTo
    {
        return $this->belongsTo(Supplier::class);
    }

    public function grn(): BelongsTo
    {
        return $this->belongsTo(Grn::class);
    }

    public function stockBatch(): BelongsTo
    {
        return $this->belongsTo(StockBatch::class);
    }

    public function product(): BelongsTo
    {
        return $this->belongsTo(Product::class);
    }
}
