<?php

namespace Tests\Feature;

use App\Models\Distributor;
use App\Models\Grn;
use App\Models\GrnItem;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\Product;
use App\Models\SalesRep;
use App\Models\Shop;
use App\Models\ShopProduct;
use App\Models\ShopReturn;
use App\Models\ShopSale;
use App\Models\ShopStockBatch;
use App\Models\Supplier;
use App\Models\User;
use App\Services\InventoryService;
use App\Support\ApiDocumentationSpec;
use App\Support\QrCodeSvg;
use Database\Seeders\UserSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Route;
use Tests\TestCase;

class DeveloperApiDocumentationAndRestApiTest extends TestCase
{
    use RefreshDatabase;

    public function test_developer_api_documentation_is_super_admin_only_and_renders_postman_reference(): void
    {
        $this->seed(UserSeeder::class);
        $admin = User::where('email', 'bee2bix2027@gmail.com')->firstOrFail();

        $shopUser = User::create([
            'name' => 'Shop Tester',
            'email' => 'shop-docs@bee2bix.lk',
            'password' => Hash::make('Shop@#2027'),
            'role' => User::ROLE_SHOP_OWNER,
            'is_active' => true,
        ]);

        // Guests redirect to login; non-super-admins get 403
        $this->get('/admin/developer/api-documentation')->assertRedirect('/');
        $this->actingAs($shopUser)->get('/admin/developer/api-documentation')->assertForbidden();

        // Admin sidebar contains Developer -> API Documentation
        $this->actingAs($admin)
            ->get('/admin')
            ->assertOk()
            ->assertSee('Developer')
            ->assertSee('API Documentation');

        // Super Admin loads full Postman-ready API Reference
        $this->actingAs($admin)
            ->get('/admin/developer/api-documentation')
            ->assertOk()
            ->assertSee('API Reference')
            ->assertSee('REST API v1.0')
            ->assertSee('Super Admin Only')
            ->assertSee('POSTMAN REQUEST CONFIGURATION')
            ->assertSee('Health &amp; Public Onboarding', false)
            ->assertSee('Authentication (Sanctum)')
            ->assertSee('SHOP OWNER MOBILE API')
            ->assertSee('DISTRIBUTOR &amp; SALES REP API', false)
            ->assertSee('SUPER ADMIN API')
            ->assertSee('/api/v1/auth/login')
            ->assertSee('/api/v1/shop/pos/sales');
    }

