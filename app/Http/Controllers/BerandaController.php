<?php

namespace App\Http\Controllers;

use App\Models\Pesanan;
use App\Models\Produk;
use App\Models\Toko;

class BerandaController extends Controller
{
    public function berandaBackend()
    {
        if (!auth()->user()->isAdmin()) {
            return redirect()->route('seller.dashboard');
        }

        $awalHari = today();

        return view('backend.v_beranda.index', [
            'judul' => 'Dashboard Rakita',
            'tokoPending' => Toko::where('status', Toko::STATUS_PENDING)->count(),
            'pesananHariIni' => Pesanan::where('created_at', '>=', $awalHari)
                ->where('created_at', '<', $awalHari->copy()->addDay())
                ->count(),
            'produkAktif' => Produk::where('status', 1)->count(),
        ]);
    }
}
