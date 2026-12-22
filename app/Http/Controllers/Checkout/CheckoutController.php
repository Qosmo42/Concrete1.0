<?php

namespace App\Http\Controllers\Checkout;

use App\Http\Controllers\Controller;
use App\Services\PlaceOrder;
use Illuminate\Http\Request;

class CheckoutController extends Controller
{
    public function index(Request $request)
    {
        $customer = $request->user('customer');
        $lines = $customer->keranjang()->with('produk.toko')->orderBy('id')->get();
        if ($lines->isEmpty()) {
            return redirect()->route('storefront.cart');
        }

        return view('checkout.index', [
            'shops' => $lines->groupBy('produk.toko_id'),
            'total' => $lines->sum(fn ($line) => $line->subtotal()),
            'address' => $customer->alamat,
        ]);
    }

    public function store(Request $request, PlaceOrder $placeOrder)
    {
        $details = $request->validate([
            'alamat_kirim' => ['required', 'string', 'max:2000'],
            'catatan' => ['nullable', 'string', 'max:1000'],
            'kode_kupon' => ['nullable', 'string', 'max:40'],
        ], [
            'alamat_kirim.required' => 'Masukkan alamat tujuan pengiriman.',
            '*.string' => 'Masukkan teks yang valid.',
            'alamat_kirim.max' => 'Alamat pengiriman maksimal 2.000 karakter.',
            'catatan.max' => 'Catatan maksimal 1.000 karakter.',
        ]);

        $order = $placeOrder->create($request->user('customer'), $details);

        return redirect()->route('checkout.payment', $order->kode_pesanan);
    }

    public function payment(string $kode_pesanan)
    {
        return view('checkout.payment', ['orderCode' => $kode_pesanan]);
    }
}
