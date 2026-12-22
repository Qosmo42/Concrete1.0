<?php

namespace App\Http\Controllers\Seller;

use App\Http\Controllers\Controller;
use App\Models\Toko;
use App\Models\User;
use Closure;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Illuminate\View\View;
use Throwable;

class SellerSignupController extends Controller
{
    private const EMAIL_TERDAFTAR = 'Alamat email ini sudah terdaftar.';

    public function create(Request $request): View|RedirectResponse
    {
        $user = $request->user('web');

        if ($user && ! $user->isAdmin()) {
            return $this->redirectSeller($user);
        }

        return view('seller.signup', ['akunAdmin' => $user?->isAdmin() ?? false]);
    }

    public function store(Request $request): RedirectResponse
    {
        $user = $request->user('web');

        if ($user) {
            return $user->isAdmin() ? redirect()->route('seller.signup') : $this->redirectSeller($user);
        }

        $data = $request->validate([
            'nama' => ['required', 'string', 'max:255'],
            'email' => ['required', 'email', 'max:255', 'unique:user,email'],
            'password' => [
                'bail', 'required', 'string', 'min:8', 'confirmed',
                function (string $attribute, string $value, Closure $fail): void {
                    if (strlen($value) > 72 || str_contains($value, "\0")) {
                        $fail('Gunakan kata sandi yang valid dengan panjang maksimal 72 byte.');
                    }
                },
            ],
            'hp' => ['required', 'string', 'min:10', 'max:13', 'regex:/^\+?[0-9]+$/'],
            'nama_toko' => ['required', 'string', 'max:150'],
            'deskripsi' => ['required', 'string', 'max:2000'],
            'alamat' => ['required', 'string', 'max:255'],
            'logo' => ['nullable', 'image', 'mimes:jpg,jpeg,png,webp', 'max:2048'],
        ], [
            '*.required' => 'Kolom ini wajib diisi.',
            '*.max' => 'Isian terlalu panjang.',
            'email.email' => 'Masukkan alamat email yang valid.',
            'email.unique' => self::EMAIL_TERDAFTAR,
            'password.min' => 'Gunakan kata sandi minimal 8 karakter.',
            'password.confirmed' => 'Konfirmasi kata sandi belum cocok.',
            'hp.min' => 'Nomor HP harus berisi minimal 10 karakter.',
            'hp.regex' => 'Gunakan angka, dengan tanda + di awal jika diperlukan.',
            'logo.image' => 'Unggah logo dalam format JPG, PNG, atau WebP.',
            'logo.mimes' => 'Unggah logo dalam format JPG, PNG, atau WebP.',
            'logo.max' => 'Ukuran logo maksimal 2 MB.',
        ]);

        $data['password'] = Hash::make($data['password']);
        $logo = null;

        try {
            $seller = DB::transaction(function () use ($data, &$logo): User {
                try {
                    $seller = User::create([
                        'nama' => $data['nama'],
                        'email' => $data['email'],
                        'password' => $data['password'],
                        'hp' => $data['hp'],
                        'role' => User::ROLE_SELLER,
                        'status' => 1,
                    ]);
                } catch (UniqueConstraintViolationException) {
                    throw ValidationException::withMessages(['email' => self::EMAIL_TERDAFTAR]);
                }

                if ($file = $data['logo'] ?? null) {
                    $logo = Storage::disk('public')->putFileAs('toko', $file, $file->hashName());
                    abort_if($logo === false, 500, 'Logo toko tidak dapat disimpan.');
                }

                $seller->toko()->create([
                    'nama_toko' => $data['nama_toko'],
                    'slug' => Str::limit(Str::slug($data['nama_toko']) ?: 'toko', 230, '') . '-' . $seller->id,
                    'deskripsi' => $data['deskripsi'],
                    'alamat' => $data['alamat'],
                    'logo' => $logo,
                    'status' => Toko::STATUS_PENDING,
                ]);

                return $seller;
            });
        } catch (Throwable $exception) {
            if ($logo) {
                Storage::disk('public')->delete($logo);
            }

            throw $exception;
        }

        Auth::guard('web')->login($seller);
        $request->session()->regenerate();

        return redirect()->route('seller.dashboard')
            ->with('success', 'Toko berhasil diajukan, menunggu persetujuan admin');
    }

    private function redirectSeller(User $seller): RedirectResponse
    {
        return redirect()->route($seller->toko()->exists() ? 'seller.dashboard' : 'seller.register');
    }
}
