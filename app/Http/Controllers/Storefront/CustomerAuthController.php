<?php

namespace App\Http\Controllers\Storefront;

use App\Http\Controllers\Controller;
use App\Models\Customer;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\Rules\Password;
use Illuminate\Validation\ValidationException;

class CustomerAuthController extends Controller
{
    public function showRegister()
    {
        return Auth::guard('customer')->check()
            ? redirect()->route('storefront.home')
            : view('storefront.register');
    }

    public function register(Request $request)
    {
        $data = $request->validate([
            'nama' => ['required', 'string', 'max:255'],
            'email' => ['required', 'email', 'max:255', 'unique:customer,email'],
            'password' => ['required', 'string', 'max:72', 'confirmed', Password::min(8)],
        ], [
            '*.required' => 'Kolom ini wajib diisi.',
            '*.string' => 'Masukkan teks yang valid.',
            '*.max' => 'Isian terlalu panjang.',
            'email.email' => 'Masukkan alamat email yang valid.',
            'email.unique' => 'Alamat email ini sudah terdaftar.',
            'password.confirmed' => 'Konfirmasi kata sandi belum cocok.',
            'password.min' => 'Gunakan kata sandi minimal 8 karakter.',
        ]);

        $data['password'] = Hash::make($data['password']);
        Auth::guard('customer')->login(Customer::create($data));
        $request->session()->regenerate();

        return redirect()->intended(route('storefront.home'))->with('success', 'Selamat datang di Rakita!');
    }

    public function showLogin()
    {
        return Auth::guard('customer')->check()
            ? redirect()->route('storefront.home')
            : view('storefront.login');
    }

    public function login(Request $request)
    {
        $credentials = $request->validate([
            'email' => ['required', 'email', 'max:255'],
            'password' => ['required', 'string', 'max:72'],
        ], [
            '*.required' => 'Kolom ini wajib diisi.',
            '*.max' => 'Isian terlalu panjang.',
            'email.email' => 'Masukkan alamat email yang valid.',
            'password.string' => 'Masukkan kata sandi yang valid.',
        ]);

        if (! Auth::guard('customer')->attempt($credentials)) {
            throw ValidationException::withMessages(['email' => 'Email atau kata sandi tidak cocok.']);
        }

        $request->session()->regenerate();

        return redirect()->intended(route('storefront.home'));
    }

    public function logout(Request $request)
    {
        Auth::guard('customer')->logout();
        $request->session()->forget('url.intended');
        $request->session()->regenerate(true);

        return redirect()->route('storefront.home');
    }
}
