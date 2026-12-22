<?php

namespace App\Http\Controllers\Storefront;

use App\Http\Controllers\Controller;
use App\Models\PesananItem;
use App\Models\Produk;
use App\Models\Review;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;

class ReviewController extends Controller
{
    public function store(Request $request, string $slug)
    {
        $customer = $request->user('customer');
        $product = Produk::where('slug', $slug)->firstOrFail();

        $data = $request->validate([
            'rating' => ['required', 'integer', 'min:1', 'max:5'],
            'komentar' => ['nullable', 'string', 'max:1000'],
        ]);

        if (Review::where('customer_id', $customer->id)->where('produk_id', $product->id)->exists()) {
            throw ValidationException::withMessages(['review' => 'Kamu sudah memberi ulasan untuk produk ini.']);
        }

        $item = PesananItem::where('produk_id', $product->id)
            ->where('status_item', 'selesai')
            ->whereHas('pesanan', fn ($q) => $q->where('customer_id', $customer->id)->where('status_pembayaran', 'dibayar'))
            ->first();

        if (! $item) {
            throw ValidationException::withMessages(['review' => 'Kamu hanya bisa menilai produk yang sudah dibeli dan selesai.']);
        }

        Review::create([
            'customer_id' => $customer->id,
            'produk_id' => $product->id,
            'pesanan_item_id' => $item->id,
            'rating' => $data['rating'],
            'komentar' => $data['komentar'] ?? null,
        ]);

        return redirect()->route('storefront.product', $product->slug)->with('success', 'Terima kasih atas ulasanmu.');
    }
}
