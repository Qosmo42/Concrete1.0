<?php

namespace App\Http\Controllers\Seller;

use App\Http\Controllers\Controller;
use App\Models\Toko;
use App\Models\User;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Illuminate\View\View;
use Throwable;

class TokoRegistrationController extends Controller
{
    public function create(Request $request): View|RedirectResponse
    {
        return $request->user()->toko
            ? redirect()->route('seller.dashboard')
            : view('seller.register');
    }

    public function store(Request $request): RedirectResponse
    {
        $data = $request->validate([
            'nama_toko' => ['required', 'string', 'max:150'],
            'deskripsi' => ['required', 'string', 'max:2000'],
            'alamat' => ['required', 'string', 'max:255'],
            'logo' => ['nullable', 'image', 'mimes:jpg,jpeg,png,webp', 'max:2048'],
        ]);

        $sellerId = $request->user()->getKey();
        $logo = null;

        try {
            DB::transaction(function () use ($sellerId, $data, &$logo): void {
                // Kunci akun agar dua pengajuan dari seller yang sama tidak membuat dua toko.
                $seller = User::query()->lockForUpdate()->findOrFail($sellerId);

                if ($seller->toko()->exists()) {
                    throw ValidationException::withMessages(['nama_toko' => 'Akun ini sudah memiliki toko.']);
                }

                $slug = (Str::slug($data['nama_toko']) ?: 'toko') . '-' . $sellerId;
                $file = $data['logo'] ?? null;
                if ($file) {
                    $logo = Storage::disk('public')->putFileAs('toko', $file, $file->hashName());
                    abort_if($logo === false, 500, 'Logo toko tidak dapat disimpan.');
                }

                $seller->toko()->create([
                    'nama_toko' => $data['nama_toko'],
                    'deskripsi' => $data['deskripsi'],
                    'alamat' => $data['alamat'],
                    'slug' => $slug,
                    'logo' => $logo,
                    'status' => Toko::STATUS_PENDING,
                ]);
            });
        } catch (Throwable $exception) {
            if ($logo) {
                Storage::disk('public')->delete($logo);
            }

            throw $exception;
        }

        return redirect()->route('seller.dashboard')->with('success', 'Toko berhasil diajukan ke tim Rakita.');
    }
}
