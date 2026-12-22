<?php

namespace App\Http\Controllers\Checkout;

use App\Http\Controllers\Controller;
use App\Models\Pesanan;
use Illuminate\Http\Request;

class OrderTrackingController extends Controller
{
    public function __invoke(Request $request)
    {
        $input = $request->query('kode_pesanan');
        $code = is_string($input) ? strtoupper(trim($input)) : '';
        $order = $code !== '' && strlen($code) <= 255
            ? Pesanan::with('item.toko')->where('kode_pesanan', $code)->first()
            : null;

        return view('checkout.track-order', [
            'code' => $code,
            'searched' => $request->has('kode_pesanan'),
            'order' => $order,
        ]);
    }
}
