<?php

namespace Tests\Feature;

use App\Models\Distributor;
use App\Models\Grn;
use App\Models\GrnItem;
use App\Models\Measurement;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\Product;
use App\Models\ProductCategory;
use App\Models\PurchaseOrder;
use App\Models\PurchaseOrderItem;
use App\Models\SalesRep;
use App\Models\Shop;
use App\Models\ShopPayment;
use App\Models\ShopReturn;
use App\Models\StockBatch;
use App\Models\Supplier;
use App\Models\SupplierPayment;
use App\Models\SupplierReturn;
use App\Models\User;
use App\Services\InventoryService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;

class DistributorPortalTest extends TestCase
{
    use RefreshDatabase;

    private function createDistributorAccount(string $email, string $businessName): array
    {
        $user = User::create([
            'name' => "{$businessName} Owner",
            'email' => $email,
            'password' => Hash::make('Dist@#2027'),
            'role' => User::ROLE_DISTRIBUTOR,
            'is_active' => true,
        ]);

        $distributor = Distributor::create([
            'user_id' => $user->id,
            'business_name' => $businessName,
            'owner_name' => "{$businessName} Owner",
            'personal_contact' => '+94 77 123 4567',
            'personal_email' => $email,
            'industry_type' => 'FMCG & Grocery Wholesale',
            'location_address' => 'No. 10, Pettah, Colombo 11',
            'business_contact' => '+94 11 234 5678',
            'business_email' => $email,
            'subscription_plan' => 'Growth',
            'subscription_status' => Distributor::SUBSCRIPTION_ACTIVE,
            'status' => Distributor::STATUS_ACTIVE,
        ]);

        return [$user, $distributor];
    }

    public function test_distributor_creation_auto_seeds_standard_measurements_and_portal_pages_load(): void
    {
        [$user, $distributor] = $this->createDistributorAccount('gocart@test.lk', 'Go Cart Wholesale');

        $this->assertSame(10, Measurement::where('distributor_id', $distributor->id)->count());
        $this->assertTrue(Measurement::where('distributor_id', $distributor->id)->where('symbol', 'kg')->exists());
        $this->assertTrue(Measurement::where('distributor_id', $distributor->id)->where('symbol', 'bottle')->exists());

        $routes = [
            '/distributor',
            '/distributor/suppliers',
            '/distributor/measurements',
            '/distributor/product-categories',
            '/distributor/brands',
            '/distributor/products',
            '/distributor/products/create',
            '/distributor/purchase-orders',
            '/distributor/purchase-orders/create',
            '/distributor/direct-grn',
            '/distributor/grns',
            '/distributor/grns/create',
            '/distributor/stock',
            '/distributor/orders',
            '/distributor/orders/create',
            '/distributor/shop-payments',
            '/distributor/supplier-payments',
            '/distributor/supplier-returns',
            '/distributor/shop-returns',
            '/distributor/sales-reps',
            '/distributor/shops',
            '/distributor/reports',
            '/distributor/profile',
        ];

        foreach ($routes as $url) {
            $this->actingAs($user)->get($url)->assertOk();
        }

        $this->actingAs($user)
            ->get('/distributor')
            ->assertOk()
            ->assertSee('Last 7 Days Sales &amp; Collections', false)
            ->assertSee('Low Stock Restock Watchlist')
            ->assertSee('Top-Selling Products (30 Days)');

        $this->actingAs($user)
            ->get('/distributor/profile')
            ->assertOk()
            ->assertSee($distributor->business_name)
            ->assertSee('Business Profile')
            ->assertSee('Change Password');
    }

