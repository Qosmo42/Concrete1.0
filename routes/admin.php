<?php

use App\Http\Controllers\Admin\KuponController;
use App\Http\Controllers\Admin\PesananController;
use Illuminate\Support\Facades\Route;

Route::prefix('backend')->name('backend.')->middleware(['auth', 'admin'])->group(function () {
    Route::view('toko', 'admin.toko.index')->name('toko.index');
    Route::get('pesanan', PesananController::class)->name('pesanan.index');
    Route::resource('kupon', KuponController::class);
});