    public function test_rest_api_v1_health_auth_and_role_endpoints_work_with_sanctum(): void
    {
        $this->seed(UserSeeder::class);
        $admin = User::where('email', 'bee2bix2027@gmail.com')->firstOrFail();

        // 1. Public Health Check
        $this->getJson('/api/v1/health')
            ->assertOk()
            ->assertJsonPath('ok', true)
            ->assertJsonPath('service', 'Bee2Bix Core REST API');

        // Set up Distributor, Sales Rep, Shop Owner, and Order
        $distUser = User::create([
            'name' => 'Go Cart Owner',
            'email' => 'gocart-api@bee2bix.lk',
            'password' => Hash::make('Dist@#2027'),
            'role' => User::ROLE_DISTRIBUTOR,
            'is_active' => true,
        ]);

        $distributor = Distributor::create([
            'user_id' => $distUser->id,
            'business_name' => 'Go Cart API',
            'owner_name' => 'Go Cart Owner',
            'personal_contact' => '+94 77 111 1111',
            'personal_email' => 'gocart-api@bee2bix.lk',
            'industry_type' => 'FMCG & Grocery Wholesale',
            'location_address' => 'Colombo 11',
            'business_contact' => '+94 11 222 2222',
            'business_email' => 'gocart-api@bee2bix.lk',
            'subscription_plan' => 'Growth',
            'subscription_status' => Distributor::SUBSCRIPTION_ACTIVE,
            'status' => Distributor::STATUS_ACTIVE,
        ]);

        $repUser = User::create([
            'name' => 'Nuwan Rep',
            'email' => 'rep-api@bee2bix.lk',
            'password' => Hash::make('Rep@#2027'),
            'role' => User::ROLE_SALES_REP,
            'is_active' => true,
        ]);

        $rep = SalesRep::create([
            'distributor_id' => $distributor->id,
            'user_id' => $repUser->id,
            'name' => 'Nuwan Rep',
            'id_no' => '950011223V',
            'email' => 'rep-api@bee2bix.lk',
            'phone' => '+94 77 333 3333',
            'is_active' => true,
        ]);

        $shopUser = User::create([
            'name' => 'Jude Perera',
            'email' => 'jude-api@bee2bix.lk',
            'password' => Hash::make('Shop@#2027'),
            'role' => User::ROLE_SHOP_OWNER,
            'is_active' => true,
        ]);

        $shop = Shop::create([
            'distributor_id' => $distributor->id,
            'user_id' => $shopUser->id,
            'shop_name' => 'Jude Grocery API',
            'owner_name' => 'Jude Perera',
            'contact_no' => '+94 77 444 4444',
            'location' => 'Maharagama',
            'email' => 'jude-api@bee2bix.lk',
            'credit_limit' => 250000,
            'credit_balance' => 0,
            'status' => Shop::STATUS_APPROVED,
        ]);

        $order = Order::create([
            'distributor_id' => $distributor->id,
            'shop_id' => $shop->id,
            'sales_rep_id' => $rep->id,
            'payment_method' => Order::PAYMENT_COD,
            'subtotal' => 5000,
            'discount_total' => 0,
            'total_amount' => 5000,
            'status' => Order::STATUS_OUT_FOR_DELIVERY,
            'delivery_otp' => '654321',
        ]);

        // 2. Shop Owner Sanctum login + Mobile endpoints + RBAC isolation
        $shopToken = $this->postJson('/api/v1/auth/login', [
            'email' => 'jude-api@bee2bix.lk',
            'password' => 'Shop@#2027',
            'device_name' => 'flutter-test',
        ])->assertOk()
            ->assertJsonPath('token_type', 'Bearer')
            ->assertJsonPath('user.role', User::ROLE_SHOP_OWNER)
            ->json('token');

        $this->withToken($shopToken)->getJson('/api/v1/auth/me')->assertOk()->assertJsonPath('user.email', 'jude-api@bee2bix.lk');
        $this->withToken($shopToken)->getJson('/api/v1/shop/overview')->assertOk()->assertJsonPath('ok', true);
        $this->withToken($shopToken)->getJson('/api/v1/shop/stock')->assertOk()->assertJsonPath('ok', true);
        $this->withToken($shopToken)->getJson('/api/v1/shop/pos/products')->assertOk()->assertJsonPath('ok', true);
        $this->withToken($shopToken)->getJson('/api/v1/shop/accounts')->assertOk()->assertJsonPath('ok', true);
        $this->withToken($shopToken)->getJson('/api/v1/shop/profile')->assertOk()->assertJsonPath('ok', true);
        $this->withToken($shopToken)->getJson('/api/v1/admin/overview')->assertForbidden();
        $this->withToken($shopToken)->getJson('/api/v1/distributor/dashboard')->assertForbidden();

        // 3. Distributor Owner & Sales Rep Sanctum endpoints + OTP secrecy
        $this->app['auth']->forgetGuards();
        $distToken = $distUser->createToken('dist-mobile')->plainTextToken;
        $this->withToken($distToken)->getJson('/api/v1/distributor/dashboard')->assertOk()->assertJsonPath('role', User::ROLE_DISTRIBUTOR);
        $this->withToken($distToken)->getJson('/api/v1/distributor/stock')->assertOk();
        $this->withToken($distToken)->getJson('/api/v1/distributor/shops')->assertOk();
        $this->withToken($distToken)->getJson('/api/v1/distributor/sales-reps')->assertOk();
        $this->withToken($distToken)->getJson("/api/v1/distributor/orders/{$order->id}")->assertOk()->assertJsonPath('order.delivery_otp', '654321');

        $this->app['auth']->forgetGuards();
        $repToken = $repUser->createToken('rep-mobile')->plainTextToken;
        $this->withToken($repToken)->getJson('/api/v1/distributor/dashboard')->assertOk()->assertJsonPath('role', User::ROLE_SALES_REP);
        $this->withToken($repToken)->getJson("/api/v1/distributor/orders/{$order->id}")->assertOk()->assertJsonPath('order.delivery_otp', null);
        $this->withToken($repToken)->getJson('/api/v1/distributor/shops')->assertForbidden();
        $this->withToken($repToken)->getJson('/api/v1/distributor/sales-reps')->assertForbidden();

        // 4. Super Admin Sanctum endpoints + P&L API
        $this->app['auth']->forgetGuards();
        $adminToken = $admin->createToken('admin-api')->plainTextToken;
        $this->withToken($adminToken)->getJson('/api/v1/admin/overview')->assertOk()->assertJsonPath('ok', true);
        $this->withToken($adminToken)->getJson('/api/v1/admin/distributors')->assertOk()->assertJsonPath('ok', true);
        $this->withToken($adminToken)->getJson('/api/v1/admin/shops')->assertOk()->assertJsonPath('ok', true);
        $this->withToken($adminToken)->getJson('/api/v1/admin/orders')->assertOk()->assertJsonPath('ok', true);
        $this->withToken($adminToken)->getJson("/api/v1/admin/analytics/distributor/{$distributor->id}")->assertOk()->assertJsonPath('ok', true);
        $this->withToken($adminToken)->getJson("/api/v1/admin/analytics/shop/{$shopUser->id}")->assertOk()->assertJsonPath('ok', true);

        // 5. Logout-all revokes tokens cleanly
        $this->withToken($adminToken)->postJson('/api/v1/auth/logout-all')->assertOk()->assertJsonPath('revoked_tokens', 1);
    }