    public function test_po_to_grn_batch_stock_order_deduction_invoice_payment_and_returns_workflow(): void
    {
        [$user, $distributor] = $this->createDistributorAccount('alpha@test.lk', 'Alpha Distributors');
        [$otherUser, $otherDistributor] = $this->createDistributorAccount('beta@test.lk', 'Beta Distributors');

        $supplier = Supplier::create([
            'distributor_id' => $distributor->id,
            'name' => 'Ceylon Foods Ltd',
            'phone' => '+94 11 555 0001',
        ]);

        $category = ProductCategory::create([
            'distributor_id' => $distributor->id,
            'name' => 'Dairy',
        ]);

        $measurement = Measurement::where('distributor_id', $distributor->id)->where('symbol', 'g')->firstOrFail();

        $product = Product::create([
            'distributor_id' => $distributor->id,
            'product_category_id' => $category->id,
            'measurement_id' => $measurement->id,
            'barcode' => '4791000011111',
            'product_code' => 'MLK-400',
            'name' => 'Highland Milk Powder',
            'product_size' => '400',
            'wholesale_price' => 1100.00,
            'discount_percentage' => 10,
            'reorder_level' => 5,
        ]);

        // 1. Purchase Order
        $po = PurchaseOrder::create([
            'distributor_id' => $distributor->id,
            'supplier_id' => $supplier->id,
            'purchase_invoice_no' => 'PO-TEST-001',
            'order_date' => now()->toDateString(),
        ]);

        PurchaseOrderItem::create([
            'purchase_order_id' => $po->id,
            'product_id' => $product->id,
            'barcode' => $product->barcode,
            'product_code' => $product->product_code,
            'product_name' => $product->name,
            'product_size' => $product->product_size,
            'measurement_label' => 'g',
            'packaging_type' => 'case',
            'pack_quantity' => 5,
            'items_per_pack' => 10,
            'ordered_quantity' => 50,
        ]);

        // Verify clicking "Create GRN" from Purchase Order pre-loads product line items into the GRN form
        $this->actingAs($user)
            ->get("/distributor/grns/create?purchase_order_id={$po->id}")
            ->assertOk()
            ->assertSee('PO-TEST-001')
            ->assertSee('Highland Milk Powder')
            ->assertSee('4791000011111')
            ->assertSee('MLK-400');

        // 2. PO-based GRN -> Creates Batch 1 (50 units @ 900)
        $grn1 = Grn::create([
            'distributor_id' => $distributor->id,
            'supplier_id' => $supplier->id,
            'purchase_order_id' => $po->id,
            'purchase_invoice_no' => $po->purchase_invoice_no,
            'grn_invoice_no' => 'GRN-TEST-001',
            'type' => Grn::TYPE_PURCHASE_ORDER,
            'received_date' => now()->subDays(2)->toDateString(),
        ]);

        GrnItem::create([
            'grn_id' => $grn1->id,
            'product_id' => $product->id,
            'barcode' => $product->barcode,
            'product_code' => $product->product_code,
            'product_name' => $product->name,
            'product_size' => '400',
            'measurement_label' => 'g',
            'unit_price' => 900,
            'quantity' => 50,
            'total_price' => 45000,
        ]);

        $inventory = app(InventoryService::class);
        $inventory->finalizeGrn($grn1);

        $po->refresh();
        $product->refresh();
        $this->assertSame(PurchaseOrder::STATUS_RECEIVED, $po->status);
        $this->assertEquals(50.0, (float) $product->stock_quantity);

        // 3. Direct GRN -> Creates Batch 2 (30 units @ 950)
        $grn2 = Grn::create([
            'distributor_id' => $distributor->id,
            'supplier_id' => $supplier->id,
            'grn_invoice_no' => 'GRN-DIRECT-002',
            'type' => Grn::TYPE_DIRECT,
            'received_date' => now()->toDateString(),
        ]);

        GrnItem::create([
            'grn_id' => $grn2->id,
            'product_id' => $product->id,
            'barcode' => $product->barcode,
            'product_code' => $product->product_code,
            'product_name' => $product->name,
            'product_size' => '400',
            'measurement_label' => 'g',
            'unit_price' => 950,
            'quantity' => 30,
            'total_price' => 28500,
        ]);

        $inventory->finalizeGrn($grn2);
        $product->refresh();
        $this->assertEquals(80.0, (float) $product->stock_quantity);
        $this->assertSame(2, StockBatch::where('product_id', $product->id)->count());

        // Batch-wise Stock View page loads & shows both GRN batches
        $this->actingAs($user)
            ->get("/distributor/stock/{$product->id}")
            ->assertOk()
            ->assertSee('Highland Milk Powder');

        // Tenant isolation: Beta Distributor cannot view Alpha's product stock
        $this->flushSession();
        $this->actingAs($otherUser)
            ->get("/distributor/stock/{$product->id}")
            ->assertNotFound();

        $this->flushSession();

        // 4. Shop & Credit Order -> Accept (FIFO deducts 60 units: 50 from Batch 1 + 10 from Batch 2)
        $shop = Shop::create([
            'distributor_id' => $distributor->id,
            'shop_name' => 'Perera Mini Mart',
            'owner_name' => 'Saman Perera',
            'contact_no' => '+94 77 888 9999',
            'location' => 'Nugegoda',
            'email' => 'perera@shop.lk',
            'credit_limit' => 100000,
            'credit_balance' => 0,
            'status' => Shop::STATUS_APPROVED,
        ]);

        $order = Order::create([
            'distributor_id' => $distributor->id,
            'shop_id' => $shop->id,
            'payment_method' => Order::PAYMENT_CREDIT,
            'subtotal' => 66000,
            'discount_total' => 6600,
            'total_amount' => 59400,
        ]);

        OrderItem::create([
            'order_id' => $order->id,
            'product_id' => $product->id,
            'product_name' => $product->name,
            'unit_price' => 1100,
            'discount_percentage' => 10,
            'quantity' => 60,
            'line_total' => 59400,
        ]);

        $inventory->acceptOrder($order);
        $product->refresh();
        $shop->refresh();

        $this->assertEquals(20.0, (float) $product->stock_quantity);
        $this->assertEquals(59400.0, (float) $shop->credit_balance);
        $this->assertEquals(0.0, (float) StockBatch::where('grn_invoice_no', 'GRN-TEST-001')->first()->remaining_quantity);
        $this->assertEquals(20.0, (float) StockBatch::where('grn_invoice_no', 'GRN-DIRECT-002')->first()->remaining_quantity);

        // Ready -> Printable Invoice -> Dispatch OTP -> Confirm Delivery
        $inventory->markReadyForDelivery($order);
        $order->refresh();
        $this->assertNotNull($order->invoice_number);

        $this->actingAs($user)
            ->get(route('distributor.orders.invoice', ['order' => $order->id]))
            ->assertOk()
            ->assertSee($order->invoice_number)
            ->assertSee('Perera Mini Mart');

        $otp = $inventory->dispatchOrder($order);
        $inventory->confirmDelivery($order->fresh(), $otp);
        $this->assertSame(Order::STATUS_DELIVERED, $order->fresh()->status);

        // 5. Shop Payment Approved -> Reduces Credit Balance
        $payment = ShopPayment::create([
            'distributor_id' => $distributor->id,
            'shop_id' => $shop->id,
            'order_id' => $order->id,
            'amount' => 20000,
            'payment_method' => 'bank_transfer',
        ]);

        $inventory->approveShopPayment($payment, $user);
        $this->assertEquals(39400.0, (float) $shop->fresh()->credit_balance);

        // 5b. Supplier Payments against GRN (Partial -> Paid -> Delete rolls back to Partial)
        $this->assertSame(Grn::PAYMENT_UNPAID, $grn1->fresh()->payment_status);

        $supPay1 = SupplierPayment::create([
            'distributor_id' => $distributor->id,
            'supplier_id' => $supplier->id,
            'grn_id' => $grn1->id,
            'amount' => 20000,
            'payment_method' => SupplierPayment::METHOD_BANK_TRANSFER,
            'cheque_or_slip_ref' => 'BOC-SUP-01',
        ]);

        $this->assertSame(Grn::PAYMENT_PARTIAL, $grn1->fresh()->payment_status);
        $this->assertEquals(20000.0, (float) $grn1->fresh()->paid_amount);
        $this->assertEquals(25000.0, $grn1->fresh()->balance_due);

        $supPay2 = SupplierPayment::create([
            'distributor_id' => $distributor->id,
            'supplier_id' => $supplier->id,
            'grn_id' => $grn1->id,
            'amount' => 25000,
            'payment_method' => SupplierPayment::METHOD_CASH,
        ]);

        $this->assertSame(Grn::PAYMENT_PAID, $grn1->fresh()->payment_status);
        $this->assertEquals(0.0, $grn1->fresh()->balance_due);

        $supPay2->delete();
        $this->assertSame(Grn::PAYMENT_PARTIAL, $grn1->fresh()->payment_status);
        $this->assertEquals(20000.0, (float) $grn1->fresh()->paid_amount);

        // 6. Supplier Return deducts 5 units from remaining Batch 2
        $batch2 = StockBatch::where('grn_invoice_no', 'GRN-DIRECT-002')->firstOrFail();
        $supReturn = SupplierReturn::create([
            'distributor_id' => $distributor->id,
            'supplier_id' => $supplier->id,
            'grn_id' => $grn2->id,
            'stock_batch_id' => $batch2->id,
            'product_id' => $product->id,
            'quantity' => 5,
            'unit_cost' => 950,
            'reason' => 'Damaged carton',
        ]);
        $inventory->applySupplierReturn($supReturn);
        $this->assertEquals(15.0, (float) $product->fresh()->stock_quantity);

        // 7. Shop Return (resellable) approved with restock -> Adds 2 units back & reduces credit
        $shopReturn = ShopReturn::create([
            'distributor_id' => $distributor->id,
            'shop_id' => $shop->id,
            'order_id' => $order->id,
            'product_id' => $product->id,
            'quantity' => 2,
            'unit_price' => 990,
            'condition' => ShopReturn::CONDITION_RESELLABLE,
            'reason' => 'Excess stock',
        ]);
        $inventory->approveShopReturn($shopReturn, true);
        $this->assertEquals(17.0, (float) $product->fresh()->stock_quantity);
        $this->assertEquals(37420.0, (float) $shop->fresh()->credit_balance);

        // 8. CSV Reports Export works
        $this->actingAs($user)
            ->get(route('distributor.reports.export', ['type' => 'outstanding-credit']))
            ->assertOk();

        // 9. Direct GRN page stays on /distributor/direct-grn without PO fields
        $this->actingAs($user)
            ->get('/distributor/direct-grn')
            ->assertOk()
            ->assertSee('Direct GRN Details')
            ->assertDontSee('Load from Purchase Order');

        // 10. GRN PDF Download & Print endpoints return valid PDF binaries
        $downloadPdf = $this->actingAs($user)
            ->get(route('distributor.grns.pdf', ['grn' => $grn1->id, 'mode' => 'download']));
        $downloadPdf->assertOk()
            ->assertHeader('content-type', 'application/pdf');
        $this->assertStringStartsWith('%PDF-', $downloadPdf->getContent());

        $printPdf = $this->actingAs($user)
            ->get(route('distributor.grns.pdf', ['grn' => $grn1->id, 'mode' => 'print']));
        $printPdf->assertOk()
            ->assertHeader('content-type', 'application/pdf');
        $this->assertStringStartsWith('%PDF-', $printPdf->getContent());
    }

