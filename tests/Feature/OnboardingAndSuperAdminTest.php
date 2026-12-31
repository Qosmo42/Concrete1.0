<?php

namespace Tests\Feature;

use App\Models\Distributor;
use App\Models\Grn;
use App\Models\OnboardingSubmission;
use App\Models\Order;
use App\Models\Product;
use App\Models\Shop;
use App\Models\ShopPayment;
use App\Models\ShopSale;
use App\Models\Supplier;
use App\Models\User;
use App\Services\OnboardingApprovalService;
use Database\Seeders\UserSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class OnboardingAndSuperAdminTest extends TestCase
{
    use RefreshDatabase;

    public function test_user_seeder_creates_super_admin_with_expected_credentials(): void
    {
        $this->seed(UserSeeder::class);

        $admin = User::where('email', 'bee2bix2027@gmail.com')->first();

        $this->assertNotNull($admin);
        $this->assertSame(User::ROLE_SUPER_ADMIN, $admin->role);
        $this->assertTrue($admin->is_active);
        $this->assertTrue(Hash::check('Bee2bix@#2027', $admin->password));
    }

    public function test_marketing_web_onboarding_submission_endpoint_persists_data_and_logo(): void
    {
        Storage::fake('public');

        $tinyPng = base64_decode(
            'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
        );
        $logo = UploadedFile::fake()->createWithContent('ceylon-logo.png', $tinyPng);

        $response = $this->postJson('/api/onboarding/submissions', [
            'businessName' => 'Ceylon Trade Distributors (Pvt) Ltd',
            'ownerName' => 'Kasun Perera',
            'personalContact' => '+94 77 123 4567',
            'personalEmail' => 'kasun@gmail.com',
            'industryType' => 'FMCG & Grocery Wholesale',
            'customIndustry' => '',
            'locationAddress' => 'No. 45, Main Street, Pettah, Colombo 11',
            'businessContact' => '+94 11 234 5678',
            'businessEmail' => 'orders@ceylontrade.lk',
            'selectedPlan' => 'Growth',
            'businessLogo' => $logo,
        ]);

        $response->assertCreated()
            ->assertJsonPath('ok', true)
            ->assertJsonPath('summary.businessName', 'Ceylon Trade Distributors (Pvt) Ltd')
            ->assertJsonPath('summary.selectedPlan', 'Growth');

        $submission = OnboardingSubmission::first();
        $this->assertNotNull($submission);
        $this->assertSame(OnboardingSubmission::STATUS_PENDING, $submission->status);
        $this->assertNotNull($submission->business_logo);
        Storage::disk('public')->assertExists($submission->business_logo);
    }

    public function test_super_admin_can_access_dashboard_submissions_and_distributors_pages(): void
    {
        $this->seed(UserSeeder::class);
        $admin = User::where('email', 'bee2bix2027@gmail.com')->firstOrFail();

        $submission = OnboardingSubmission::create([
            'business_name' => 'Lanka Wholesale Mart',
            'owner_name' => 'Nimal Silva',
            'personal_contact' => '+94 77 555 1122',
            'personal_email' => 'nimal@example.com',
            'industry_type' => 'Beverages, Dairy & Bakery',
            'location_address' => 'No. 12, Kandy Road, Kadawatha',
            'business_contact' => '+94 11 555 3344',
            'business_email' => 'sales@lankawholesale.lk',
            'selected_plan' => 'Starter',
            'status' => OnboardingSubmission::STATUS_PENDING,
        ]);

        $this->actingAs($admin)
            ->get('/admin')
            ->assertOk()
            ->assertSee('Onboarding')
            ->assertSee('Submissions')
            ->assertSee('Distributor Management')
            ->assertSee('Distributors')
            ->assertSee('Last 7 Days Platform Activity')
            ->assertSee('Top Distributors');

        $this->actingAs($admin)
            ->get('/admin/onboarding/submissions')
            ->assertOk()
            ->assertSee('Lanka Wholesale Mart');

        $this->actingAs($admin)
            ->get("/admin/onboarding/submissions/{$submission->id}")
            ->assertOk()
            ->assertSee('Lanka Wholesale Mart');

        $this->actingAs($admin)
            ->get('/admin/distributors')
            ->assertOk()
            ->assertSee('Add Distributor')
            ->assertSee('All Plans')
            ->assertSee('All Statuses');

        $this->actingAs($admin)
            ->get('/admin/distributors/create')
            ->assertOk()
            ->assertSee('Portal Login Account');

        $this->actingAs($admin)
            ->get('/admin/profile')
            ->assertOk()
            ->assertSee('Super Admin')
            ->assertSee('Account Details')
            ->assertSee('Change Password');
    }

    public function test_super_admin_can_view_shops_grns_stocks_orders_payments_and_analytics_pages(): void
    {
        $this->seed(UserSeeder::class);
        $admin = User::where('email', 'bee2bix2027@gmail.com')->firstOrFail();

        $distUser = User::create([
            'name' => 'Go Cart Owner',
            'email' => 'gocart@adminview.lk',
            'password' => Hash::make('Dist@#2027'),
            'role' => User::ROLE_DISTRIBUTOR,
            'is_active' => true,
        ]);

        $distributor = Distributor::create([
            'user_id' => $distUser->id,
            'business_name' => 'Go Cart Wholesale',
            'owner_name' => 'Go Cart Owner',
            'personal_contact' => '+94 77 100 0000',
            'personal_email' => 'gocart@adminview.lk',
            'industry_type' => 'FMCG & Grocery Wholesale',
            'location_address' => 'Colombo 11',
            'business_contact' => '+94 11 200 0000',
            'business_email' => 'gocart@adminview.lk',
            'subscription_plan' => 'Growth',
            'subscription_status' => Distributor::SUBSCRIPTION_ACTIVE,
            'status' => Distributor::STATUS_ACTIVE,
        ]);

        $shopUser = User::create([
            'name' => 'Jude Perera',
            'email' => 'jude@adminview.lk',
            'password' => Hash::make('Shop@#2027'),
            'role' => User::ROLE_SHOP_OWNER,
            'is_active' => true,
        ]);

        $shop = Shop::create([
            'distributor_id' => $distributor->id,
            'user_id' => $shopUser->id,
            'shop_name' => 'Jude Grocery Mart',
            'owner_name' => 'Jude Perera',
            'contact_no' => '+94 77 999 8888',
            'location' => 'Maharagama',
            'email' => 'jude@adminview.lk',
            'credit_limit' => 100000,
            'credit_balance' => 12000,
            'status' => Shop::STATUS_APPROVED,
        ]);

        $supplier = Supplier::create([
            'distributor_id' => $distributor->id,
            'name' => 'Ceylon Beverage Supply',
            'phone' => '+94 11 333 4444',
        ]);

        $product = Product::create([
            'distributor_id' => $distributor->id,
            'product_code' => 'EGB-500',
            'name' => 'Elephant House EGB 500ml',
            'wholesale_price' => 150,
            'stock_quantity' => 80,
        ]);

        $grn = Grn::create([
            'distributor_id' => $distributor->id,
            'supplier_id' => $supplier->id,
            'grn_invoice_no' => 'GRN-ADM-001',
            'type' => Grn::TYPE_DIRECT,
            'received_date' => now()->toDateString(),
            'total_amount' => 12000,
        ]);

        $order = Order::create([
            'distributor_id' => $distributor->id,
            'shop_id' => $shop->id,
            'payment_method' => Order::PAYMENT_CREDIT,
            'subtotal' => 15000,
            'discount_total' => 0,
            'total_amount' => 15000,
            'status' => Order::STATUS_DELIVERED,
        ]);

        ShopPayment::create([
            'distributor_id' => $distributor->id,
            'shop_id' => $shop->id,
            'order_id' => $order->id,
            'amount' => 3000,
            'payment_method' => 'cash',
            'status' => ShopPayment::STATUS_APPROVED,
        ]);

        ShopSale::create([
            'user_id' => $shopUser->id,
            'bill_number' => 'POS-ADM-0001',
            'payment_method' => ShopSale::METHOD_CASH,
            'subtotal' => 2400,
            'discount_amount' => 0,
            'total_amount' => 2400,
            'cost_total' => 1800,
            'profit_total' => 600,
            'status' => ShopSale::STATUS_COMPLETED,
            'sold_at' => now(),
        ]);

        $this->actingAs($admin)->get('/admin/shops')->assertOk()->assertSee('All Distributors')->assertSee('Jude Grocery Mart')->assertSee('Go Cart Wholesale');
        $this->actingAs($admin)->get("/admin/shops/{$shop->id}")->assertOk()->assertSee('Jude Grocery Mart');

        $this->actingAs($admin)->get('/admin/grns')->assertOk()->assertSee('All Distributors')->assertSee('GRN-ADM-001')->assertSee('Ceylon Beverage Supply');
        $this->actingAs($admin)->get("/admin/grns/{$grn->id}")->assertOk()->assertSee('GRN-ADM-001');

        $this->actingAs($admin)->get('/admin/product-stocks')->assertOk()->assertSee('All Distributors')->assertSee('Elephant House EGB 500ml');
        $this->actingAs($admin)->get("/admin/product-stocks/{$product->id}")->assertOk()->assertSee('Elephant House EGB 500ml');

        $this->actingAs($admin)->get('/admin/orders')->assertOk()->assertSee('All Distributors')->assertSee($order->order_number)->assertSee('Jude Grocery Mart');
        $this->actingAs($admin)->get("/admin/orders/{$order->id}")->assertOk()->assertSee($order->order_number);

        $this->actingAs($admin)->get('/admin/shop-payments')->assertOk()->assertSee('All Distributors')->assertSee('Jude Grocery Mart');

        $this->actingAs($admin)
            ->get("/admin/distributor-analytics?distributor_id={$distributor->id}")
            ->assertOk()
            ->assertSee('Go Cart Wholesale')
            ->assertSee('Distributor Profit &amp; Loss Statement', false)
            ->assertSee('15,000.00')
            ->assertSee('12,000.00');

        $this->actingAs($admin)
            ->get("/admin/shop-analytics?shop_user_id={$shopUser->id}")
            ->assertOk()
            ->assertSee('Jude Grocery Mart')
            ->assertSee('Shop Profit &amp; Loss Statement', false)
            ->assertSee('2,400.00')
            ->assertSee('600.00');

        // Super Admin Analytics PDF exports render real PDF documents (not blank browser print)
        $this->actingAs($admin)
            ->get("/admin/analytics/distributor-pdf?distributor_id={$distributor->id}&period=all&mode=download")
            ->assertOk()
            ->assertHeader('content-type', 'application/pdf');

        $this->actingAs($admin)
            ->get("/admin/analytics/shop-pdf?shop_user_id={$shopUser->id}&period=all&mode=stream")
            ->assertOk()
            ->assertHeader('content-type', 'application/pdf');

        // Non-super-admin blocked from Admin Analytics PDFs
        $this->actingAs($shopUser)->get('/admin/analytics/distributor-pdf')->assertForbidden();
        $this->actingAs($shopUser)->get('/admin/analytics/shop-pdf')->assertForbidden();
    }

    public function test_approving_submission_creates_distributor_and_sanctum_login_works(): void
    {
        $this->seed(UserSeeder::class);
        $admin = User::where('email', 'bee2bix2027@gmail.com')->firstOrFail();

        $submission = OnboardingSubmission::create([
            'business_name' => 'Metro FMCG Supply',
            'owner_name' => 'Ruwan Fernando',
            'personal_contact' => '+94 71 999 8877',
            'personal_email' => 'ruwan@gmail.com',
            'industry_type' => 'Other Wholesale Business',
            'custom_industry' => 'Stationery & Packaging Wholesale',
            'location_address' => 'No. 88, Galle Road, Mount Lavinia',
            'business_contact' => '+94 11 999 1122',
            'business_email' => 'admin@metrofmcg.lk',
            'selected_plan' => 'Enterprise',
            'status' => OnboardingSubmission::STATUS_PENDING,
        ]);

        $distributor = app(OnboardingApprovalService::class)->approve(
            $submission,
            [
                'login_email' => 'admin@metrofmcg.lk',
                'password' => 'Metro@#2027',
                'subscription_plan' => 'Enterprise',
                'subscription_status' => Distributor::SUBSCRIPTION_ACTIVE,
                'subscription_expires_at' => now()->addMonth()->toDateString(),
                'review_notes' => 'Verified BR document',
            ],
            $admin,
        );

        $submission->refresh();
        $this->assertSame(OnboardingSubmission::STATUS_APPROVED, $submission->status);
        $this->assertSame('Stationery & Packaging Wholesale', $distributor->resolved_industry);
        $this->assertSame(Distributor::STATUS_ACTIVE, $distributor->status);

        $loginResponse = $this->postJson('/api/auth/login', [
            'email' => 'admin@metrofmcg.lk',
            'password' => 'Metro@#2027',
        ]);

        $loginResponse->assertOk()
            ->assertJsonPath('ok', true)
            ->assertJsonPath('user.role', User::ROLE_DISTRIBUTOR);

        $token = $loginResponse->json('token');

        $this->withToken($token)
            ->getJson('/api/auth/me')
            ->assertOk()
            ->assertJsonPath('user.email', 'admin@metrofmcg.lk');
    }

    public function test_unified_login_redirects_each_role_to_its_assigned_dashboard(): void
    {
        $this->seed(UserSeeder::class);

        // Guest visiting / gets login page; guest visiting /admin redirects to /
        $this->get('/')->assertOk();
        $this->get('/admin')->assertRedirect('/');

        // Wrong password rejected
        $this->postJson('/login', [
            'email' => 'bee2bix2027@gmail.com',
            'password' => 'WrongPass123',
        ])->assertStatus(422)->assertJsonPath('ok', false);

        // Super Admin logs in -> /admin
        $this->postJson('/login', [
            'email' => 'bee2bix2027@gmail.com',
            'password' => 'Bee2bix@#2027',
        ])->assertOk()
            ->assertJsonPath('ok', true)
            ->assertJsonPath('redirect_to', '/admin');

        $this->get('/')->assertRedirect('/admin');
        $this->post('/logout')->assertRedirect('/');

        // Distributor logs in -> /distributor, and /admin redirects them back to /distributor
        $distributorUser = User::create([
            'name' => 'Kasun Distributor',
            'email' => 'distributor@bee2bix.lk',
            'password' => Hash::make('Dist@#2027'),
            'role' => User::ROLE_DISTRIBUTOR,
            'is_active' => true,
        ]);

        Distributor::create([
            'user_id' => $distributorUser->id,
            'business_name' => 'Kasun Wholesale',
            'owner_name' => 'Kasun Distributor',
            'personal_contact' => '+94 77 111 2222',
            'personal_email' => 'kasun@bee2bix.lk',
            'industry_type' => 'FMCG & Grocery Wholesale',
            'location_address' => 'Colombo 11',
            'business_contact' => '+94 11 111 2222',
            'business_email' => 'distributor@bee2bix.lk',
            'status' => Distributor::STATUS_ACTIVE,
        ]);

        $this->postJson('/login', [
            'email' => $distributorUser->email,
            'password' => 'Dist@#2027',
        ])->assertOk()
            ->assertJsonPath('ok', true)
            ->assertJsonPath('redirect_to', '/distributor');

        $this->get('/distributor')->assertOk();
        $this->get('/admin')->assertRedirect('/distributor');
        $this->post('/logout')->assertRedirect('/');

        // Shop Owner logs in -> /shop, and /admin redirects them back to /shop
        $shopUser = User::create([
            'name' => 'Saman Retail Shop',
            'email' => 'shop@bee2bix.lk',
            'password' => Hash::make('Shop@#2027'),
            'role' => User::ROLE_SHOP_OWNER,
            'is_active' => true,
        ]);

        $this->postJson('/login', [
            'email' => $shopUser->email,
            'password' => 'Shop@#2027',
        ])->assertOk()
            ->assertJsonPath('ok', true)
            ->assertJsonPath('redirect_to', '/shop');

        $this->get('/shop')->assertOk();
        $this->get('/admin')->assertRedirect('/shop');
    }
}
