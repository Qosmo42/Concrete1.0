<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\Pesanan;
use Illuminate\Http\Request;
use Illuminate\View\View;

class PesananController extends Controller
{
    public function __invoke(Request $request): View
    {
        $request->validate([
            'tanggal_awal' => ['nullable', 'date_format:Y-m-d'],
            'tanggal_akhir' => [
                'nullable',
                'date_format:Y-m-d',
                ...($request->filled('tanggal_awal') ? ['after_or_equal:tanggal_awal'] : []),
            ],
        ]);

        $tanggalAwal = $request->date('tanggal_awal', 'Y-m-d')?->startOfDay();
        $tanggalAkhir = $request->date('tanggal_akhir', 'Y-m-d')?->startOfDay();
        $pesanan = Pesanan::query()
            ->join('customer', 'pesanan.customer_id', '=', 'customer.id')
            ->select('pesanan.*', 'customer.nama as nama_customer')
            ->when($tanggalAwal, fn ($query) => $query->where('pesanan.created_at', '>=', $tanggalAwal))
            ->when($tanggalAkhir, fn ($query) => $query->where('pesanan.created_at', '<', $tanggalAkhir->copy()->addDay()))
            ->latest('pesanan.id')
            ->paginate(15)
            ->withQueryString();

        return view('admin.pesanan.index', compact('pesanan'));
    }
}
