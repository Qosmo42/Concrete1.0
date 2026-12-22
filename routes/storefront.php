<?php

use App\Http\Controllers\Storefront\CustomerAuthController;
use App\Http\Controllers\Storefront\ReviewController;
use App\Http\Controllers\Storefront\StorefrontController;
use Illuminate\Support\Facades\Route;

Route::get('/', [StorefrontController::class, 'home'])->name('storefront.home');
Route::get('/produk/{slug}', [StorefrontController::class, 'product'])->name('storefront.product');
Route::get('/toko/{slug}', [StorefrontController::class, 'shop'])->name('storefront.shop');
Route::post('/produk/{slug}/ulasan', [ReviewController::class, 'store'])->middleware('auth:customer')->name('storefront.review.store');

Route::prefix('customer')->name('customer.')->controller(CustomerAuthController::class)->group(function () {
    Route::get('/register', 'showRegister')->name('register');
    Route::post('/register', 'register')->middleware('throttle:10,1')->name('register.store');
    Route::get('/login', 'showLogin')->name('login');
    Route::post('/login', 'login')->middleware('throttle:10,1')->name('login.store');
    Route::post('/logout', 'logout')->middleware('auth:customer')->name('logout');
});

Route::view('/keranjang', 'storefront.cart')->middleware('auth:customer')->name('storefront.cart');