    public function test_pack_and_case_based_grn_calculates_single_item_cost_and_total_stock_correctly(): void
    {
        [$user, $distributor] = $this->createDistributorAccount('pack@test.lk', 'Pack Wholesale');

        $supplier = Supplier::create([
            'distributor_id' => $distributor->id,
            'name' => 'Bulk Supplier',
            'phone' => '+94 11 222 3333',
        ]);

        $product = Product::create([
            'distributor_id' => $distributor->id,
            'product_code' => 'BIS-01',
            'name' => 'Cream Cracker Pack',
            'wholesale_price' => 240,
        ]);

        // Receive 10 Cases, 24 items per Case, LKR 4,800 per Case -> 240 items @ LKR 200 each = LKR 48,000
        $grn = Grn::create([
            'distributor_id' => $distributor->id,
            'supplier_id' => $supplier->id,
            'grn_invoice_no' => 'GRN-CASE-01',
            'type' => Grn::TYPE_DIRECT,
            'received_date' => now()->toDateString(),
        ]);

        $grnItem = GrnItem::create([
            'grn_id' => $grn->id,
            'product_id' => $product->id,
            'product_code' => 'BIS-01',
            'product_name' => 'Cream Cracker Pack',
            'packaging_type' => 'case',
            'pack_quantity' => 10,
            'items_per_pack' => 24,
            'pack_price' => 4800,
            'unit_price' => 0,
            'quantity' => 240,
            'total_price' => 0,
        ]);

        app(InventoryService::class)->finalizeGrn($grn);

        $grn->refresh();
        $grnItem->refresh();
        $product->refresh();
        $batch = StockBatch::where('grn_item_id', $grnItem->id)->firstOrFail();

        $this->assertEquals(240.0, (float) $grnItem->quantity);
        $this->assertEquals(200.0, (float) $grnItem->unit_price);
        $this->assertEquals(48000.0, (float) $grnItem->total_price);
        $this->assertEquals(48000.0, (float) $grn->total_amount);
        $this->assertEquals(240.0, (float) $product->stock_quantity);
        $this->assertSame('case', $batch->packaging_type);
        $this->assertEquals(10.0, (float) $batch->pack_quantity);
        $this->assertEquals(24.0, (float) $batch->items_per_pack);
        $this->assertEquals(4800.0, (float) $batch->pack_cost);
        $this->assertEquals(200.0, (float) $batch->unit_cost);
    }

