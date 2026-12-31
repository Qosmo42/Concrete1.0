<?php

namespace App\Models;

use App\Models\Concerns\BelongsToDistributor;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Str;

class PurchaseOrder extends Model
{
    use BelongsToDistributor;

    public const STATUS_PENDING = 'pending';
    public const STATUS_RECEIVED = 'received';
    public const STATUS_CANCELLED = 'cancelled';

    protected $fillable = [
        'distributor_id',
        'supplier_id',
        'purchase_invoice_no',
        'order_date',
        'expected_date',
        'status',
        'notes',
        'created_by',
    ];

    protected function casts(): array
    {
        return [
            'order_date' => 'date',
            'expected_date' => 'date',
        ];
    }

    protected static function booted(): void
    {
        static::creating(function (PurchaseOrder $po): void {
            if (blank($po->purchase_invoice_no)) {
                $po->purchase_invoice_no = self::generateInvoiceNo((int) $po->distributor_id);
            }
            if (blank($po->order_date)) {
                $po->order_date = now()->toDateString();
            }
            if (blank($po->status)) {
                $po->status = self::STATUS_PENDING;
            }
            if (blank($po->created_by) && auth()->check()) {
                $po->created_by = auth()->id();
            }
        });
    }

    public static function generateInvoiceNo(int $distributorId): string
    {
        $count = self::where('distributor_id', $distributorId)->count() + 1;
        $candidate = sprintf('PO-%s-%04d', now()->format('Ym'), $count);

        while (self::where('distributor_id', $distributorId)->where('purchase_invoice_no', $candidate)->exists()) {
            $candidate = 'PO-' . strtoupper(Str::random(6));
        }

        return $candidate;
    }

    public function supplier(): BelongsTo
    {
        return $this->belongsTo(Supplier::class);
    }

    public function items(): HasMany
    {
        return $this->hasMany(PurchaseOrderItem::class);
    }

    public function grns(): HasMany
    {
        return $this->hasMany(Grn::class);
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }
}
