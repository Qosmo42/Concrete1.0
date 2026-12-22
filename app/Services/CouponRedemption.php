<?php

namespace App\Services;

use App\Models\Kupon;
use Illuminate\Validation\ValidationException;

class CouponRedemption
{
    /**
     * Lock, validate, and redeem a coupon atomically within the caller's transaction.
     * Must be called inside a DB transaction (PlaceOrder already wraps checkout in one).
     */
    public function redeem(string $kode, float $subtotal): array
    {
        $kupon = Kupon::whereRaw('LOWER(kode) = ?', [mb_strtolower(trim($kode))])
            ->lockForUpdate()
            ->first();

        if (! $kupon) {
            throw ValidationException::withMessages(['kupon' => 'Kode kupon tidak ditemukan.']);
        }
        if (! $kupon->isValidFor($subtotal)) {
            throw ValidationException::withMessages(['kupon' => 'Kupon tidak berlaku untuk pesanan ini (kedaluwarsa, kuota habis, atau belum memenuhi minimum belanja).']);
        }

        $discount = $kupon->discountFor($subtotal);
        $kupon->increment('kuota_terpakai');

        return ['kupon_id' => $kupon->id, 'diskon' => $discount];
    }
}
