<?php

namespace App\Http\Controllers\Seller;

use App\Http\Controllers\Controller;
use App\Models\PesananItem;
use Illuminate\Http\Request;
use Illuminate\View\View;

class DashboardController extends Controller
{
    public function __invoke(Request $request): View
    {
        $toko = $request->user()->toko?->loadCount('produk');
        $awalHari = today();
        $pesananHariIni = $toko ? PesananItem::query()
            ->where('toko_id', $toko->id)
            ->whereHas('pesanan', fn ($query) => $query
                ->where('created_at', '>=', $awalHari)
                ->where('created_at', '<', $awalHari->copy()->addDay()))
            ->distinct()
            ->count('pesanan_id') : 0;

        return view('seller.dashboard', compact('toko', 'pesananHariIni'));
    }
}
