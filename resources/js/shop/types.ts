export interface ShopAuthUser {
    id?: number;
    name: string;
    email: string;
    role: 'shop_owner';
    shopName?: string | null;
    shopLogo?: string | null;
    ownerName?: string | null;
    contactNo?: string | null;
    location?: string | null;
}

export interface ConnectedDistributor {
    shop_id: number;
    distributor_id: number;
    distributor_code: string;
    business_name: string;
    business_logo: string | null;
    industry: string;
    business_contact: string;
    business_email: string;
    location_address: string;
    shop_name: string;
    shop_status: 'approved' | 'pending' | 'suspended';
    credit_limit: number;
    credit_balance: number;
    available_credit: number;
    products_count: number;
    in_stock_count: number;
}

export interface CatalogProduct {
    id: number;
    name: string;
    barcode: string | null;
    product_code: string | null;
    category_id: number | null;
    category_name: string;
    brand_id: number | null;
    brand_name: string | null;
    size_with_dimension: string;
    description: string | null;
    images: string[];
    primary_image: string | null;
    wholesale_price: number;
    discount_percentage: number;
    net_wholesale_price: number;
    selling_packaging_type: string;
    packaging_label: string;
    items_per_pack: number;
    pack_selling_price: number;
    stock_quantity: number;
}

export interface CatalogCategory {
    id: number;
    name: string;
}

export interface CatalogBrand {
    id: number;
    name: string;
    logo: string | null;
}

export interface ShopOrderItem {
    id: number;
    product_id: number;
    product_name: string;
    unit_price: number;
    discount_percentage: number;
    quantity: number;
    line_total: number;
}

export interface ShopOrder {
    id: number;
    order_number: string;
    invoice_number: string | null;
    invoice_url: string | null;
    distributor_id: number;
    distributor_name: string;
    distributor_logo: string | null;
    shop_id: number;
    payment_method: 'cod' | 'credit';
    payment_status: 'unpaid' | 'partial' | 'paid';
    status:
        | 'pending'
        | 'accepted'
        | 'ready_for_delivery'
        | 'out_for_delivery'
        | 'delivered'
        | 'cancelled';
    subtotal: number;
    discount_total: number;
    total_amount: number;
    delivery_otp: string | null;
    delivery_qr_payload?: string | null;
    delivery_qr_svg?: string | null;
    sales_rep_name: string | null;
    sales_rep_phone: string | null;
    notes: string | null;
    created_at: string | null;
    created_at_human: string | null;
    accepted_at: string | null;
    ready_at: string | null;
    dispatched_at: string | null;
    delivered_at: string | null;
    items: ShopOrderItem[];
}

export interface ShopPaymentRecord {
    id: number;
    payment_reference: string;
    distributor_id: number;
    distributor_name: string;
    order_number: string | null;
    amount: number;
    payment_method: 'bank_transfer' | 'cash' | 'cheque';
    bank_slip_url: string | null;
    payment_date: string | null;
    status: 'pending' | 'approved' | 'rejected';
    notes: string | null;
}

export interface ShopReturnRecord {
    id: number;
    return_no: string;
    distributor_name: string;
    order_number: string | null;
    product_name: string;
    quantity: number;
    unit_price: number;
    total_amount: number;
    condition: 'resellable' | 'damaged' | 'expired';
    reason: string;
    return_date: string | null;
    status: 'pending' | 'approved' | 'rejected';
}

export interface OverviewSummary {
    connected_distributors: number;
    approved_distributors: number;
    total_orders: number;
    active_orders: number;
    out_for_delivery_count: number;
    total_credit_limit: number;
    total_credit_used: number;
    total_available_credit: number;
    pending_payments_count: number;
    shop_products_count?: number;
    low_stock_count?: number;
    out_of_stock_count?: number;
    total_shelf_units?: number;
    stock_value_cost?: number;
    today_pos_revenue?: number;
    today_pos_profit?: number;
    today_pos_bills?: number;
    today_cash_sales?: number;
    today_non_cash_sales?: number;
    today_expenses?: number;
    today_net_profit?: number;
    month_pos_revenue?: number;
    month_pos_profit?: number;
    month_expenses?: number;
    month_net_profit?: number;
}

export interface DashboardPosTrendDay {
    date: string;
    label: string;
    revenue: number;
    profit: number;
    bills: number;
}

export interface DashboardTopProduct {
    product_name: string;
    product_code: string | null;
    qty_sold: number;
    revenue: number;
    profit: number;
}

