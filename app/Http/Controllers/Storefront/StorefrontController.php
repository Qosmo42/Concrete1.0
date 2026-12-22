<?php

namespace App\Http\Controllers\Storefront;

use App\Http\Controllers\Controller;
use App\Models\Kategori;
use App\Models\Toko;
use App\Support\StorefrontProducts;

class StorefrontController extends Controller
{
    public function home()
    {
        return view('storefront.home', [
            'categories' => Kategori::orderBy('nama_kategori')->get(),
        ]);
    }

    public function product(string $slug)
    {
        $product = StorefrontProducts::query()
            ->with(['toko', 'kategori', 'fotoProduk', 'reviews'])
            ->withAvg('reviews', 'rating')
            ->withCount('reviews')
            ->where('slug', $slug)
            ->firstOrFail();

        $customer = request()->user('customer');
        $alreadyReviewed = false;
        $canReview = false;
        if ($customer) {
            $alreadyReviewed = \App\Models\Review::where('customer_id', $customer->id)
                ->where('produk_id', $product->id)
                ->exists();
            if (! $alreadyReviewed) {
                $canReview = \App\Models\PesananItem::where('produk_id', $product->id)
                    ->where('status_item', 'selesai')
                    ->whereHas('pesanan', fn ($q) => $q->where('customer_id', $customer->id)->where('status_pembayaran', 'dibayar'))
                    ->exists();
            }
        }

        return view('storefront.product', [
            'product' => $product,
            'canReview' => $canReview,
            'alreadyReviewed' => $alreadyReviewed,
        ]);
    }

    public function shop(string $slug)
    {
        $shop = Toko::where('status', Toko::STATUS_APPROVED)->where('slug', $slug)->firstOrFail();

        return view('storefront.shop', [
            'shop' => $shop,
            'products' => $shop->produk()->where('status', 1)->latest('id')->paginate(12),
        ]);
    }
}
