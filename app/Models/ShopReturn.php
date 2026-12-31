<?php

namespace App\Models;

use App\Models\Concerns\BelongsToDistributor;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Str;

class ShopReturn extends Model
{
    use BelongsToDistributor;

    public const STATUS_PENDING = 'pending';
    public const STATUS_APPROVED = 'approved';
    public const STATUS_REJECTED = 'rejected';

    public const CONDITION_RESELLABLE = 'resellable';
    public const CONDITION_DAMAGED = 'damaged';
    public const CONDITION_EXPIRED = 'expired';

    protected $fillable = [
        'distributor_id',
        'shop_id',
        'order_id',
        'product_id',
        'return_no',
        'quantity',
        'unit_price',
        'total_amount',
        'condition',
        'restocked',
        'reason',
        'return_date',
        'status',
        'notes',
    ];

    protected function casts(): array
    {
        return [
            'quantity' => 'decimal:2',
            'unit_price' => 'decimal:2',
            'total_amount' => 'decimal:2',
            'restocked' => 'boolean',
            'return_date' => 'date',
        ];
    }

    protected static function booted(): void
    {
        static::creating(function (ShopReturn $return): void {
            if (blank($return->return_no)) {
                $return->return_no = 'CRET-' . now()->format('ymd') . '-' . strtoupper(Str::random(4));
            }
            if (blank($return->return_date)) {
                $return->return_date = now()->toDateString();
            }
            $return->total_amount = round((float) $return->quantity * (float) $return->unit_price, 2);
        });
    }

    public function shop(): BelongsTo
    {
        return $this->belongsTo(Shop::class);
    }

    public function order(): BelongsTo
    {
        return $this->belongsTo(Order::class);
    }

    public function product(): BelongsTo
    {
        return $this->belongsTo(Product::class);
    }
}
