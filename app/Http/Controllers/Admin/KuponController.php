<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\Kupon;
use Illuminate\Http\Request;

class KuponController extends Controller
{
    public function index()
    {
        return view('admin.kupon.index', ['kupon' => Kupon::latest()->get()]);
    }

    public function create()
    {
        return view('admin.kupon.create');
    }

    public function store(Request $request)
    {
        $data = $this->validated($request);
        Kupon::create($data);

        return redirect()->route('backend.kupon.index')->with('success', 'Kupon berhasil dibuat.');
    }

    public function edit(Kupon $kupon)
    {
        return view('admin.kupon.edit', ['kupon' => $kupon]);
    }

    public function update(Request $request, Kupon $kupon)
    {
        $kupon->update($this->validated($request, $kupon));

        return redirect()->route('backend.kupon.index')->with('success', 'Kupon berhasil diperbarui.');
    }

    public function destroy(Kupon $kupon)
    {
        $kupon->delete();

        return redirect()->route('backend.kupon.index')->with('success', 'Kupon berhasil dihapus.');
    }

    private function validated(Request $request, ?Kupon $kupon = null): array
    {
        return $request->validate([
            'kode' => ['required', 'string', 'max:40', 'unique:kupon,kode,' . ($kupon?->id ?? 'NULL') . ',id'],
            'tipe' => ['required', 'in:persen,tetap'],
            'nilai' => ['required', 'numeric', 'min:0'],
            'minimum_belanja' => ['nullable', 'numeric', 'min:0'],
            'kuota_total' => ['required', 'integer', 'min:1'],
            'mulai' => ['nullable', 'date'],
            'selesai' => ['nullable', 'date', 'after:mulai'],
            'aktif' => ['boolean'],
        ]);
    }
}
