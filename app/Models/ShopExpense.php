<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Str;

class ShopExpense extends Model
{
    public const CATEGORIES = [
        'rent' => 'Shop Rent',
        'utilities' => 'Electricity / Water / Internet',
        'salary' => 'Staff Salary & Wages',
        'transport' => 'Transport & Delivery',
        'packaging' => 'Bags & Packaging',
        'maintenance' => 'Shop Maintenance',
        'other' => 'Other Operating Expense',
    ];

    protected $fillable = [
        'user_id',
        'expense_ref',
        'category',
        'title',
        'amount',
        'payment_method',
        'expense_date',
        'notes',
    ];

    protected function casts(): array
    {
        return [
            'amount' => 'decimal:2',
            'expense_date' => 'date',
        ];
    }

    protected static function booted(): void
    {
        static::creating(function (ShopExpense $expense): void {
            if (blank($expense->expense_ref)) {
                $expense->expense_ref = 'EXP-' . now()->format('ymd') . '-' . strtoupper(Str::random(4));
            }
            if (blank($expense->expense_date)) {
                $expense->expense_date = now()->toDateString();
            }
        });
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