    public function test_grn_selling_prices_sync_for_both_pack_and_unit_packaging_to_products(): void
    {
        [$user, $distributor] = $this->createDistributorAccount('pricing@test.lk', 'Pricing Wholesale');

        $supplier = Supplier::create([
            'distributor_id' => $distributor->id,
            'name' => 'Vendor Ltd',
            'phone' => '+94 11 444 5555',
        ]);

        $product = Product::create([
            'distributor_id' => $distributor->id,
            'product_code' => 'EGB-500',
            'name' => 'Ginger Beer 500ml',
            'wholesale_price' => 0,
        ]);

        // 1. GRN in Cases: 10 Cases x 24 items, Buying LKR 4,800/Case, Selling LKR 5,400/Case (LKR 225/unit)
        $caseGrn = Grn::create([
            'distributor_id' => $distributor->id,
            'supplier_id' => $supplier->id,
            'grn_invoice_no' => 'GRN-CASE-SELL-001',
            'type' => Grn::TYPE_DIRECT,
            'received_date' => now()->toDateString(),
        ]);

        $caseItem = GrnItem::create([
            'grn_id' => $caseGrn->id,
            'product_id' => $product->id,
            'product_code' => 'EGB-500',
            'product_name' => 'Ginger Beer 500ml',
            'packaging_type' => 'case',
            'pack_quantity' => 10,
            'items_per_pack' => 24,
            'pack_price' => 4800,
            'unit_price' => 200,
            'quantity' => 240,
            'total_price' => 48000,
            'selling_pack_price' => 5400,
            'selling_unit_price' => 0, // Auto-calculated by InventoryService
        ]);

        $inventory = app(InventoryService::class);
        $inventory->finalizeGrn($caseGrn);

        $product->refresh();
        $batch = StockBatch::where('grn_item_id', $caseItem->id)->firstOrFail();

        $this->assertEquals(225.0, (float) $product->wholesale_price);
        $this->assertSame('case', $product->selling_packaging_type);
        $this->assertEquals(24.0, (float) $product->items_per_pack);
        $this->assertEquals(5400.0, (float) $product->pack_selling_price);
        $this->assertEquals(5400.0, (float) $batch->selling_pack_price);
        $this->assertEquals(225.0, (float) $batch->selling_unit_price);

        // Products table renders updated pack & unit selling prices
        $this->actingAs($user)
            ->get('/distributor/products')
            ->assertOk()
            ->assertSee('LKR 5,400.00 / Case (24)')
            ->assertSee('LKR 225.00 / unit');

        // 2. GRN in single Units updates selling price per unit cleanly
        $unitGrn = Grn::create([
            'distributor_id' => $distributor->id,
            'supplier_id' => $supplier->id,
            'grn_invoice_no' => 'GRN-UNIT-SELL-002',
            'type' => Grn::TYPE_DIRECT,
            'received_date' => now()->toDateString(),
        ]);

        GrnItem::create([
            'grn_id' => $unitGrn->id,
            'product_id' => $product->id,
            'product_code' => 'EGB-500',
            'product_name' => 'Ginger Beer 500ml',
            'packaging_type' => 'unit',
            'pack_quantity' => 20,
            'items_per_pack' => 1,
            'pack_price' => 190,
            'unit_price' => 190,
            'quantity' => 20,
            'total_price' => 3800,
            'selling_pack_price' => 0,
            'selling_unit_price' => 235,
        ]);

        $inventory->finalizeGrn($unitGrn);

        $this->assertEquals(235.0, (float) $product->fresh()->wholesale_price);
        $this->assertSame('unit', $product->fresh()->selling_packaging_type);
        $this->assertEquals(235.0, (float) $product->fresh()->pack_selling_price);
    }

