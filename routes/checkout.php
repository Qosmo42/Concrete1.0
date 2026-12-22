<?php

use App\Http\Controllers\Checkout\CheckoutController;
use App\Http\Controllers\Checkout\OrderTrackingController;
use Illuminate\Support\Facades\Route;

Route::middleware('auth:customer')->controller(CheckoutController::class)->group(function () {
    Route::get('/checkout', 'index')->name('checkout.index');
    Route::post('/pesanan', 'store')->name('checkout.store');
    Route::get('/bayar/{kode_pesanan}', 'payment')->name('checkout.payment');
});

Route::get('/track-order', OrderTrackingController::class)->middleware('throttle:30,1')->name('track-order');
