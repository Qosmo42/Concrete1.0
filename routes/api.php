<?php

use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\DistributorMobileApiController;
use App\Http\Controllers\Api\OnboardingSubmissionController;
use App\Http\Controllers\Api\SuperAdminApiController;
use App\Http\Controllers\ShopPortalController;
use App\Http\Controllers\ShopPosController;
use Illuminate\Support\Facades\Route;

/*
|--------------------------------------------------------------------------
| Legacy / Marketing Website Endpoints (backwards-compatible)
|--------------------------------------------------------------------------
*/
Route::get('/health', [AuthController::class, 'health'])->name('api.health');

Route::prefix('onboarding')->group(function (): void {
    Route::post('/submissions', [OnboardingSubmissionController::class, 'store'])
        ->name('api.onboarding.submissions.store');
});

Route::prefix('auth')->group(function (): void {
    Route::post('/login', [AuthController::class, 'login'])->name('api.auth.login');

    Route::middleware('auth:sanctum')->group(function (): void {
        Route::get('/me', [AuthController::class, 'me'])->name('api.auth.me');
        Route::post('/logout', [AuthController::class, 'logout'])->name('api.auth.logout');
    });
});

/*
|--------------------------------------------------------------------------
| Bee2Bix Core REST API v1 (Mobile App & External Integrations)
|--------------------------------------------------------------------------
*/
Route::prefix('v1')->name('api.v1.')->group(function (): void {
    // Public & Health
    Route::get('/health', [AuthController::class, 'health'])->name('health');
    Route::post('/public/onboarding-submissions', [OnboardingSubmissionController::class, 'store'])
        ->name('public.onboarding');

    // Authentication (Sanctum)
    Route::prefix('auth')->name('auth.')->group(function (): void {
        Route::post('/login', [AuthController::class, 'login'])->name('login');

        Route::middleware('auth:sanctum')->group(function (): void {
            Route::get('/me', [AuthController::class, 'me'])->name('me');
            Route::post('/logout', [AuthController::class, 'logout'])->name('logout');
            Route::post('/logout-all', [AuthController::class, 'logoutAll'])->name('logout-all');
            Route::post('/change-password', [AuthController::class, 'changePassword'])->name('change-password');
        });
    });

    // Authenticated Role APIs
    Route::middleware('auth:sanctum')->group(function (): void {
        // 1. Shop Owner Mobile App API (Wholesale Ordering + My Stock + POS + Accounts)
        Route::prefix('shop')->name('shop.')->group(function (): void {
            Route::get('/overview', [ShopPortalController::class, 'overview'])->name('overview');
            Route::get('/deliveries-pulse', [ShopPortalController::class, 'deliveriesPulse'])->name('deliveries-pulse');
            Route::get('/distributors/{distributor}/catalog', [ShopPortalController::class, 'catalog'])->name('catalog');

            Route::get('/orders', [ShopPortalController::class, 'orders'])->name('orders.index');
            Route::post('/orders', [ShopPortalController::class, 'placeOrder'])->name('orders.store');
            Route::post('/orders/{order}/confirm-received', [ShopPortalController::class, 'confirmReceived'])->name('orders.confirm');
            Route::post('/orders/{order}/cancel', [ShopPortalController::class, 'cancelOrder'])->name('orders.cancel');

            Route::get('/payments', [ShopPortalController::class, 'payments'])->name('payments.index');
            Route::post('/payments', [ShopPortalController::class, 'submitPayment'])->name('payments.store');
            Route::get('/order-payments-summary', [ShopPortalController::class, 'orderPaymentsSummary'])->name('order-payments-summary');

            Route::get('/returns', [ShopPortalController::class, 'returns'])->name('returns.index');
            Route::post('/returns', [ShopPortalController::class, 'submitReturn'])->name('returns.store');

            Route::get('/stock', [ShopPortalController::class, 'stock'])->name('stock.index');
            Route::patch('/stock/{shopProduct}', [ShopPortalController::class, 'updateStockProduct'])->name('stock.update');
            Route::post('/stock/{shopProduct}/movement', [ShopPortalController::class, 'recordStockMovement'])->name('stock.movement');
            Route::post('/stock/merge', [ShopPortalController::class, 'mergeStockProducts'])->name('stock.merge');

            Route::get('/pos/products', [ShopPosController::class, 'products'])->name('pos.products');
            Route::get('/pos/sales', [ShopPosController::class, 'sales'])->name('pos.sales.index');
            Route::post('/pos/sales', [ShopPosController::class, 'storeSale'])->name('pos.sales.store');
            Route::get('/pos/sales/lookup', [ShopPosController::class, 'lookupBill'])->name('pos.sales.lookup');
            Route::post('/pos/sales/{sale}/void', [ShopPosController::class, 'voidSale'])->name('pos.sales.void');
            Route::get('/pos/credits', [ShopPosController::class, 'credits'])->name('pos.credits');
            Route::post('/pos/sales/{sale}/settle-credit', [ShopPosController::class, 'settleCredit'])->name('pos.sales.settle-credit');

            Route::get('/accounts', [ShopPosController::class, 'accounts'])->name('accounts.index');
            Route::post('/accounts/expenses', [ShopPosController::class, 'storeExpense'])->name('accounts.expenses.store');
            Route::delete('/accounts/expenses/{expense}', [ShopPosController::class, 'deleteExpense'])->name('accounts.expenses.destroy');

            Route::get('/profile', [ShopPortalController::class, 'profile'])->name('profile.show');
            Route::post('/profile', [ShopPortalController::class, 'updateProfile'])->name('profile.update');
            Route::post('/profile/password', [ShopPortalController::class, 'updatePassword'])->name('profile.password');
        });

        // 2. Distributor & Sales Rep Mobile App API
        Route::prefix('distributor')->name('distributor.')->group(function (): void {
            Route::get('/dashboard', [DistributorMobileApiController::class, 'dashboard'])->name('dashboard');
            Route::get('/orders-pulse', [DistributorMobileApiController::class, 'pendingOrdersPulse'])->name('orders-pulse');
            Route::get('/stock', [DistributorMobileApiController::class, 'stock'])->name('stock');

            Route::get('/orders', [DistributorMobileApiController::class, 'orders'])->name('orders.index');
            Route::get('/orders/{order}', [DistributorMobileApiController::class, 'showOrder'])->name('orders.show');
            Route::post('/orders/{order}/accept', [DistributorMobileApiController::class, 'acceptOrder'])->name('orders.accept');
            Route::post('/orders/{order}/ready', [DistributorMobileApiController::class, 'markReady'])->name('orders.ready');
            Route::post('/orders/{order}/dispatch', [DistributorMobileApiController::class, 'dispatchOrder'])->name('orders.dispatch');
            Route::post('/orders/{order}/confirm-delivery', [DistributorMobileApiController::class, 'confirmDelivery'])->name('orders.confirm-delivery');
            Route::post('/orders/{order}/cancel', [DistributorMobileApiController::class, 'cancelOrder'])->name('orders.cancel');

            Route::get('/shop-payments', [DistributorMobileApiController::class, 'shopPayments'])->name('shop-payments.index');
            Route::post('/shop-payments', [DistributorMobileApiController::class, 'storeShopPayment'])->name('shop-payments.store');
            Route::post('/shop-payments/{payment}/approve', [DistributorMobileApiController::class, 'approvePayment'])->name('shop-payments.approve');
            Route::post('/shop-payments/{payment}/reject', [DistributorMobileApiController::class, 'rejectPayment'])->name('shop-payments.reject');

            Route::get('/shops', [DistributorMobileApiController::class, 'shops'])->name('shops.index');
            Route::get('/sales-reps', [DistributorMobileApiController::class, 'salesReps'])->name('sales-reps.index');
        });

        // 3. Super Admin API
        Route::prefix('admin')->name('admin.')->group(function (): void {
            Route::get('/overview', [SuperAdminApiController::class, 'overview'])->name('overview');
            Route::get('/onboarding-submissions', [SuperAdminApiController::class, 'submissions'])->name('submissions');
            Route::get('/distributors', [SuperAdminApiController::class, 'distributors'])->name('distributors');
            Route::get('/shops', [SuperAdminApiController::class, 'shops'])->name('shops');
            Route::get('/orders', [SuperAdminApiController::class, 'orders'])->name('orders');
            Route::get('/analytics/distributor/{distributor}', [SuperAdminApiController::class, 'distributorAnalytics'])->name('analytics.distributor');
            Route::get('/analytics/shop/{shopUser}', [SuperAdminApiController::class, 'shopAnalytics'])->name('analytics.shop');
        });
    });
});
