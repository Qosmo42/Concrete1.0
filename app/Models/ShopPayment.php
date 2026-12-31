<?php

namespace App\Models;

use App\Models\Concerns\BelongsToDistributor;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Str;

class ShopPayment extends Model
{
    use BelongsToDistributor;

    public const STATUS_PENDING = 'pending';
    public const STATUS_APPROVED = 'approved';
    public const STATUS_REJECTED = 'rejected';

    protected $fillable = [
        'distributor_id',
        'shop_id',
        'order_id',
        'payment_reference',
        'amount',
        'payment_method',
        'bank_slip',
        'payment_date',
        'status',
        'approved_by',
        'approved_at',
        'notes',
    ];

    protected function casts(): array
    {
        return [
            'amount' => 'decimal:2',
            'payment_date' => 'date',
            'approved_at' => 'datetime',
        ];
    }

    protected static function booted(): void
    {
        static::creating(function (ShopPayment $payment): void {
            if (blank($payment->payment_reference)) {
                $payment->payment_reference = 'PAY-' . now()->format('ymd') . '-' . strtoupper(Str::random(4));
            }
            if (blank($payment->payment_date)) {
                $payment->payment_date = now()->toDateString();
            }
            if (blank($payment->status)) {
                $payment->status = self::STATUS_PENDING;
            }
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

    public function approver(): BelongsTo
    {
        return $this->belongsTo(User::class, 'approved_by');
    }
}