    public function test_audit_fixes_cancel_rollback_subscription_guard_qr_delivery_pdf_report_and_customer_credits(): void
    {
        $distUser = User::create([
            'name' => 'Audit Dist Owner',
            'email' => 'audit-dist@bee2bix.lk',
            'password' => Hash::make('Dist@#2027'),
            'role' => User::ROLE_DISTRIBUTOR,
            'is_active' => true,
        ]);

        $distributor = Distributor::create([
            'user_id' => $distUser->id,
            'business_name' => 'Audit Wholesale',
            'owner_name' => 'Audit Dist Owner',
            'personal_contact' => '+94 77 000 1111',
            'personal_email' => 'audit-dist@bee2bix.lk',
            'industry_type' => 'FMCG & Grocery Wholesale',
            'location_address' => 'Colombo',
            'business_contact' => '+94 11 000 1111',
            'business_email' => 'audit-dist@bee2bix.lk',
            'subscription_plan' => 'Growth',
            'subscription_status' => Distributor::SUBSCRIPTION_ACTIVE,
            'subscription_expires_at' => now()->addMonth(),
            'status' => Distributor::STATUS_ACTIVE,
        ]);

        $repUser = User::create([
            'name' => 'Audit Rep',
            'email' => 'audit-rep@bee2bix.lk',
            'password' => Hash::make('Rep@#2027'),
            'role' => User::ROLE_SALES_REP,
            'is_active' => true,
        ]);

        $rep = SalesRep::create([
            'distributor_id' => $distributor->id,
            'user_id' => $repUser->id,
            'name' => 'Audit Rep',
            'id_no' => '991122334V',
            'email' => 'audit-rep@bee2bix.lk',
            'phone' => '+94 77 555 0000',
            'is_active' => true,
        ]);

        $shopUser = User::create([
            'name' => 'Audit Shop Owner',
            'email' => 'audit-shop@bee2bix.lk',
            'password' => Hash::make('Shop@#2027'),
            'role' => User::ROLE_SHOP_OWNER,
            'is_active' => true,
        ]);

        $shop = Shop::create([
            'distributor_id' => $distributor->id,
            'user_id' => $shopUser->id,
            'shop_name' => 'Audit Retail Mart',
            'owner_name' => 'Audit Shop Owner',
            'contact_no' => '+94 77 666 7777',
            'location' => 'Nugegoda',
            'email' => 'audit-shop@bee2bix.lk',
            'credit_limit' => 100000,
            'credit_balance' => 0,
            'status' => Shop::STATUS_APPROVED,
        ]);

        $supplier = Supplier::create([
            'distributor_id' => $distributor->id,
            'name' => 'Audit Supplier',
            'phone' => '+94 11 777 8888',
        ]);

        $product = Product::create([
            'distributor_id' => $distributor->id,
            'product_code' => 'AUD-01',
            'barcode' => '8888000011112',
            'name' => 'Audit Drink 500ml',
            'wholesale_price' => 150,
            'stock_quantity' => 0,
        ]);

        $grn = Grn::create([
            'distributor_id' => $distributor->id,
            'supplier_id' => $supplier->id,
            'grn_invoice_no' => 'GRN-AUD-001',
            'type' => Grn::TYPE_DIRECT,
            'received_date' => now()->toDateString(),
        ]);

        GrnItem::create([
            'grn_id' => $grn->id,
            'product_id' => $product->id,
            'product_code' => 'AUD-01',
            'product_name' => 'Audit Drink 500ml',
            'packaging_type' => 'unit',
            'pack_quantity' => 50,
            'items_per_pack' => 1,
            'pack_price' => 120,
            'unit_price' => 120,
            'quantity' => 50,
            'total_price' => 6000,
            'selling_unit_price' => 150,
        ]);
        app(InventoryService::class)->finalizeGrn($grn);
        $this->assertEquals(50.0, (float) $product->fresh()->stock_quantity);

        // 1. Mobile API full order workflow: accept -> ready -> dispatch -> QR confirm-delivery
        $order = Order::create([
            'distributor_id' => $distributor->id,
            'shop_id' => $shop->id,
            'payment_method' => Order::PAYMENT_CREDIT,
            'subtotal' => 1500,
            'discount_total' => 0,
            'total_amount' => 1500,
            'status' => Order::STATUS_PENDING,
        ]);
        OrderItem::create([
            'order_id' => $order->id,
            'product_id' => $product->id,
            'product_name' => $product->name,
            'unit_price' => 150,
            'discount_percentage' => 0,
            'quantity' => 10,
            'line_total' => 1500,
        ]);

        // Live new-order pulse returns pending order for Distributor Owner
        $this->actingAs($distUser)
            ->getJson('/distributor/api/pending-orders-pulse')
            ->assertOk()
            ->assertJsonPath('pending_count', 1)
            ->assertJsonPath('latest_order.id', $order->id);

        // Distributor Reports page with P&L + PDF Report Download
        $this->actingAs($distUser)
            ->get('/distributor/reports')
            ->assertOk()
            ->assertSee('Distributor Profit &amp; Loss Statement', false)
            ->assertSee('Download PDF Report');

        $this->actingAs($distUser)
            ->get('/distributor/reports/pdf?period=month')
            ->assertOk()
            ->assertHeader('content-type', 'application/pdf');

        // Sanctum API accept -> ready -> dispatch -> Sales Rep QR delivery confirmation
        $this->app['auth']->forgetGuards();
        $distToken = $distUser->createToken('dist-flow')->plainTextToken;
        $this->withToken($distToken)->postJson("/api/v1/distributor/orders/{$order->id}/accept")->assertOk();
        $this->withToken($distToken)->postJson("/api/v1/distributor/orders/{$order->id}/ready")->assertOk();
        $dispatched = $this->withToken($distToken)->postJson("/api/v1/distributor/orders/{$order->id}/dispatch", [
            'sales_rep_id' => $rep->id,
        ])->assertOk();

        $otp = $dispatched->json('order.delivery_otp');
        $this->assertNotEmpty($otp);
        $qrPayload = "BEE2BIX-DELIVERY|{$order->order_number}|{$otp}";
        $this->assertStringContainsString('<svg', QrCodeSvg::toSvg($qrPayload));

        // Shop Owner live Incoming Delivery pulse detects the dispatched order & OTP immediately
        $this->app['auth']->forgetGuards();
        $this->actingAs($shopUser)
            ->getJson('/shop/api/deliveries-pulse')
            ->assertOk()
            ->assertJsonPath('count', 1)
            ->assertJsonPath('latest_delivery.id', $order->id)
            ->assertJsonPath('latest_delivery.delivery_otp', $otp);

        $this->app['auth']->forgetGuards();
        $repToken = $repUser->createToken('rep-qr')->plainTextToken;
        $this->withToken($repToken)->postJson("/api/v1/distributor/orders/{$order->id}/confirm-delivery", [
            'otp' => $qrPayload,
        ])->assertOk();

        $this->assertSame(Order::STATUS_DELIVERED, $order->fresh()->status);
        $shopProd = ShopProduct::where('user_id', $shopUser->id)->where('barcode', '8888000011112')->firstOrFail();
        $this->assertEquals(10.0, (float) $shopProd->stock_quantity);

        // 2. Shop Return Approval auto-deducts returned units from Shop Shelf Stock!
        $return = ShopReturn::create([
            'distributor_id' => $distributor->id,
            'shop_id' => $shop->id,
            'order_id' => $order->id,
            'product_id' => $product->id,
            'quantity' => 2,
            'unit_price' => 150,
            'condition' => ShopReturn::CONDITION_DAMAGED,
            'reason' => 'Damaged in transit',
            'status' => ShopReturn::STATUS_PENDING,
        ]);
        app(InventoryService::class)->approveShopReturn($return, false);
        $this->assertEquals(8.0, (float) $shopProd->fresh()->stock_quantity);
        $this->assertEquals(1200.0, (float) $shop->fresh()->credit_balance);

        // 3. Cancel Accepted Credit Order restores warehouse stock + reverses shop credit balance
        $order2 = Order::create([
            'distributor_id' => $distributor->id,
            'shop_id' => $shop->id,
            'payment_method' => Order::PAYMENT_CREDIT,
            'subtotal' => 750,
            'discount_total' => 0,
            'total_amount' => 750,
            'status' => Order::STATUS_PENDING,
        ]);
        OrderItem::create([
            'order_id' => $order2->id,
            'product_id' => $product->id,
            'product_name' => $product->name,
            'unit_price' => 150,
            'discount_percentage' => 0,
            'quantity' => 5,
            'line_total' => 750,
        ]);

        app(InventoryService::class)->acceptOrder($order2);
        $this->assertEquals(35.0, (float) $product->fresh()->stock_quantity);
        $this->assertEquals(1950.0, (float) $shop->fresh()->credit_balance);

        $this->app['auth']->forgetGuards();
        $this->withToken($distToken)->postJson("/api/v1/distributor/orders/{$order2->id}/cancel", [
            'reason' => 'Shop requested cancellation',
        ])->assertOk();

        $this->assertSame(Order::STATUS_CANCELLED, $order2->fresh()->status);
        $this->assertEquals(40.0, (float) $product->fresh()->stock_quantity);
        $this->assertEquals(1200.0, (float) $shop->fresh()->credit_balance);

        // 4. POS Walk-in Customer Credit Ledger (partial + full settlement)
        $creditSale = ShopSale::create([
            'user_id' => $shopUser->id,
            'bill_number' => 'POS-AUD-CRED-0001',
            'customer_name' => 'Saman Walk-in',
            'customer_phone' => '0771122334',
            'payment_method' => ShopSale::METHOD_CREDIT,
            'subtotal' => 1000,
            'discount_amount' => 0,
            'total_amount' => 1000,
            'cost_total' => 700,
            'profit_total' => 300,
            'status' => ShopSale::STATUS_COMPLETED,
            'sold_at' => now(),
        ]);

        $this->app['auth']->forgetGuards();
        $shopToken = $shopUser->createToken('shop-cred')->plainTextToken;
        $this->withToken($shopToken)->getJson('/api/v1/shop/pos/credits')
            ->assertOk()
            ->assertJsonPath('total_receivable', 1000)
            ->assertJsonPath('unpaid_count', 1);

        // Partial payment LKR 400
        $this->withToken($shopToken)->postJson("/api/v1/shop/pos/sales/{$creditSale->id}/settle-credit", [
            'amount' => 400,
            'payment_method' => 'cash',
        ])->assertOk();
        $this->assertEquals(600.0, $creditSale->fresh()->credit_balance_due);
        $this->assertSame('partial', $creditSale->fresh()->credit_status);

        // Settle remaining balance LKR 600
        $this->withToken($shopToken)->postJson("/api/v1/shop/pos/sales/{$creditSale->id}/settle-credit", [
            'payment_method' => 'bank_transfer',
        ])->assertOk();
        $this->assertEquals(0.0, $creditSale->fresh()->credit_balance_due);
        $this->assertSame('settled', $creditSale->fresh()->credit_status);

        // 5. Expired / Suspended distributor subscription blocks BOTH Web and Mobile login
        $distributor->update(['subscription_status' => Distributor::SUBSCRIPTION_SUSPENDED]);
        $this->postJson('/api/v1/auth/login', [
            'email' => 'audit-dist@bee2bix.lk',
            'password' => 'Dist@#2027',
        ])->assertStatus(403);
        $this->postJson('/login', [
            'email' => 'audit-rep@bee2bix.lk',
            'password' => 'Rep@#2027',
        ])->assertStatus(403);
    }

