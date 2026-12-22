export type UserRole = 'super_admin' | 'cafe_owner' | 'staff' | 'customer';

export type OrderStatus =
  | 'Received'
  | 'Accepted'
  | 'Preparing'
  | 'Ready'
  | 'Completed'
  | 'Cancelled';

export type KotStatus = 'new' | 'preparing' | 'ready' | 'served';
export type PrinterMode = 'none' | 'usb' | 'bluetooth';

export type OrderType = 'dine_in' | 'takeaway' | 'delivery';
export type PaymentMethod = 'cash' | 'upi' | 'card' | 'online';
export type PaymentStatus = 'paid' | 'pending' | 'refunded';

export type StaffPermission =
  | 'orders'
  | 'pos'
  | 'kot'
  | 'menu'
  | 'inventory'
  | 'loyalty'
  | 'reports';

export type BusinessCategory =
  | 'Specialty Cafe'
  | 'Restaurant'
  | 'Bakery & Patisserie'
  | 'Roastery'
  | 'Dessert Bar'
  | 'Bistro';

export interface UserRecord {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: UserRole;
  cafeId?: string;
  passwordHash?: string; // Used in server-mode; Firebase Auth handles credentials in Firebase mode
  active: boolean;
  createdAt: string;
}

export interface Cafe {
  id: string; // Permanent unique cafeId used in QR URL: /cafe/:cafeId
  ownerId: string;
  ownerName: string;
  name: string;
  email: string;
  phone: string;
  address: string;
  logoUrl: string;
  coverUrl: string;
  businessCategory: BusinessCategory;
  openingHours: string;
  isOpen: boolean;
  approvalStatus: 'pending' | 'approved' | 'rejected';
  active: boolean;
  googleReviewUrl: string;
  createdAt: string;
  updatedAt: string;
}

export interface CafeSettings {
  id: string;
  cafeId: string;
  currencySymbol: string;
  gstEnabled: boolean;
  gstNumber?: string;
  taxPercent: number;
  serviceChargePercent: number;
  deliveryEnabled: boolean;
  deliveryFee: number;
  dineInEnabled: boolean;
  takeawayEnabled: boolean;
  cancellationWindowMinutes: number;
  stampsRequiredForReward: number;
  minPurchaseForStamp: number;
  autoDeductInventory: boolean;
  printerMode: PrinterMode;
  printerName?: string;
  tableCount?: number;
  discountCode?: string;
  discountPercent?: number;
  googleReviewUrl: string;
  updatedAt: string;
}

export interface MenuCategory {
  id: string;
  cafeId: string;
  name: string;
  sortOrder: number;
  active: boolean;
  createdAt: string;
}

export interface DishAddOn {
  id: string;
  name: string;
  price: number;
}

export interface DishCustomisationGroup {
  id: string;
  name: string; // e.g., "Milk Preference", "Size", "Spice Level"
  required: boolean;
  options: { id: string; label: string; priceDelta: number }[];
}

export interface RecipeIngredientLink {
  inventoryItemId: string;
  ingredientName: string;
  quantityPerUnit: number;
  unit: string;
}

export interface MenuItem {
  id: string;
  cafeId: string;
  categoryId: string;
  name: string;
  description: string;
  price: number;
  costPrice?: number; // Cost per full unit for optional cost tracking
  profitPerUnit?: number; // Owner-entered profit per dish
  hasPortions?: boolean; // Enable Half & Full option
  halfPrice?: number;
  fullPrice?: number;
  halfCostPrice?: number;
  fullCostPrice?: number;
  halfProfit?: number;
  fullProfit?: number;
  imageUrl: string;
  isVeg: boolean;
  isBestseller: boolean;
  available: boolean;
  addOns: DishAddOn[];
  customisations: DishCustomisationGroup[];
  recipeIngredients: RecipeIngredientLink[];
  createdAt: string;
  updatedAt: string;
}

export interface OrderItem {
  menuItemId: string;
  name: string;
  basePrice: number;
  unitCost?: number;
  unitProfit?: number;
  portion?: 'half' | 'full';
  quantity: number;
  isVeg: boolean;
  imageUrl?: string;
  selectedCustomisations: { groupName: string; optionLabel: string; priceDelta: number }[];
  selectedAddOns: { name: string; price: number }[];
  specialInstructions?: string;
  lineTotal: number;
}

