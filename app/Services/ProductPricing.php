<?php

namespace App\Services;

use App\Models\Produk;
use Carbon\Carbon;
use Illuminate\Support\Carbon as SupportCarbon;

class ProductPricing
{
    /**
     * @return array{original: float, price: float, discounted: bool, flash_sale: bool, ends_at: ?SupportCarbon}
     */
    public function quote(Produk $product): array
    {
        $original = (float) $product->harga;
        $now = Carbon::now();

        $hasPromo = $product->harga_promo !== null
            && (float) $product->harga_promo < $original
            && (! $product->promo_mulai || $now->gte($product->promo_mulai))
            && (! $product->promo_selesai || $now->lte($product->promo_selesai));

        if (! $hasPromo) {
            return [
                'original' => $original,
                'price' => $original,
                'discounted' => false,
                'flash_sale' => false,
                'ends_at' => null,
            ];
        }

        return [
            'original' => $original,
            'price' => (float) $product->harga_promo,
            'discounted' => true,
            'flash_sale' => (bool) $product->is_flash_sale,
            'ends_at' => $product->promo_selesai,
        ];
    }
}
