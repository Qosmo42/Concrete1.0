<?php

namespace Tests\Feature;

use App\Models\Distributor;
use App\Models\Grn;
use App\Models\GrnItem;
use App\Models\Order;
use App\Models\Product;
use App\Models\Shop;
use App\Models\ShopPayment;
use App\Models\ShopProduct;
use App\Models\ShopReturn;
use App\Models\ShopStockBatch;
use App\Models\Supplier;
use App\Models\User;
use App\Services\InventoryService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class ShopOwnerPortalTest extends TestCase
{
    use RefreshDatabase;

    private function createDistributor(string $email, string $name): array
    {
        $user = User::create([
            'name' => "{$name} Owner",
            'email' => $email,
            'password' => Hash::make('Dist@#2027'),
            'role' => User::ROLE_DISTRIBUTOR,
            'is_active' => true,
        ]);

        $distributor = Distributor::create([
            'user_id' => $user->id,
            'business_name' => $name,
            'owner_name' => "{$name} Owner",
            'personal_contact' => '+94 77 100 0000',
            'personal_email' => $email,
            'industry_type' => 'FMCG & Grocery Wholesale',
            'location_address' => 'Colombo 11',
            'business_contact' => '+94 11 200 0000',
            'business_email' => $email,
            'subscription_plan' => 'Growth',
            'subscription_status' => Distributor::SUBSCRIPTION_ACTIVE,
            'status' => Distributor::STATUS_ACTIVE,
        ]);

        return [$user, $distributor];
    }

    public function test_shop_owner_sees_all_connected_distributors_and_completes_full_order_payment_return_flow(): void
    {
        Storage::fake('public');

        [$distUser1, $dist1] = $this->createDistributor('gocart@dist.lk', 'Go Cart');
        [, $dist2] = $this->createDistributor('medway@dist.lk', 'Med Way');
        [, $unlinkedDist] = $this->createDistributor('other@dist.lk', 'Unlinked Wholesale');

        // Shop Owner user linked to BOTH Go Cart and Med Way
        $shopUser = User::create([
            'name' => 'Saman Perera',
            'email' => 'pereramart@gmail.com',
            'password' => Hash::make('Shop@#2027'),
            'role' => User::ROLE_SHOP_OWNER,
            'phone' => '+94 77 555 8899',
            'is_active' => true,
        ]);

        $shop1 = Shop::create([
            'distributor_id' => $dist1->id,
            'user_id' => $shopUser->id,
            'shop_name' => 'Perera Super Mart',
            'owner_name' => 'Saman Perera',
            'contact_no' => '+94 77 555 8899',
            'location' => 'Nugegoda',
            'email' => 'pereramart@gmail.com',
            'credit_limit' => 50000,
            'credit_balance' => 0,
            'status' => Shop::STATUS_APPROVED,
        ]);

        Shop::create([
            'distributor_id' => $dist2->id,
            'user_id' => $shopUser->id,
            'shop_name' => 'Perera Super Mart',
            'owner_name' => 'Saman Perera',
            'contact_no' => '+94 77 555 8899',
            'location' => 'Nugegoda',
            'email' => 'pereramart@gmail.com',
            'credit_limit' => 75000,
            'credit_balance' => 10000,
            'status' => Shop::STATUS_APPROVED,
        ]);

        // Seed stocked product under Go Cart
        $supplier = Supplier::create([
            'distributor_id' => $dist1->id,
            'name' => 'Beverage Supply',
            'phone' => '+94 11 333 4444',
        ]);

        $product = Product::create([
            'distributor_id' => $dist1->id,
            'product_code' => 'EGB-500',
            'name' => 'Elephant House EGB 500ml',
            'wholesale_price' => 200,
            'selling_packaging_type' => 'case',
            'items_per_pack' => 12,
            'pack_selling_price' => 2400,
            'discount_percentage' => 0,
            'is_active' => true,
        ]);

        $grn = Grn::create([
            'distributor_id' => $dist1->id,
            'supplier_id' => $supplier->id,
            'grn_invoice_no' => 'GRN-SHOP-01',
            'type' => Grn::TYPE_DIRECT,
            'received_date' => now()->toDateString(),
        ]);

        GrnItem::create([
            'grn_id' => $grn->id,
            'product_id' => $product->id,
            'product_code' => 'EGB-500',
            'product_name' => $product->name,
            'packaging_type' => 'case',
            'pack_quantity' => 50,
            'items_per_pack' => 12,
            'pack_price' => 1800,
            'unit_price' => 150,
            'quantity' => 600,
            'total_price' => 90000,
            'selling_pack_price' => 2400,
            'selling_unit_price' => 200,
        ]);

        $inventory = app(InventoryService::class);
        $inventory->finalizeGrn($grn);

        // 1. Login at / identifies shop_owner role and redirects to /shop
        $this->postJson('/login', [
            'email' => 'pereramart@gmail.com',
            'password' => 'Shop@#2027',
        ])->assertOk()->assertJsonPath('redirect_to', '/shop');

        $this->get('/shop')->assertOk();

        // 2. Overview lists BOTH connected distributors (Go Cart & Med Way), NOT Unlinked Wholesale
        $overview = $this->getJson('/shop/api/overview')->assertOk();
        $overview->assertJsonPath('summary.connected_distributors', 2)
            ->assertJsonPath('summary.total_credit_limit', 125000);

        $distNames = collect($overview->json('distributors'))->pluck('business_name')->all();
        $this->assertContains('Go Cart', $distNames);
        $this->assertContains('Med Way', $distNames);
        $this->assertNotContains('Unlinked Wholesale', $distNames);

        // 3. Catalog works for Go Cart and blocks unlinked distributor
        $this->getJson("/shop/api/distributors/{$dist1->id}/catalog")
            ->assertOk()
            ->assertJsonPath('products.0.name', 'Elephant House EGB 500ml');

        $this->getJson("/shop/api/distributors/{$unlinkedDist->id}/catalog")
            ->assertForbidden();

        // 4. Credit Limit Guard blocks order exceeding LKR 50,000 available credit (300 x 200 = 60,000)
        $this->postJson('/shop/api/orders', [
            'distributor_id' => $dist1->id,
            'payment_method' => 'credit',
            'items' => [
                ['product_id' => $product->id, 'quantity' => 300],
            ],
        ])->assertStatus(422)->assertJsonPath('code', 'CREDIT_LIMIT_EXCEEDED');

        // 5. Valid Credit Order (100 x 200 = LKR 20,000) succeeds
        $orderRes = $this->postJson('/shop/api/orders', [
            'distributor_id' => $dist1->id,
            'payment_method' => 'credit',
            'notes' => 'Deliver before 2pm',
            'items' => [
                ['product_id' => $product->id, 'quantity' => 100],
            ],
        ])->assertCreated()
            ->assertJsonPath('ok', true)
            ->assertJsonPath('order.total_amount', 20000);

        $order = Order::findOrFail($orderRes->json('order.id'));

        // Distributor accepts (deducts stock & adds credit), marks Ready (invoice), and dispatches (OTP)
        $inventory->acceptOrder($order);
        $inventory->markReadyForDelivery($order->fresh());
        $inventory->dispatchOrder($order->fresh());

        $this->assertEquals(500.0, (float) $product->fresh()->stock_quantity);
        $this->assertEquals(20000.0, (float) $shop1->fresh()->credit_balance);

        // Shop Owner views printable invoice and marks order as Received
        $this->get(route('shop.orders.invoice', ['order' => $order->id]))
            ->assertOk()
            ->assertSee($order->fresh()->invoice_number);

        $this->postJson("/shop/api/orders/{$order->id}/confirm-received")
            ->assertOk()
            ->assertJsonPath('order.status', Order::STATUS_DELIVERED);

        // 6. Shop Owner uploads Bank Slip payment -> Distributor approves -> Credit drops
        $tinyPng = base64_decode(
            'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
        );
        $slip = UploadedFile::fake()->createWithContent('bank-slip.png', $tinyPng);

        $this->post('/shop/api/payments', [
            'distributor_id' => $dist1->id,
            'order_id' => $order->id,
            'amount' => 12000,
            'payment_method' => 'bank_transfer',
            'payment_date' => now()->toDateString(),
            'payment_reference' => 'BOC-88219',
            'bank_slip' => $slip,
        ], ['Accept' => 'application/json'])->assertCreated();

        $payment = ShopPayment::firstOrFail();
        $this->assertNotNull($payment->bank_slip);
        Storage::disk('public')->assertExists($payment->bank_slip);

        $inventory->approveShopPayment($payment, $distUser1);
        $this->assertEquals(8000.0, (float) $shop1->fresh()->credit_balance);

        // 7. Shop Owner submits a Return Request
        $this->postJson('/shop/api/returns', [
            'distributor_id' => $dist1->id,
            'product_id' => $product->id,
            'quantity' => 5,
            'condition' => ShopReturn::CONDITION_DAMAGED,
            'reason' => 'Broken bottle caps',
        ])->assertCreated()->assertJsonPath('ok', true);

        $this->assertDatabaseHas('shop_returns', [
            'shop_id' => $shop1->id,
            'product_id' => $product->id,
            'status' => ShopReturn::STATUS_PENDING,
        ]);
    }

    public function test_shop_owner_can_view_and_update_profile_logo_and_password(): void
    {
        Storage::fake('public');

        [, $dist1] = $this->createDistributor('dist1@profile.lk', 'Alpha Wholesale');
        [, $dist2] = $this->createDistributor('dist2@profile.lk', 'Beta Wholesale');

        $shopUser = User::create([
            'name' => 'Kamal Silva',
            'email' => 'kamal@shop.lk',
            'password' => Hash::make('OldPass@#2027'),
            'role' => User::ROLE_SHOP_OWNER,
            'phone' => '+94 77 111 2233',
            'is_active' => true,
        ]);

        $shop1 = Shop::create([
            'distributor_id' => $dist1->id,
            'user_id' => $shopUser->id,
            'shop_name' => 'Kamal Stores',
            'owner_name' => 'Kamal Silva',
            'contact_no' => '+94 77 111 2233',
            'location' => 'Maharagama',
            'email' => 'kamal@shop.lk',
            'credit_limit' => 50000,
            'credit_balance' => 0,
            'status' => Shop::STATUS_APPROVED,
        ]);

        $shop2 = Shop::create([
            'distributor_id' => $dist2->id,
            'user_id' => $shopUser->id,
            'shop_name' => 'Kamal Stores',
            'owner_name' => 'Kamal Silva',
            'contact_no' => '+94 77 111 2233',
            'location' => 'Maharagama',
            'email' => 'kamal@shop.lk',
            'credit_limit' => 30000,
            'credit_balance' => 0,
            'status' => Shop::STATUS_APPROVED,
        ]);

        $this->actingAs($shopUser);

        // 1. Fetch profile
        $this->getJson('/shop/api/profile')
            ->assertOk()
            ->assertJsonPath('profile.shop_name', 'Kamal Stores')
            ->assertJsonPath('profile.owner_name', 'Kamal Silva')
            ->assertJsonPath('profile.email', 'kamal@shop.lk')
            ->assertJsonCount(2, 'distributors');

        // 2. Update profile + upload logo (syncs user and all linked shop records)
        $tinyPng = base64_decode(
            'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
        );
        $logo = UploadedFile::fake()->createWithContent('shop-logo.png', $tinyPng);

        $updateRes = $this->post('/shop/api/profile', [
            'shop_name' => 'Kamal Super Center',
            'owner_name' => 'Kamal N. Silva',
            'contact_no' => '+94 71 999 8877',
            'location' => 'No. 22, High Level Rd, Maharagama',
            'email' => 'kamalsuper@shop.lk',
            'shop_logo' => $logo,
        ], ['Accept' => 'application/json'])->assertOk()
            ->assertJsonPath('ok', true)
            ->assertJsonPath('profile.shop_name', 'Kamal Super Center')
            ->assertJsonPath('profile.email', 'kamalsuper@shop.lk');

        $shopUser->refresh();
        $shop1->refresh();
        $shop2->refresh();

        $this->assertSame('Kamal N. Silva', $shopUser->name);
        $this->assertSame('kamalsuper@shop.lk', $shopUser->email);
        $this->assertSame('+94 71 999 8877', $shopUser->phone);

        $this->assertSame('Kamal Super Center', $shop1->shop_name);
        $this->assertSame('Kamal Super Center', $shop2->shop_name);
        $this->assertSame('kamalsuper@shop.lk', $shop1->email);
        $this->assertSame('kamalsuper@shop.lk', $shop2->email);
        $this->assertNotNull($shop1->shop_logo);
        $this->assertSame($shop1->shop_logo, $shop2->shop_logo);
        Storage::disk('public')->assertExists($shop1->shop_logo);
        $this->assertNotNull($updateRes->json('profile.shop_logo_url'));

        // 3. Reject wrong current password
        $this->postJson('/shop/api/profile/password', [
            'current_password' => 'WrongPassword',
            'password' => 'NewPass@#2027',
            'password_confirmation' => 'NewPass@#2027',
        ])->assertStatus(422);

        // 4. Update password with valid current password
        $this->postJson('/shop/api/profile/password', [
            'current_password' => 'OldPass@#2027',
            'password' => 'NewPass@#2027',
            'password_confirmation' => 'NewPass@#2027',
        ])->assertOk()->assertJsonPath('ok', true);

        $this->assertTrue(Hash::check('NewPass@#2027', $shopUser->fresh()->password));
    }

    public function test_shop_inventory_auto_merges_barcodes_supports_manual_merge_and_fifo_sales(): void
    {
        [, $dist1] = $this->createDistributor('dist1@stock.lk', 'Go Cart');
        [, $dist2] = $this->createDistributor('dist2@stock.lk', 'Med Way');

        $shopUser = User::create([
            'name' => 'Jude Perera',
            'email' => 'jude@stock.lk',
            'password' => Hash::make('Shop@#2027'),
            'role' => User::ROLE_SHOP_OWNER,
            'is_active' => true,
        ]);

        $shop1 = Shop::create([
            'distributor_id' => $dist1->id,
            'user_id' => $shopUser->id,
            'shop_name' => 'Jude Grocery Mart',
            'owner_name' => 'Jude Perera',
            'contact_no' => '+94 77 123 4567',
            'location' => 'Colombo',
            'email' => 'jude@stock.lk',
            'credit_limit' => 200000,
            'credit_balance' => 0,
            'status' => Shop::STATUS_APPROVED,
        ]);

        $shop2 = Shop::create([
            'distributor_id' => $dist2->id,
            'user_id' => $shopUser->id,
            'shop_name' => 'Jude Grocery Mart',
            'owner_name' => 'Jude Perera',
            'contact_no' => '+94 77 123 4567',
            'location' => 'Colombo',
            'email' => 'jude@stock.lk',
            'credit_limit' => 200000,
            'credit_balance' => 0,
            'status' => Shop::STATUS_APPROVED,
        ]);

        $inventory = app(InventoryService::class);

        $seedProductStock = function (Distributor $dist, string $code, ?string $barcode, string $name, float $price, float $stock) use ($inventory): Product {
            $supplier = Supplier::firstOrCreate(
                ['distributor_id' => $dist->id, 'name' => 'Default Supplier'],
                ['phone' => '+94 11 000 0000'],
            );
            $product = Product::create([
                'distributor_id' => $dist->id,
                'product_code' => $code,
                'barcode' => $barcode,
                'name' => $name,
                'wholesale_price' => $price,
                'is_active' => true,
            ]);
            $grn = Grn::create([
                'distributor_id' => $dist->id,
                'supplier_id' => $supplier->id,
                'grn_invoice_no' => 'GRN-' . $dist->id . '-' . $code,
                'type' => Grn::TYPE_DIRECT,
                'received_date' => now()->toDateString(),
            ]);
            GrnItem::create([
                'grn_id' => $grn->id,
                'product_id' => $product->id,
                'product_code' => $code,
                'barcode' => $barcode,
                'product_name' => $name,
                'packaging_type' => 'unit',
                'pack_quantity' => $stock,
                'items_per_pack' => 1,
                'pack_price' => $price * 0.8,
                'unit_price' => $price * 0.8,
                'quantity' => $stock,
                'total_price' => $stock * $price * 0.8,
                'selling_pack_price' => $price,
                'selling_unit_price' => $price,
            ]);
            $inventory->finalizeGrn($grn);

            return $product->fresh();
        };

        // Same barcode across Go Cart & Med Way, different wholesale prices
        $egb1 = $seedProductStock($dist1, 'GC-EGB', '4791066001648', 'Elephant House EGB 500ml', 150, 100);
        $egb2 = $seedProductStock($dist2, 'MW-EGB', '4791066001648', 'EGB 500ml', 145, 100);

        // No barcode & slightly different names across Go Cart & Med Way
        $nice1 = $seedProductStock($dist1, 'GC-NICE', null, 'Munchee Biscuit Nice 400g', 440, 100);
        $nice2 = $seedProductStock($dist2, 'MW-NICE', null, 'Munchee Nice 400g', 430, 100);

        $this->actingAs($shopUser);

        $placeAndDeliver = function (Distributor $dist, Product $prod, float $qty) use ($inventory): Order {
            $res = $this->postJson('/shop/api/orders', [
                'distributor_id' => $dist->id,
                'payment_method' => 'cod',
                'items' => [['product_id' => $prod->id, 'quantity' => $qty]],
            ])->assertCreated();

            $order = Order::findOrFail($res->json('order.id'));
            $inventory->acceptOrder($order);
            $inventory->markReadyForDelivery($order->fresh());
            $inventory->dispatchOrder($order->fresh());
            $this->postJson("/shop/api/orders/{$order->id}/confirm-received")->assertOk();

            return $order->fresh();
        };

        // 1. Deliver EGB from Go Cart (24 @ 150) then from Med Way (12 @ 145) -> auto-merges by barcode!
        $placeAndDeliver($dist1, $egb1, 24);
        $placeAndDeliver($dist2, $egb2, 12);

        $egbShopProduct = ShopProduct::where('user_id', $shopUser->id)
            ->where('barcode', '4791066001648')
            ->firstOrFail();

        $this->assertSame(1, ShopProduct::where('user_id', $shopUser->id)->where('barcode', '4791066001648')->count());
        $this->assertSame('SHP-0001', $egbShopProduct->product_code);
        $this->assertEquals(36.0, (float) $egbShopProduct->stock_quantity);
        $this->assertSame(2, ShopStockBatch::where('shop_product_id', $egbShopProduct->id)->count());

        // 2. Deliver unbarcoded Nice biscuit from both -> creates 2 items, then 1-click merge combines permanently
        $placeAndDeliver($dist1, $nice1, 20);
        $placeAndDeliver($dist2, $nice2, 10);

        $masterNice = ShopProduct::where('user_id', $shopUser->id)->where('name', 'Munchee Biscuit Nice 400g')->firstOrFail();
        $dupNice = ShopProduct::where('user_id', $shopUser->id)->where('name', 'Munchee Nice 400g')->firstOrFail();

        $this->postJson('/shop/api/stock/merge', [
            'source_product_id' => $dupNice->id,
            'target_product_id' => $masterNice->id,
        ])->assertOk()->assertJsonPath('ok', true);

        $this->assertNull(ShopProduct::find($dupNice->id));
        $this->assertEquals(30.0, (float) $masterNice->fresh()->stock_quantity);

        // Future delivery from Med Way auto-merges into masterNice (no new duplicate created!)
        $placeAndDeliver($dist2, $nice2, 5);
        $this->assertEquals(35.0, (float) $masterNice->fresh()->stock_quantity);
        $this->assertSame(2, ShopProduct::where('user_id', $shopUser->id)->count());

        // 3. Edit shop product code, retail price & low stock alert, then record FIFO sale of 26 EGB units
        $this->patchJson("/shop/api/stock/{$egbShopProduct->id}", [
            'name' => 'Elephant House EGB 500ml',
            'product_code' => 'EGB-500',
            'barcode' => '4791066001648',
            'retail_price' => 180,
            'low_stock_alert' => 10,
            'notes' => 'Cooler shelf 1',
        ])->assertOk()->assertJsonPath('ok', true);

        $this->assertSame('EGB-500', $egbShopProduct->fresh()->product_code);

        $this->postJson("/shop/api/stock/{$egbShopProduct->id}/movement", [
            'type' => 'sale',
            'quantity' => 26,
            'unit_price' => 180,
            'notes' => 'Counter sales',
        ])->assertOk()->assertJsonPath('ok', true);

        $this->assertEquals(10.0, (float) $egbShopProduct->fresh()->stock_quantity);

        $batches = ShopStockBatch::where('shop_product_id', $egbShopProduct->id)->orderBy('id')->get();
        $this->assertEquals(0.0, (float) $batches[0]->remaining_quantity);
        $this->assertEquals(10.0, (float) $batches[1]->remaining_quantity);

        // GET /shop/api/stock returns accurate summary, best-price distributor sorting, and low stock flag
        $stockRes = $this->getJson('/shop/api/stock')
            ->assertOk()
            ->assertJsonPath('summary.total_products', 2)
            ->assertJsonPath('summary.total_units', 45)
            ->assertJsonPath('summary.low_stock_count', 1)
            ->assertJsonPath('summary.multi_distributor_count', 2);

        $egbPayload = collect($stockRes->json('products'))->firstWhere('id', $egbShopProduct->id);
        $this->assertTrue($egbPayload['is_low_stock']);
        $this->assertSame('Med Way', $egbPayload['linked_distributors'][0]['distributor_name']);
        $this->assertEquals(145.0, (float) $egbPayload['linked_distributors'][0]['wholesale_price']);
    }

    public function test_pos_billing_barcode_receipt_bill_lookup_void_and_shop_accounts_workflow(): void
    {
        [, $dist] = $this->createDistributor('dist@pos.lk', 'Go Cart');

        $shopUser = User::create([
            'name' => 'Jude Perera',
            'email' => 'jude@pos.lk',
            'password' => Hash::make('Shop@#2027'),
            'role' => User::ROLE_SHOP_OWNER,
            'phone' => '+94 77 123 4567',
            'is_active' => true,
        ]);

        Shop::create([
            'distributor_id' => $dist->id,
            'user_id' => $shopUser->id,
            'shop_name' => 'Jude Grocery Mart',
            'owner_name' => 'Jude Perera',
            'contact_no' => '+94 77 123 4567',
            'location' => 'Colombo 05',
            'email' => 'jude@pos.lk',
            'credit_limit' => 200000,
            'credit_balance' => 15000,
            'status' => Shop::STATUS_APPROVED,
        ]);

        // Seed shelf stock directly via ShopProduct + FIFO batch (24 units @ cost LKR 150, retail LKR 180)
        $sp = ShopProduct::create([
            'user_id' => $shopUser->id,
            'product_code' => 'EGB-500',
            'barcode' => '4791066001648',
            'name' => 'Elephant House EGB 500ml',
            'stock_quantity' => 24,
            'retail_price' => 180,
            'last_buying_cost' => 150,
            'low_stock_alert' => 5,
        ]);

        ShopStockBatch::create([
            'user_id' => $shopUser->id,
            'shop_product_id' => $sp->id,
            'distributor_id' => $dist->id,
            'order_number' => 'ORD-POS-SEED',
            'distributor_name' => 'Go Cart',
            'received_quantity' => 24,
            'remaining_quantity' => 24,
            'unit_cost' => 150,
            'received_date' => now()->toDateString(),
        ]);

        $this->actingAs($shopUser);

        // 1. Update discount_per_item on My Stock & load POS products
        $this->patchJson("/shop/api/stock/{$sp->id}", [
            'name' => 'Elephant House EGB 500ml',
            'product_code' => 'EGB-500',
            'barcode' => '4791066001648',
            'retail_price' => 180,
            'discount_per_item' => 5,
            'low_stock_alert' => 5,
        ])->assertOk();

        $this->getJson('/shop/api/pos/products')
            ->assertOk()
            ->assertJsonPath('products.0.product_code', 'EGB-500')
            ->assertJsonPath('products.0.retail_price', 180)
            ->assertJsonPath('products.0.discount_per_item', 5);

        // 2. Create POS Sale (10 units @ edited price LKR 185, bill discount LKR 50 -> Total LKR 1,800, Cost 1,500, Profit 300)
        $saleRes = $this->postJson('/shop/api/pos/sales', [
            'customer_name' => 'Nimal Customer',
            'customer_phone' => '0771234567',
            'payment_method' => 'cash',
            'discount_amount' => 50,
            'amount_tendered' => 2000,
            'items' => [
                [
                    'shop_product_id' => $sp->id,
                    'quantity' => 10,
                    'unit_price' => 185,
                    'discount_amount' => 0,
                ],
            ],
        ])->assertCreated()
            ->assertJsonPath('ok', true)
            ->assertJsonPath('sale.subtotal', 1850)
            ->assertJsonPath('sale.discount_amount', 50)
            ->assertJsonPath('sale.total_amount', 1800)
            ->assertJsonPath('sale.cost_total', 1500)
            ->assertJsonPath('sale.profit_total', 300)
            ->assertJsonPath('sale.change_amount', 200);

        $saleId = $saleRes->json('sale.id');
        $billNo = $saleRes->json('sale.bill_number');
        $this->assertStringContainsString('<svg', (string) $saleRes->json('sale.barcode_svg'));
        $this->assertEquals(14.0, (float) $sp->fresh()->stock_quantity);

        // 3. Printable receipt (80mm thermal & A4) renders bill number & Code-128 SVG barcode
        $this->get(route('shop.pos.receipt', ['sale' => $saleId, 'layout' => 'thermal']))
            ->assertOk()
            ->assertSee($billNo)
            ->assertSee('Jude Grocery Mart')
            ->assertSee('<svg', false);

        $this->get(route('shop.pos.receipt', ['sale' => $saleId, 'layout' => 'a4']))
            ->assertOk()
            ->assertSee($billNo);

        // 4. Scan Bill Barcode Lookup finds the exact bill
        $this->getJson('/shop/api/pos/sales/lookup?bill_number=' . urlencode($billNo))
            ->assertOk()
            ->assertJsonPath('sale.id', $saleId)
            ->assertJsonPath('sale.total_amount', 1800);

        $this->getJson('/shop/api/pos/sales')
            ->assertOk()
            ->assertJsonPath('summary.today_bills', 1)
            ->assertJsonPath('summary.today_revenue', 1800)
            ->assertJsonPath('summary.today_profit', 300);

        // 5. Shop Accounts: record operating expense (LKR 120) -> Net Profit = 300 - 120 = 180
        $expRes = $this->postJson('/shop/api/accounts/expenses', [
            'category' => 'utilities',
            'title' => 'Shop Electricity Share',
            'amount' => 120,
            'payment_method' => 'cash',
            'expense_date' => now()->toDateString(),
        ])->assertCreated()->assertJsonPath('ok', true);

        $this->getJson('/shop/api/accounts?period=today')
            ->assertOk()
            ->assertJsonPath('pnl.pos_revenue', 1800)
            ->assertJsonPath('pnl.cogs', 1500)
            ->assertJsonPath('pnl.gross_profit', 300)
            ->assertJsonPath('pnl.total_expenses', 120)
            ->assertJsonPath('pnl.net_profit', 180)
            ->assertJsonPath('cashflow.net_cash_flow', 1680)
            ->assertJsonPath('wholesale.outstanding_payable', 15000);

        // Dashboard overview returns live POS, Net Profit, 7-day trend, top products & stock watchlist
        $this->getJson('/shop/api/overview')
            ->assertOk()
            ->assertJsonPath('summary.today_pos_revenue', 1800)
            ->assertJsonPath('summary.today_net_profit', 180)
            ->assertJsonPath('summary.shop_products_count', 1)
            ->assertJsonCount(7, 'pos_7day_trend')
            ->assertJsonCount(1, 'recent_pos_sales')
            ->assertJsonCount(1, 'top_selling_products')
            ->assertJsonCount(1, 'stock_watchlist');

        $this->get('/shop/accounts/export?period=today')->assertOk();

        $this->deleteJson('/shop/api/accounts/expenses/' . $expRes->json('expense.id'))
            ->assertOk();

        // 6. Void / Refund bill with restock restores shelf stock (14 -> 24)
        $this->postJson("/shop/api/pos/sales/{$saleId}/void", [
            'restock' => true,
            'reason' => 'Customer exchanged items',
        ])->assertOk()->assertJsonPath('sale.status', 'voided');

        $this->assertEquals(24.0, (float) $sp->fresh()->stock_quantity);
    }

    public function test_sub_unit_loose_selling_panadol_card_and_tablets_on_same_bill_and_exact_restock(): void
    {
        [, $dist] = $this->createDistributor('pharma@sub.lk', 'Med Way');

        $shopUser = User::create([
            'name' => 'Jude Perera',
            'email' => 'jude@sub.lk',
            'password' => Hash::make('Shop@#2027'),
            'role' => User::ROLE_SHOP_OWNER,
            'is_active' => true,
        ]);

        Shop::create([
            'distributor_id' => $dist->id,
            'user_id' => $shopUser->id,
            'shop_name' => 'Jude Grocery Mart',
            'owner_name' => 'Jude Perera',
            'contact_no' => '+94 77 123 4567',
            'location' => 'Colombo',
            'email' => 'jude@sub.lk',
            'credit_limit' => 100000,
            'credit_balance' => 0,
            'status' => Shop::STATUS_APPROVED,
        ]);

        // 20 Cards of Panadol @ buying cost LKR 48 / Card
        $panadol = ShopProduct::create([
            'user_id' => $shopUser->id,
            'product_code' => 'PAN-12',
            'name' => 'Panadol (12s Card)',
            'stock_quantity' => 20,
            'retail_price' => 65,
            'last_buying_cost' => 48,
            'low_stock_alert' => 5,
        ]);

        ShopStockBatch::create([
            'user_id' => $shopUser->id,
            'shop_product_id' => $panadol->id,
            'distributor_id' => $dist->id,
            'order_number' => 'ORD-PAN-01',
            'distributor_name' => 'Med Way',
            'received_quantity' => 20,
            'remaining_quantity' => 20,
            'unit_cost' => 48,
            'received_date' => now()->toDateString(),
        ]);

        $this->actingAs($shopUser);

        // 1. Enable Loose / Sub-Unit Selling: 1 Card = 12 Tablets @ LKR 6 / Tablet
        $this->patchJson("/shop/api/stock/{$panadol->id}", [
            'name' => 'Panadol (12s Card)',
            'product_code' => 'PAN-12',
            'base_unit_label' => 'Card',
            'retail_price' => 65,
            'discount_per_item' => 0,
            'allow_sub_unit_sale' => true,
            'sub_unit_name' => 'Tablet',
            'sub_units_per_unit' => 12,
            'sub_unit_retail_price' => 6,
            'sub_unit_discount' => 0,
            'low_stock_alert' => 5,
        ])->assertOk();

        // 2. Sell 2 Cards (LKR 130) + 4 Tablets (LKR 24) = LKR 154 on the SAME bill
        $res = $this->postJson('/shop/api/pos/sales', [
            'payment_method' => 'cash',
            'amount_tendered' => 200,
            'items' => [
                [
                    'shop_product_id' => $panadol->id,
                    'sold_as_sub_unit' => false,
                    'quantity' => 2,
                    'unit_price' => 65,
                    'discount_amount' => 0,
                ],
                [
                    'shop_product_id' => $panadol->id,
                    'sold_as_sub_unit' => true,
                    'quantity' => 4,
                    'unit_price' => 6,
                    'discount_amount' => 0,
                ],
            ],
        ])->assertCreated()
            ->assertJsonPath('sale.total_amount', 154)
            ->assertJsonPath('sale.cost_total', 112)
            ->assertJsonPath('sale.profit_total', 42);

        // Shelf stock must now display "17 Card + 8 Tablet"
        $panadol->refresh();
        $this->assertSame('17 Card + 8 Tablet', $panadol->formatStockBreakdown());

        // Receipt renders both "Card" and "Tablet" labels cleanly
        $saleId = $res->json('sale.id');
        $this->get(route('shop.pos.receipt', ['sale' => $saleId]))
            ->assertOk()
            ->assertSee('Card')
            ->assertSee('Tablet');

        // 3. Void bill with restock restores EXACTLY "20 Card"
        $this->postJson("/shop/api/pos/sales/{$saleId}/void", [
            'restock' => true,
            'reason' => 'Refund test',
        ])->assertOk();

        $this->assertSame('20 Card', $panadol->fresh()->formatStockBreakdown());

        // 4. Verify packaged net-weight/volume items NEVER get misclassified as kg/ml/g units
        $rice5kg = new ShopProduct(['size_with_dimension' => '5 kg', 'stock_quantity' => 33]);
        $egb500ml = new ShopProduct(['size_with_dimension' => '500 ml', 'stock_quantity' => 23]);
        $biscuit400g = new ShopProduct(['size_with_dimension' => '400 g', 'stock_quantity' => 109]);
        $dhalBulk1kg = new ShopProduct(['size_with_dimension' => '1 kg', 'stock_quantity' => 24.5]);

        $this->assertSame('Unit', $rice5kg->resolvedBaseUnitLabel());
        $this->assertSame('33 units', $rice5kg->formatStockBreakdown());
        $this->assertSame('Unit', $egb500ml->resolvedBaseUnitLabel());
        $this->assertSame('23 units', $egb500ml->formatStockBreakdown());
        $this->assertSame('Unit', $biscuit400g->resolvedBaseUnitLabel());
        $this->assertSame('109 units', $biscuit400g->formatStockBreakdown());
        $this->assertSame('kg', $dhalBulk1kg->resolvedBaseUnitLabel());
        $this->assertSame('24.5 kg', $dhalBulk1kg->formatStockBreakdown());
    }

    public function test_shop_order_payments_summary_supports_all_distributor_wise_periods_and_csv_export(): void
    {
        [, $distA] = $this->createDistributor('distA@ops.lk', 'Go Cart Wholesale');
        [, $distB] = $this->createDistributor('distB@ops.lk', 'Med Way Wholesale');

        $shopUser = User::create([
            'name' => 'Summary Shop Owner',
            'email' => 'summary@ops.lk',
            'password' => Hash::make('Shop@#2027'),
            'role' => User::ROLE_SHOP_OWNER,
            'is_active' => true,
        ]);

        $shopA = Shop::create([
            'distributor_id' => $distA->id,
            'user_id' => $shopUser->id,
            'shop_name' => 'Summary Mart',
            'owner_name' => 'Summary Shop Owner',
            'contact_no' => '+94 77 100 1000',
            'location' => 'Colombo',
            'email' => 'summary@ops.lk',
            'credit_limit' => 200000,
            'credit_balance' => 10000,
            'status' => Shop::STATUS_APPROVED,
        ]);

        $shopB = Shop::create([
            'distributor_id' => $distB->id,
            'user_id' => $shopUser->id,
            'shop_name' => 'Summary Mart',
            'owner_name' => 'Summary Shop Owner',
            'contact_no' => '+94 77 100 1000',
            'location' => 'Colombo',
            'email' => 'summary@ops.lk',
            'credit_limit' => 100000,
            'credit_balance' => 5000,
            'status' => Shop::STATUS_APPROVED,
        ]);

        $orderA = Order::create([
            'distributor_id' => $distA->id,
            'shop_id' => $shopA->id,
            'payment_method' => Order::PAYMENT_CREDIT,
            'payment_status' => Order::PAYMENT_STATUS_PARTIAL,
            'subtotal' => 25000,
            'discount_total' => 0,
            'total_amount' => 25000,
            'status' => Order::STATUS_DELIVERED,
        ]);

        ShopPayment::create([
            'distributor_id' => $distA->id,
            'shop_id' => $shopA->id,
            'order_id' => $orderA->id,
            'amount' => 15000,
            'payment_method' => 'bank_transfer',
            'payment_date' => now()->toDateString(),
            'status' => ShopPayment::STATUS_APPROVED,
        ]);

        $orderB = Order::create([
            'distributor_id' => $distB->id,
            'shop_id' => $shopB->id,
            'payment_method' => Order::PAYMENT_COD,
            'payment_status' => Order::PAYMENT_STATUS_PAID,
            'subtotal' => 8000,
            'discount_total' => 0,
            'total_amount' => 8000,
            'status' => Order::STATUS_DELIVERED,
        ]);

        $this->actingAs($shopUser);

        // 1. All Distributors + All Time
        $this->getJson('/shop/api/order-payments-summary?distributor_id=all&period=all')
            ->assertOk()
            ->assertJsonPath('ok', true)
            ->assertJsonPath('selected_distributor_name', 'All Distributors')
            ->assertJsonPath('summary.total_orders', 2)
            ->assertJsonPath('summary.total_ordered_amount', 33000)
            ->assertJsonPath('summary.total_paid_amount', 23000)
            ->assertJsonPath('summary.outstanding_credit_balance', 15000)
            ->assertJsonCount(2, 'distributor_breakdown')
            ->assertJsonCount(2, 'orders');

        // 2. Single Distributor Filter (Go Cart Wholesale) + Monthly period
        $this->getJson("/shop/api/order-payments-summary?distributor_id={$distA->id}&period=month")
            ->assertOk()
            ->assertJsonPath('selected_distributor_name', 'Go Cart Wholesale')
            ->assertJsonPath('summary.total_orders', 1)
            ->assertJsonPath('summary.total_ordered_amount', 25000)
            ->assertJsonPath('summary.total_paid_amount', 15000)
            ->assertJsonPath('summary.outstanding_credit_balance', 10000)
            ->assertJsonPath('orders.0.balance_due', 10000)
            ->assertJsonCount(1, 'orders.0.payments');

        // 3. Today, Weekly, Annually, and Custom Range periods all succeed
        foreach (['today', 'week', 'year'] as $p) {
            $this->getJson("/shop/api/order-payments-summary?distributor_id=all&period={$p}")
                ->assertOk()
                ->assertJsonPath('summary.total_orders', 2);
        }

        $today = now()->toDateString();
        $this->getJson("/shop/api/order-payments-summary?distributor_id=all&period=custom&from={$today}&to={$today}")
            ->assertOk()
            ->assertJsonPath('summary.total_orders', 2);

        // 4. CSV Export works cleanly
        $this->get("/shop/order-payments-summary/export?distributor_id={$distB->id}&period=all")
            ->assertOk()
            ->assertHeader('content-type', 'text/csv; charset=UTF-8');
    }
}
