<?php

namespace App\Http\Controllers;

use App\Models\Kategori;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Throwable;

class KategoriController extends Controller
{
    /**
     * Display a listing of the resource.
     */
    public function index()
    {
        $kategori = Kategori::orderBy('nama_kategori', 'asc')->get();
        return view('backend.v_kategori.index', [
            'judul' => 'Data Kategori',
            'index' => $kategori
        ]);
    }

    /**
     * Show the form for creating a new resource.
     */
    public function create()
    {
        return view('backend.v_kategori.create', [
            'judul' => 'Kategori',
        ]);
    }

    /**
     * Store a newly created resource in storage.
     */
    public function store(Request $request)
    {
        $this->save($request, new Kategori());

        return redirect()->route('backend.kategori.index')->with('success', 'Data berhasil tersimpan');
    }

    /**
     * Display the specified resource.
     */
    public function show(string $id)
    {
        //
    }

    /**
     * Show the form for editing the specified resource.
     */
    public function edit(string $id)
    {
        $kategori = Kategori::findOrFail($id);
        return view('backend.v_kategori.edit', [
            'judul' => 'Kategori',
            'edit' => $kategori
        ]);
    }

    /**
     * Update the specified resource in storage.
     */
    public function update(Request $request, string $id)
    {
        $this->save($request, Kategori::findOrFail($id));

        return redirect()->route('backend.kategori.index')->with('success', 'Data berhasil diperbaharui');
    }

    /**
     * Remove the specified resource from storage.
     */
    public function destroy(string $id)
    {
        $kategori = Kategori::findOrFail($id);
        $kategori->delete();

        if ($kategori->icon) {
            Storage::disk('public')->delete($kategori->icon);
        }

        return redirect()->route('backend.kategori.index')->with('success', 'Data berhasil dihapus');
    }

    private function save(Request $request, Kategori $kategori): void
    {
        $nama = $request->input('nama_kategori');
        $request->merge(['slug' => is_string($nama) ? Str::slug($nama) : null]);

        $namaUnik = Rule::unique('kategori', 'nama_kategori');
        $slugUnik = Rule::unique('kategori', 'slug');
        if ($kategori->exists) {
            $namaUnik->ignore($kategori);
            $slugUnik->ignore($kategori);
        }

        $data = $request->validate([
            'nama_kategori' => ['required', 'string', 'max:255', $namaUnik],
            'slug' => ['required', 'max:255', $slugUnik],
            'icon' => ['nullable', 'image', 'mimes:jpg,jpeg,png,webp', 'max:2048'],
        ], [
            'slug.required' => 'Gunakan huruf atau angka dalam nama kategori.',
            'slug.max' => 'Gunakan nama kategori yang lebih singkat.',
            'slug.unique' => 'Alamat kategori ini sudah digunakan. Pilih nama lain.',
        ]);

        $iconLama = $kategori->icon;
        $iconBaru = null;
        $file = $data['icon'] ?? null;
        unset($data['icon']);

        if ($file) {
            $iconBaru = Storage::disk('public')->putFileAs('kategori', $file, $file->hashName());
            abort_if($iconBaru === false, 500, 'Ikon kategori tidak dapat disimpan.');
            $data['icon'] = $iconBaru;
        }

        try {
            $kategori->fill($data)->save();
        } catch (Throwable $exception) {
            if ($iconBaru) {
                Storage::disk('public')->delete($iconBaru);
            }

            throw $exception;
        }

        if ($iconBaru && $iconLama) {
            Storage::disk('public')->delete($iconLama);
        }
    }
}