export interface DashboardRecentPosSale {
    id: number;
    bill_number: string;
    customer_name: string | null;
    payment_method: string;
    total_amount: number;
    profit_total: number;
    items_count: number;
    status: 'completed' | 'voided';
    sold_at_human: string | null;
    receipt_url: string;
}

export interface DashboardStockWatchItem {
    id: number;
    name: string;
    product_code: string | null;
    stock_quantity: number;
    stock_breakdown?: string;
    low_stock_alert: number;
    is_low_stock: boolean;
    retail_price: number;
    last_buying_cost: number;
    image: string | null;
    best_distributor: {
        distributor_id: number;
        distributor_name: string;
        product_name: string;
        wholesale_price: number;
    } | null;
}

export interface ShopStockLinkedDistributor {
    distributor_id: number;
    distributor_name: string;
    distributor_product_id: number;
    distributor_product_name: string;
    wholesale_price: number;
    distributor_stock: number;
    can_order: boolean;
}

export interface ShopStockBatchRecord {
    id: number;
    order_number: string;
    distributor_name: string;
    received_quantity: number;
    remaining_quantity: number;
    unit_cost: number;
    received_date: string | null;
    expiry_date: string | null;
}

export interface ShopStockMovementRecord {
    id: number;
    type: 'stock_in' | 'sale' | 'damage' | 'adjustment' | 'return_out' | 'merge';
    quantity_change: number;
    unit_price: number;
    reference: string | null;
    notes: string | null;
    created_at: string | null;
}

export interface ShopStockProduct {
    id: number;
    name: string;
    product_code: string | null;
    barcode: string | null;
    category_name: string;
    brand_name: string | null;
    size_with_dimension: string;
    base_unit_label?: string;
    image: string | null;
    stock_quantity: number;
    stock_breakdown?: string;
    last_buying_cost: number;
    retail_price: number;
    discount_per_item: number;
    allow_sub_unit_sale?: boolean;
    sub_unit_name?: string | null;
    sub_units_per_unit?: number;
    sub_unit_retail_price?: number;
    sub_unit_discount?: number;
    allow_pack_sale?: boolean;
    pack_name?: string | null;
    units_per_pack?: number;
    pack_retail_price?: number;
    pack_discount?: number;
    profit_per_unit: number | null;
    low_stock_alert: number;
    is_low_stock: boolean;
    stock_value_cost: number;
    notes: string | null;
    linked_distributors: ShopStockLinkedDistributor[];
    batches: ShopStockBatchRecord[];
    recent_movements: ShopStockMovementRecord[];
}

export interface ShopStockSummary {
    total_products: number;
    total_units: number;
    stock_value_cost: number;
    low_stock_count: number;
    multi_distributor_count: number;
}

export interface PosProduct {
    id: number;
    name: string;
    product_code: string | null;
    barcode: string | null;
    category_name: string;
    brand_name: string | null;
    size_with_dimension: string;
    base_unit_label?: string;
    image: string | null;
    stock_quantity: number;
    stock_breakdown?: string;
    retail_price: number;
    discount_per_item: number;
    allow_sub_unit_sale?: boolean;
    sub_unit_name?: string | null;
    sub_units_per_unit?: number;
    sub_unit_retail_price?: number;
    sub_unit_discount?: number;
    allow_pack_sale?: boolean;
    pack_name?: string | null;
    units_per_pack?: number;
    pack_retail_price?: number;
    pack_discount?: number;
    last_buying_cost: number;
    low_stock_alert: number;
}

export interface PosSaleItemRecord {
    id: number;
    shop_product_id: number | null;
    product_code: string | null;
    barcode: string | null;
    product_name: string;
    sold_as_sub_unit?: boolean;
    sold_as_pack?: boolean;
    unit_label?: string;
    quantity: number;
    unit_price: number;
    unit_cost: number;
    discount_amount: number;
    line_total: number;
    line_cost: number;
    line_profit: number;
}

export interface PosSaleRecord {
    id: number;
    bill_number: string;
    customer_name: string | null;
    customer_phone: string | null;
    payment_method: 'cash' | 'card' | 'bank_transfer' | 'credit';
    subtotal: number;
    discount_amount: number;
    total_amount: number;
    cost_total: number;
    profit_total: number;
    amount_tendered: number;
    change_amount: number;
    status: 'completed' | 'voided';
    notes: string | null;
    sold_at: string | null;
    sold_at_human: string | null;
    receipt_url: string;
    barcode_svg?: string;
    items: PosSaleItemRecord[];
}

