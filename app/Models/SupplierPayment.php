<?php

namespace App\Models;

use App\Models\Concerns\BelongsToDistributor;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Str;

class SupplierPayment extends Model
{
    use BelongsToDistributor;

    public const METHOD_CASH = 'cash';
    public const METHOD_BANK_TRANSFER = 'bank_transfer';
    public const METHOD_CHEQUE = 'cheque';

    protected $fillable = [
        'distributor_id',
        'supplier_id',
        'grn_id',
        'payment_reference',
        'amount',
        'payment_method',
        'cheque_or_slip_ref',
        'payment_slip',
        'payment_date',
        'notes',
        'recorded_by',
    ];

    protected function casts(): array
    {
        return [
            'amount' => 'decimal:2',
            'payment_date' => 'date',
        ];
    }

    protected static function booted(): void
    {
        static::creating(function (SupplierPayment $payment): void {
            if (blank($payment->payment_reference)) {
                $payment->payment_reference = 'SPAY-' . now()->format('ymd') . '-' . strtoupper(Str::random(4));
            }
            if (blank($payment->payment_date)) {
                $payment->payment_date = now()->toDateString();
            }
            if (blank($payment->recorded_by) && auth()->check()) {
                $payment->recorded_by = auth()->id();
            }
        });

        static::saved(function (SupplierPayment $payment): void {
            $originalGrnId = $payment->getOriginal('grn_id');
            if ($originalGrnId && (int) $originalGrnId !== (int) $payment->grn_id) {
                Grn::find($originalGrnId)?->syncPaymentStatus();
            }

            if ($payment->grn_id) {
                Grn::find($payment->grn_id)?->syncPaymentStatus();
            }
        });

        static::deleted(function (SupplierPayment $payment): void {
            if ($payment->grn_id) {
                Grn::find($payment->grn_id)?->syncPaymentStatus();
            }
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

    public function recorder(): BelongsTo
    {
        return $this->belongsTo(User::class, 'recorded_by');
    }
}