export interface Order {
  id: string;
  orderNumber: string;
  cafeId: string;
  source?: 'qr_menu' | 'pos';
  customerId?: string;
  customerUsername?: string;
  customerName: string;
  customerMobile: string;
  orderType: OrderType;
  tableNumber?: string;
  deliveryAddress?: string;
  items: OrderItem[];
  subtotal: number;
  discountCode?: string;
  discountAmount: number;
  taxAmount: number;
  serviceChargeAmount: number;
  deliveryFee: number;
  total: number;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  paymentRef?: string;
  status: OrderStatus;
  kotSent?: boolean;
  kotStatus?: KotStatus;
  kotNumber?: string;
  specialInstructions?: string;
  inventoryDeducted?: boolean;
  stampRequested?: boolean;
  stampApproved?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CustomerProfile {
  id: string;
  username: string; // e.g. rahul42 (name with numbers) used across orders & stamps
  name: string;
  mobile: string;
  email?: string;
  passwordHash?: string;
  savedCafeIds: string[];
  createdAt: string;
  updatedAt: string;
}

export interface LoyaltyCard {
  id: string;
  cafeId: string;
  customerId: string;
  customerUsername?: string;
  customerName: string;
  customerMobile: string;
  stamps: number;
  totalStampsEarned: number;
  rewardsRedeemed: number;
  updatedAt: string;
}

export interface StampRequest {
  id: string; // Deterministic `${cafeId}_${orderId}` for strict duplicate prevention
  cafeId: string;
  orderId: string;
  orderNumber: string;
  orderTotal: number;
  customerId: string;
  customerUsername?: string;
  customerName: string;
  customerMobile: string;
  status: 'pending' | 'approved' | 'rejected';
  requestedAt: string;
  reviewedAt?: string;
  note?: string;
}

export interface LoyaltyReward {
  id: string;
  cafeId: string;
  title: string;
  description: string;
  stampsRequired: number;
  active: boolean;
  createdAt: string;
}

export interface RedemptionRecord {
  id: string;
  cafeId: string;
  customerId: string;
  customerUsername?: string;
  customerName: string;
  customerMobile: string;
  rewardId: string;
  rewardTitle: string;
  stampsUsed: number;
  redeemedAt: string;
}

export interface RedemptionRequest {
  id: string;
  cafeId: string;
  customerId: string;
  customerUsername: string;
  customerName: string;
  customerMobile?: string;
  rewardId: string;
  rewardTitle: string;
  stampsRequired: number;
  status: 'pending' | 'approved' | 'rejected';
  requestedAt: string;
  reviewedAt?: string;
  note?: string;
}

export interface ExpenseRecord {
  id: string;
  cafeId: string;
  category:
    | 'Ingredients'
    | 'Rent'
    | 'Utilities'
    | 'Staff'
    | 'Packaging'
    | 'Marketing'
    | 'Equipment'
    | 'Other';
  description: string;
  amount: number;
  date: string;
  paymentMethod: 'cash' | 'online' | 'bank_transfer';
  billUrl?: string;
  billFileName?: string;
  createdAt: string;
}

export interface StockHistoryEntry {
  id: string;
  type: 'purchase' | 'wastage' | 'order_deduction' | 'manual_adjustment';
  quantityDelta: number;
  note: string;
  timestamp: string;
}

export interface InventoryItem {
  id: string;
  cafeId: string;
  name: string;
  category: string;
  unit: 'g' | 'kg' | 'ml' | 'L' | 'pcs' | 'pack';
  currentStock: number;
  reorderLevel: number;
  unitCost: number;
  supplierId?: string;
  supplierName?: string;
  history: StockHistoryEntry[];
  updatedAt: string;
}

export interface Supplier {
  id: string;
  cafeId: string;
  name: string;
  contactPerson: string;
  phone: string;
  email?: string;
  category: string;
  balancePayable: number;
  createdAt: string;
}

export interface PaymentTransaction {
  id: string;
  cafeId: string;
  orderId?: string;
  orderNumber?: string;
  type: 'order_payment' | 'payable' | 'receivable' | 'refund';
  method: 'cash' | 'upi' | 'card' | 'online' | 'bank_transfer';
  status: 'completed' | 'pending' | 'refunded';
  amount: number;
  partyName: string;
  reference?: string;
  note?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PurchaseRecord {
  id: string;
  cafeId: string;
  supplierId?: string;
  supplierName: string;
  invoiceNumber?: string;
  itemName: string;
  inventoryItemId?: string;
  quantity: number;
  unit: string;
  unitCost: number;
  totalAmount: number;
  paidAmount: number;
  paymentStatus: 'paid' | 'partial' | 'pending';
  date: string;
  note?: string;
  createdAt: string;
  updatedAt: string;
}

export interface StaffLeaveEntry {
  id: string;
  date: string;
  days: number;
  type: 'paid' | 'unpaid';
  note?: string;
  createdAt: string;
}

export interface StaffAdvanceEntry {
  id: string;
  date: string;
  amount: number;
  method: 'cash' | 'online' | 'bank_transfer';
  note?: string;
  expenseId?: string;
  createdAt: string;
}

export interface StaffSalaryPayment {
  id: string;
  date: string;
  month: string; // e.g., '2026-12'
  amount: number;
  method: 'cash' | 'online' | 'bank_transfer';
  note?: string;
  expenseId?: string;
  createdAt: string;
}

export interface StaffMember {
  id: string;
  cafeId: string;
  name: string;
  email: string;
  phone: string;
  roleTitle: 'Manager' | 'Cashier' | 'Barista' | 'Kitchen Staff';
  passwordHash?: string;
  permissions: StaffPermission[];
  active: boolean;
  // Payroll & Attendance
  baseSalary?: number;
  workingDaysPerMonth?: number;
  paidLeavesAllowed?: number;
  leaves?: StaffLeaveEntry[];
  advances?: StaffAdvanceEntry[];
  salaryPayments?: StaffSalaryPayment[];
  createdAt: string;
  updatedAt: string;
}

export interface ReviewSuggestion {
  id: string;
  cafeId: string;
  language: 'English' | 'Hindi';
  text: string;
  approved: boolean;
  active: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export type SubscriptionPlanId = 'trial' | 'starter' | 'growth' | 'enterprise';

export interface SubscriptionRecord {
  id: string;
  cafeId: string;
  cafeName: string;
  planId: SubscriptionPlanId;
  planName: string;
  priceMonthly: number;
  status: 'trial' | 'active' | 'expiring_soon' | 'expired';
  paymentStatus: 'free_trial' | 'paid' | 'pending' | 'overdue';
  startDate: string;
  expiryDate: string;
  autoRenew: boolean;
  isUnlimited?: boolean;
  durationLabel?: string;
  updatedAt: string;
}

export interface NotificationRecord {
  id: string;
  cafeId?: string;
  recipientRole: UserRole | 'all';
  title: string;
  message: string;
  type: 'order' | 'loyalty' | 'inventory' | 'subscription' | 'support' | 'approval';
  read: boolean;
  createdAt: string;
}

export interface SupportTicket {
  id: string;
  cafeId: string;
  cafeName: string;
  ownerEmail: string;
  subject: string;
  message: string;
  status: 'open' | 'in_progress' | 'resolved';
  adminReply?: string;
  createdAt: string;
  updatedAt: string;
}

export interface DatabaseSchema {
  users: UserRecord[];
  cafes: Cafe[];
  cafeSettings: CafeSettings[];
  categories: MenuCategory[];
  menuItems: MenuItem[];
  orders: Order[];
  customers: CustomerProfile[];
  loyaltyCards: LoyaltyCard[];
  stampRequests: StampRequest[];
  loyaltyRewards: LoyaltyReward[];
  redemptions: RedemptionRecord[];
  redemptionRequests: RedemptionRequest[];
  expenses: ExpenseRecord[];
  purchases: PurchaseRecord[];
  inventory: InventoryItem[];
  suppliers: Supplier[];
  payments: PaymentTransaction[];
  reviewSuggestions: ReviewSuggestion[];
  subscriptions: SubscriptionRecord[];
  notifications: NotificationRecord[];
  supportTickets: SupportTicket[];
  staffMembers: StaffMember[];
}

export type CollectionName = keyof DatabaseSchema;
