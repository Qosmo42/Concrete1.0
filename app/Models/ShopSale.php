<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Str;

class ShopSale extends Model
{
    public const METHOD_CASH = 'cash';
    public const METHOD_CARD = 'card';
    public const METHOD_BANK_TRANSFER = 'bank_transfer';
    public const METHOD_CREDIT = 'credit';

    public const STATUS_COMPLETED = 'completed';
    public const STATUS_VOIDED = 'voided';

    protected $fillable = [
        'user_id',
        'bill_number',
        'customer_name',
        'customer_phone',
        'payment_method',
        'subtotal',
        'discount_amount',
        'total_amount',
        'cost_total',
        'profit_total',
        'amount_tendered',
        'change_amount',
        'credit_paid_amount',
        'credit_settled_at',
        'credit_payment_method',
        'status',
        'notes',
        'sold_at',
    ];

    protected function casts(): array
    {
        return [
            'subtotal' => 'decimal:2',
            'discount_amount' => 'decimal:2',
            'total_amount' => 'decimal:2',
            'cost_total' => 'decimal:2',
            'profit_total' => 'decimal:2',
            'amount_tendered' => 'decimal:2',
            'change_amount' => 'decimal:2',
            'credit_paid_amount' => 'decimal:2',
            'credit_settled_at' => 'datetime',
            'sold_at' => 'datetime',
        ];
    }

    public function getCreditBalanceDueAttribute(): float
    {
        if ($this->payment_method !== self::METHOD_CREDIT || $this->status !== self::STATUS_COMPLETED) {
            return 0.0;
        }

        return round(max(0.0, (float) $this->total_amount - (float) $this->credit_paid_amount), 2);
    }

    public function getCreditStatusAttribute(): string
    {
        if ($this->payment_method !== self::METHOD_CREDIT) {
            return 'paid';
        }

        $due = $this->credit_balance_due;
        if ($due <= 0.009) {
            return 'settled';
        }

        return (float) $this->credit_paid_amount > 0 ? 'partial' : 'unpaid';
    }

    public static function generateBillNumber(int $userId): string
    {
        $prefix = 'POS-' . now()->format('ymd') . '-';
        $seq = static::where('user_id', $userId)
            ->where('bill_number', 'like', $prefix . '%')
            ->count() + 1;

        $candidate = $prefix . str_pad((string) $seq, 4, '0', STR_PAD_LEFT);
        while (static::where('user_id', $userId)->where('bill_number', $candidate)->exists()) {
            $candidate = $prefix . strtoupper(Str::random(5));
        }

        return $candidate;
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function items(): HasMany
    {
        return $this->hasMany(ShopSaleItem::class);
    }
}