    public function test_api_documentation_spec_matches_every_live_api_v1_route_one_to_one(): void
    {
        $liveRoutes = collect(Route::getRoutes()->getRoutes())
            ->filter(fn ($route) => str_starts_with($route->uri(), 'api/v1/'))
            ->flatMap(function ($route) {
                $methods = array_values(array_diff($route->methods(), ['HEAD', 'OPTIONS']));
                return collect($methods)->map(fn ($m) => strtoupper($m) . ' /' . $route->uri());
            })
            ->unique()
            ->sort()
            ->values()
            ->all();

        $documentedRoutes = collect(ApiDocumentationSpec::groups())
            ->flatMap(fn (array $g) => $g['sections'])
            ->flatMap(fn (array $s) => $s['endpoints'])
            ->map(fn (array $ep) => strtoupper($ep['method']) . ' ' . $ep['path'])
            ->unique()
            ->sort()
            ->values()
            ->all();

        $missingFromDocs = array_values(array_diff($liveRoutes, $documentedRoutes));
        $phantomInDocs = array_values(array_diff($documentedRoutes, $liveRoutes));

        $this->assertSame([], $missingFromDocs, 'Live /api/v1 routes missing from ApiDocumentationSpec: ' . implode(', ', $missingFromDocs));
        $this->assertSame([], $phantomInDocs, 'Documented routes in ApiDocumentationSpec that do not exist in routes/api.php: ' . implode(', ', $phantomInDocs));
        $this->assertGreaterThanOrEqual(45, count($documentedRoutes));
    }
}
