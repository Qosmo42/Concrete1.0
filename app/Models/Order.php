<?php

namespace App\Models;

use App\Models\Concerns\BelongsToDistributor;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Str;

class Order extends Model
{
    use BelongsToDistributor;

    public const STATUS_PENDING = 'pending';
    public const STATUS_ACCEPTED = 'accepted';
    public const STATUS_READY = 'ready_for_delivery';
    public const STATUS_OUT_FOR_DELIVERY = 'out_for_delivery';
    public const STATUS_DELIVERED = 'delivered';
    public const STATUS_CANCELLED = 'cancelled';

    public const PAYMENT_COD = 'cod';
    public const PAYMENT_CREDIT = 'credit';

    public const PAYMENT_STATUS_UNPAID = 'unpaid';
    public const PAYMENT_STATUS_PARTIAL = 'partial';
    public const PAYMENT_STATUS_PAID = 'paid';

    protected $fillable = [
        'distributor_id',
        'shop_id',
        'sales_rep_id',
        'order_number',
        'invoice_number',
        'payment_method',
        'payment_status',
        'status',
        'subtotal',
        'discount_total',
        'total_amount',
        'delivery_otp',
        'stock_deducted',
        'accepted_at',
        'ready_at',
        'dispatched_at',
        'delivered_at',
        'notes',
    ];

    protected function casts(): array
    {
        return [
            'subtotal' => 'decimal:2',
            'discount_total' => 'decimal:2',
            'total_amount' => 'decimal:2',
            'stock_deducted' => 'boolean',
            'accepted_at' => 'datetime',
            'ready_at' => 'datetime',
            'dispatched_at' => 'datetime',
            'delivered_at' => 'datetime',
        ];
    }

    protected static function booted(): void
    {
        static::creating(function (Order $order): void {
            if (blank($order->order_number)) {
                do {
                    $candidate = 'ORD-' . now()->format('ymd') . '-' . strtoupper(Str::random(4));
                } while (self::where('order_number', $candidate)->exists());

                $order->order_number = $candidate;
            }
            if (blank($order->status)) {
                $order->status = self::STATUS_PENDING;
            }
            if (blank($order->payment_status)) {
                $order->payment_status = self::PAYMENT_STATUS_UNPAID;
            }
        });
    }

    public function shop(): BelongsTo
    {
        return $this->belongsTo(Shop::class);
    }

    public function salesRep(): BelongsTo
    {
        return $this->belongsTo(SalesRep::class);
    }

    public function items(): HasMany
    {
        return $this->hasMany(OrderItem::class);
    }

    public function payments(): HasMany
    {
        return $this->hasMany(ShopPayment::class);
    }

    public function generateInvoiceNumber(): string
    {
        if (filled($this->invoice_number)) {
            return (string) $this->invoice_number;
        }

        do {
            $candidate = 'INV-' . now()->format('ym') . '-' . strtoupper(Str::random(5));
        } while (self::where('invoice_number', $candidate)->exists());

        return $candidate;
    }
}
