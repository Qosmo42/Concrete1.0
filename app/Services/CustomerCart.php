<?php

namespace App\Services;

use App\Models\Customer;
use App\Support\StorefrontProducts;
use Closure;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class CustomerCart
{
    public function transaction(Customer $customer, Closure $callback): mixed
    {
        return DB::transaction(function () use ($customer, $callback) {
            // Checkout and cart changes must serialize even when the cart has no rows.
            Customer::whereKey($customer->getKey())->lockForUpdate()->firstOrFail();

            return $callback();
        });
    }

    public function add(Customer $customer, int $productId): void
    {
        $this->transaction($customer, function () use ($customer, $productId) {
            $product = StorefrontProducts::query()->lockForUpdate()->find($productId);
            if (! $product) {
                throw ValidationException::withMessages(['cart' => 'Produk ini sudah tidak tersedia.']);
            }

            $line = $customer->keranjang()->firstOrNew(['produk_id' => $productId]);
            $nextQty = ($line->qty ?? 0) + 1;
            if ($nextQty > $product->stok) {
                throw ValidationException::withMessages(['cart' => 'Stok tidak cukup untuk menambah produk ini.']);
            }

            $line->qty = $nextQty;
            $line->save();
        });
    }

    public function decrease(Customer $customer, int $productId): void
    {
        $this->transaction($customer, function () use ($customer, $productId) {
            $line = $customer->keranjang()->where('produk_id', $productId)->first();
            if ($line?->qty > 1) {
                $line->decrement('qty');
            } else {
                $line?->delete();
            }
        });
    }

    public function remove(Customer $customer, int $productId): void
    {
        $this->transaction($customer, fn () => $customer->keranjang()->where('produk_id', $productId)->delete());
    }
}
