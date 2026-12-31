<?php

use App\Http\Controllers\AdminAnalyticsPdfController;
use App\Http\Controllers\AdminApiDocsController;
use App\Http\Controllers\DistributorExportController;
use App\Http\Controllers\ShopPortalController;
use App\Http\Controllers\ShopPosController;
use App\Http\Controllers\WebAuthController;
use Illuminate\Support\Facades\Route;

Route::get('/', [WebAuthController::class, 'showLogin'])->name('login');
Route::post('/login', [WebAuthController::class, 'login'])->name('login.attempt');
Route::post('/logout', [WebAuthController::class, 'logout'])->middleware('auth')->name('logout');

Route::middleware('auth')->group(function (): void {
    // Super Admin Developer API Documentation & Analytics PDF Exports
    Route::get('/admin/developer/api-documentation', [AdminApiDocsController::class, 'show'])
        ->name('admin.developer.api-docs');
    Route::get('/admin/analytics/distributor-pdf', [AdminAnalyticsPdfController::class, 'distributorPdf'])
        ->name('admin.analytics.distributor-pdf');
    Route::get('/admin/analytics/shop-pdf', [AdminAnalyticsPdfController::class, 'shopPdf'])
        ->name('admin.analytics.shop-pdf');

    // Shop Owner Portal & API
    Route::get('/shop', [WebAuthController::class, 'shopDashboard'])->name('shop.dashboard');
    Route::get('/shop/orders/{order}/invoice', [ShopPortalController::class, 'invoice'])->name('shop.orders.invoice');
    Route::get('/shop/pos/sales/{sale}/receipt', [ShopPosController::class, 'receipt'])->name('shop.pos.receipt');
    Route::get('/shop/accounts/export', [ShopPosController::class, 'exportAccountsCsv'])->name('shop.accounts.export');
    Route::get('/shop/order-payments-summary/export', [ShopPortalController::class, 'exportOrderPaymentsSummaryCsv'])->name('shop.order-payments-summary.export');

    Route::prefix('/shop/api')->group(function (): void {
        Route::get('/overview', [ShopPortalController::class, 'overview'])->name('shop.api.overview');
        Route::get('/deliveries-pulse', [ShopPortalController::class, 'deliveriesPulse'])->name('shop.api.deliveries-pulse');
        Route::get('/distributors/{distributor}/catalog', [ShopPortalController::class, 'catalog'])->name('shop.api.catalog');
        Route::get('/orders', [ShopPortalController::class, 'orders'])->name('shop.api.orders.index');
        Route::post('/orders', [ShopPortalController::class, 'placeOrder'])->name('shop.api.orders.store');
        Route::post('/orders/{order}/confirm-received', [ShopPortalController::class, 'confirmReceived'])->name('shop.api.orders.confirm');
        Route::post('/orders/{order}/cancel', [ShopPortalController::class, 'cancelOrder'])->name('shop.api.orders.cancel');
        Route::get('/payments', [ShopPortalController::class, 'payments'])->name('shop.api.payments.index');
        Route::post('/payments', [ShopPortalController::class, 'submitPayment'])->name('shop.api.payments.store');
        Route::get('/order-payments-summary', [ShopPortalController::class, 'orderPaymentsSummary'])->name('shop.api.order-payments-summary');
        Route::get('/returns', [ShopPortalController::class, 'returns'])->name('shop.api.returns.index');
        Route::post('/returns', [ShopPortalController::class, 'submitReturn'])->name('shop.api.returns.store');
        Route::get('/stock', [ShopPortalController::class, 'stock'])->name('shop.api.stock.index');
        Route::patch('/stock/{shopProduct}', [ShopPortalController::class, 'updateStockProduct'])->name('shop.api.stock.update');
        Route::post('/stock/{shopProduct}/movement', [ShopPortalController::class, 'recordStockMovement'])->name('shop.api.stock.movement');
        Route::post('/stock/merge', [ShopPortalController::class, 'mergeStockProducts'])->name('shop.api.stock.merge');
        Route::get('/pos/products', [ShopPosController::class, 'products'])->name('shop.api.pos.products');
        Route::get('/pos/sales', [ShopPosController::class, 'sales'])->name('shop.api.pos.sales.index');
        Route::post('/pos/sales', [ShopPosController::class, 'storeSale'])->name('shop.api.pos.sales.store');
        Route::get('/pos/sales/lookup', [ShopPosController::class, 'lookupBill'])->name('shop.api.pos.sales.lookup');
        Route::post('/pos/sales/{sale}/void', [ShopPosController::class, 'voidSale'])->name('shop.api.pos.sales.void');
        Route::get('/pos/credits', [ShopPosController::class, 'credits'])->name('shop.api.pos.credits');
        Route::post('/pos/sales/{sale}/settle-credit', [ShopPosController::class, 'settleCredit'])->name('shop.api.pos.sales.settle-credit');
        Route::get('/accounts', [ShopPosController::class, 'accounts'])->name('shop.api.accounts.index');
        Route::post('/accounts/expenses', [ShopPosController::class, 'storeExpense'])->name('shop.api.accounts.expenses.store');
        Route::delete('/accounts/expenses/{expense}', [ShopPosController::class, 'deleteExpense'])->name('shop.api.accounts.expenses.destroy');
        Route::get('/profile', [ShopPortalController::class, 'profile'])->name('shop.api.profile.show');
        Route::post('/profile', [ShopPortalController::class, 'updateProfile'])->name('shop.api.profile.update');
        Route::post('/profile/password', [ShopPortalController::class, 'updatePassword'])->name('shop.api.profile.password');
    });

    // Distributor Exports & Invoices
    Route::get('/distributor/orders/{order}/invoice', [DistributorExportController::class, 'invoice'])
        ->name('distributor.orders.invoice');

    Route::get('/distributor/shop-payments/{shopPayment}/invoice', [DistributorExportController::class, 'shopPaymentInvoice'])
        ->name('distributor.shop-payments.invoice');

    Route::get('/distributor/supplier-payments/{supplierPayment}/invoice', [DistributorExportController::class, 'supplierPaymentInvoice'])
        ->name('distributor.supplier-payments.invoice');

    Route::get('/distributor/grns/{grn}/pdf/{mode?}', [DistributorExportController::class, 'grnPdf'])
        ->whereIn('mode', ['download', 'print', 'stream'])
        ->name('distributor.grns.pdf');

    Route::get('/distributor/reports/export/{type}', [DistributorExportController::class, 'exportReport'])
        ->name('distributor.reports.export');

    Route::get('/distributor/reports/pdf', [DistributorExportController::class, 'reportPdf'])
        ->name('distributor.reports.pdf');

    Route::get('/distributor/api/pending-orders-pulse', [DistributorExportController::class, 'pendingOrdersPulse'])
        ->name('distributor.orders.pulse');
});