    public function test_sales_rep_logs_into_distributor_portal_with_strict_rbac_and_delivery_workflow(): void
    {
        [, $distributor] = $this->createDistributorAccount('owner@repflow.lk', 'Go Cart Wholesale');

        $repUser = User::create([
            'name' => 'Nuwan Bandara',
            'email' => 'nuwan@repflow.lk',
            'password' => Hash::make('Rep@#2027'),
            'role' => User::ROLE_SALES_REP,
            'phone' => '+94 77 111 2233',
            'is_active' => true,
        ]);

        $rep1 = SalesRep::create([
            'distributor_id' => $distributor->id,
            'user_id' => $repUser->id,
            'name' => 'Nuwan Bandara',
            'id_no' => 'SR-001',
            'email' => 'nuwan@repflow.lk',
            'phone' => '+94 77 111 2233',
            'is_active' => true,
        ]);

        $rep2 = SalesRep::create([
            'distributor_id' => $distributor->id,
            'name' => 'Kasun Silva',
            'id_no' => 'SR-002',
            'email' => 'kasun@repflow.lk',
            'is_active' => true,
        ]);

        $shop = Shop::create([
            'distributor_id' => $distributor->id,
            'shop_name' => 'Jude Grocery Mart',
            'owner_name' => 'Jude Perera',
            'contact_no' => '+94 77 999 0000',
            'location' => 'Colombo',
            'email' => 'jude@repflow.lk',
            'credit_limit' => 100000,
            'credit_balance' => 0,
            'status' => Shop::STATUS_APPROVED,
        ]);

        $product = Product::create([
            'distributor_id' => $distributor->id,
            'product_code' => 'EGB-01',
            'name' => 'Elephant House EGB 500ml',
            'wholesale_price' => 150,
            'stock_quantity' => 50,
        ]);

        $myOrder = Order::create([
            'distributor_id' => $distributor->id,
            'shop_id' => $shop->id,
            'sales_rep_id' => $rep1->id,
            'payment_method' => Order::PAYMENT_COD,
            'subtotal' => 3000,
            'discount_total' => 0,
            'total_amount' => 3000,
            'status' => Order::STATUS_OUT_FOR_DELIVERY,
            'invoice_number' => 'INV-REP-001',
            'delivery_otp' => '948271',
        ]);

        $otherOrder = Order::create([
            'distributor_id' => $distributor->id,
            'shop_id' => $shop->id,
            'sales_rep_id' => $rep2->id,
            'payment_method' => Order::PAYMENT_COD,
            'subtotal' => 1500,
            'discount_total' => 0,
            'total_amount' => 1500,
            'status' => Order::STATUS_OUT_FOR_DELIVERY,
            'invoice_number' => 'INV-REP-002',
            'delivery_otp' => '112233',
        ]);

        // 1. Unified login routes Sales Rep directly to /distributor
        $this->postJson('/login', [
            'email' => 'nuwan@repflow.lk',
            'password' => 'Rep@#2027',
        ])->assertOk()->assertJsonPath('redirect_to', '/distributor');

        // 2. Allowed sections load cleanly with Sales Rep branding and restricted sidebar
        $this->get('/distributor')
            ->assertOk()
            ->assertSee('Sales Rep')
            ->assertSee('Stock Management')
            ->assertSee('Orders &amp; Payments', false)
            ->assertDontSee('Product Management')
            ->assertDontSee('Purchase Orders')
            ->assertDontSee('Direct GRN')
            ->assertDontSee('Sales Reps')
            ->assertDontSee('Analytics')
            ->assertDontSee('Last 7 Days Sales &amp; Collections', false)
            ->assertDontSee('Low Stock Restock Watchlist');

        $this->get('/distributor/stock')
            ->assertOk()
            ->assertSee('Elephant House EGB 500ml');

        $this->get("/distributor/stock/{$product->id}")->assertOk();

        $this->get('/distributor/orders')
            ->assertOk()
            ->assertSee($myOrder->order_number)
            ->assertDontSee($otherOrder->order_number);

        // OTP must stay hidden from Sales Rep on ViewOrder so Shop Owner provides it
        $this->get("/distributor/orders/{$myOrder->id}")
            ->assertOk()
            ->assertSee($myOrder->order_number)
            ->assertDontSee('948271');

        // Sales Rep can view/print invoice for their assigned order, but not another rep's order
        $this->get(route('distributor.orders.invoice', ['order' => $myOrder->id]))->assertOk();
        $this->get(route('distributor.orders.invoice', ['order' => $otherOrder->id]))->assertForbidden();
        $this->get("/distributor/orders/{$otherOrder->id}")->assertNotFound();

        ShopPayment::create([
            'distributor_id' => $distributor->id,
            'shop_id' => $shop->id,
            'order_id' => $myOrder->id,
            'amount' => 3000,
            'payment_method' => 'cash',
            'status' => ShopPayment::STATUS_PENDING,
        ]);

        $this->get('/distributor/shop-payments')
            ->assertOk()
            ->assertSee('Approve Payment');

        $this->get('/distributor/profile')
            ->assertOk()
            ->assertSee('Sales Rep Account Details')
            ->assertSee('SR-001')
            ->assertDontSee('Business Profile & Branding');

        // 3. All Distributor-only sections & exports are strictly forbidden (403)
        $blockedRoutes = [
            '/distributor/suppliers',
            '/distributor/measurements',
            '/distributor/product-categories',
            '/distributor/brands',
            '/distributor/products',
            '/distributor/purchase-orders',
            '/distributor/direct-grn',
            '/distributor/grns',
            '/distributor/supplier-payments',
            '/distributor/supplier-returns',
            '/distributor/shop-returns',
            '/distributor/sales-reps',
            '/distributor/shops',
            '/distributor/reports',
            route('distributor.reports.export', ['type' => 'outstanding-credit']),
        ];

        foreach ($blockedRoutes as $blockedUrl) {
            $this->get($blockedUrl)->assertForbidden();
        }
    }
}