export interface PosSalesSummary {
    today_bills: number;
    today_revenue: number;
    today_profit: number;
    total_bills: number;
    total_revenue: number;
    total_profit: number;
}

export interface ShopExpenseRecord {
    id: number;
    expense_ref: string;
    category: string;
    category_label: string;
    title: string;
    amount: number;
    payment_method: 'cash' | 'bank_transfer' | 'card';
    expense_date: string | null;
    expense_date_human: string | null;
    notes: string | null;
}

export interface ShopLedgerEntry {
    date: string;
    direction: 'in' | 'out';
    category: string;
    reference: string;
    description: string;
    payment_method: string;
    amount: number;
}

export interface CustomerCreditBill {
    id: number;
    bill_number: string;
    customer_name: string;
    customer_phone: string | null;
    total_amount: number;
    credit_paid_amount: number;
    balance_due: number;
    credit_status: 'unpaid' | 'partial' | 'settled' | 'paid';
    credit_payment_method: string | null;
    sold_at_human: string | null;
    settled_at_human: string | null;
}

export interface ShopAccountsData {
    period: string;
    period_label: string;
    expense_categories: Record<string, string>;
    pnl: {
        bills_count: number;
        pos_revenue: number;
        cogs: number;
        gross_profit: number;
        gross_margin_pct: number;
        total_expenses: number;
        net_profit: number;
    };
    cashflow: {
        cash_sales: number;
        card_sales: number;
        bank_sales: number;
        credit_sales: number;
        cash_expenses: number;
        cash_distributor_payments: number;
        net_cash_flow: number;
    };
    wholesale: {
        orders_total: number;
        payments_approved: number;
        payments_pending: number;
        outstanding_payable: number;
    };
    daily_summary: Array<{
        date: string;
        bills_count: number;
        revenue: number;
        cogs: number;
        gross_profit: number;
        expenses: number;
        net_profit: number;
    }>;
    expenses: ShopExpenseRecord[];
    ledger: ShopLedgerEntry[];
    customer_credits?: {
        total_receivable: number;
        unpaid_count: number;
        bills: CustomerCreditBill[];
    };
}

export interface OrderPaymentDetailLine {
    id: number;
    payment_reference: string;
    amount: number;
    payment_method: string;
    payment_date: string | null;
    status: 'pending' | 'approved' | 'rejected';
    bank_slip_url: string | null;
    notes: string | null;
}

export interface OrderPaymentSummaryRow {
    id: number;
    order_number: string;
    invoice_number: string | null;
    invoice_url: string | null;
    distributor_id: number;
    distributor_name: string;
    distributor_logo: string | null;
    status: string;
    payment_method: 'cod' | 'credit';
    payment_status: 'unpaid' | 'partial' | 'paid';
    total_amount: number;
    paid_amount: number;
    pending_amount: number;
    balance_due: number;
    created_at_human: string | null;
    payments: OrderPaymentDetailLine[];
}

export interface DistributorPaymentBreakdownRow {
    distributor_id: number;
    business_name: string;
    business_logo: string | null;
    orders_count: number;
    total_ordered: number;
    cod_paid: number;
    credit_ordered: number;
    approved_payments: number;
    pending_payments: number;
    credit_limit: number;
    credit_balance: number;
    available_credit: number;
}

export interface OrderPaymentsSummaryData {
    period: string;
    period_label: string;
    selected_distributor_id: number | null;
    selected_distributor_name: string;
    distributors: ConnectedDistributor[];
    summary: {
        total_orders: number;
        total_ordered_amount: number;
        cod_orders_count: number;
        cod_orders_amount: number;
        credit_orders_count: number;
        credit_orders_amount: number;
        total_paid_amount: number;
        approved_payments_count: number;
        approved_payments_amount: number;
        pending_payments_count: number;
        pending_payments_amount: number;
        rejected_payments_count: number;
        outstanding_credit_balance: number;
        credit_limit: number;
        available_credit: number;
        settlement_rate_pct: number;
    };
    distributor_breakdown: DistributorPaymentBreakdownRow[];
    orders: OrderPaymentSummaryRow[];
    general_payments: Array<OrderPaymentDetailLine & { distributor_id: number; distributor_name: string }>;
}

export interface CartItem {
    product: CatalogProduct;
    units: number;
    packs: number;
    quantity: number;
}

export function formatLkr(amount: number): string {
    return (
        'LKR ' +
        Number(amount || 0).toLocaleString('en-LK', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
        })
    );
}

export function formatQty(val: number): string {
    const n = Number(val || 0);
    return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/\.?0+$/, '');
}
