<?php

use App\Http\Controllers\Seller\DashboardController;
use App\Http\Controllers\Seller\SellerSignupController;
use App\Http\Controllers\Seller\TokoRegistrationController;
use Illuminate\Support\Facades\Route;

Route::get('/jadi-penjual', [SellerSignupController::class, 'create'])->name('seller.signup');
Route::post('/jadi-penjual', [SellerSignupController::class, 'store'])
    ->middleware('throttle:10,1,seller-signup')
    ->name('seller.signup.store');

Route::prefix('seller')->name('seller.')->middleware(['auth', 'seller'])->group(function () {
    Route::get('register', [TokoRegistrationController::class, 'create'])->name('register');
    Route::post('register', [TokoRegistrationController::class, 'store'])->name('register.store');
    Route::get('dashboard', DashboardController::class)->name('dashboard');
    Route::view('pesanan', 'seller.pesanan')->name('pesanan');
});
