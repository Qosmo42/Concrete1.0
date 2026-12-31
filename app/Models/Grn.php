<?php

namespace App\Models;

use App\Models\Concerns\BelongsToDistributor;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Str;

class Grn extends Model
{
    use BelongsToDistributor;

    public const TYPE_PURCHASE_ORDER = 'purchase_order';
    public const TYPE_DIRECT = 'direct';

    public const PAYMENT_UNPAID = 'unpaid';
    public const PAYMENT_PARTIAL = 'partial';
    public const PAYMENT_PAID = 'paid';

    protected $fillable = [
        'distributor_id',
        'supplier_id',
        'purchase_order_id',
        'grn_invoice_no',
        'purchase_invoice_no',
        'type',
        'received_date',
        'total_amount',
        'paid_amount',
        'payment_status',
        'notes',
        'created_by',
    ];

    protected function casts(): array
    {
        return [
            'received_date' => 'date',
            'total_amount' => 'decimal:2',
            'paid_amount' => 'decimal:2',
        ];
    }

    protected static function booted(): void
    {
        static::creating(function (Grn $grn): void {
            if (blank($grn->grn_invoice_no)) {
                $grn->grn_invoice_no = self::generateInvoiceNo((int) $grn->distributor_id);
            }
            if (blank($grn->received_date)) {
                $grn->received_date = now()->toDateString();
            }
            if (blank($grn->created_by) && auth()->check()) {
                $grn->created_by = auth()->id();
            }
        });
    }

    public static function generateInvoiceNo(int $distributorId): string
    {
        $count = self::where('distributor_id', $distributorId)->count() + 1;
        $candidate = sprintf('GRN-%s-%04d', now()->format('Ym'), $count);

        while (self::where('distributor_id', $distributorId)->where('grn_invoice_no', $candidate)->exists()) {
            $candidate = 'GRN-' . strtoupper(Str::random(6));
        }

        return $candidate;
    }

    public function supplier(): BelongsTo
    {
        return $this->belongsTo(Supplier::class);
    }

    public function purchaseOrder(): BelongsTo
    {
        return $this->belongsTo(PurchaseOrder::class);
    }

    public function items(): HasMany
    {
        return $this->hasMany(GrnItem::class);
    }

    public function stockBatches(): HasMany
    {
        return $this->hasMany(StockBatch::class);
    }

    public function supplierPayments(): HasMany
    {
        return $this->hasMany(SupplierPayment::class);
    }

    public function getBalanceDueAttribute(): float
    {
        return max(0.0, round((float) $this->total_amount - (float) $this->paid_amount, 2));
    }

    public function syncPaymentStatus(): void
    {
        $paid = round((float) $this->supplierPayments()->sum('amount'), 2);
        $total = round((float) $this->total_amount, 2);

        $status = match (true) {
            $paid <= 0.0 => self::PAYMENT_UNPAID,
            $total > 0 && $paid + 0.009 >= $total => self::PAYMENT_PAID,
            default => self::PAYMENT_PARTIAL,
        };

        $this->updateQuietly([
            'paid_amount' => $paid,
            'payment_status' => $status,
        ]);
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }
}
