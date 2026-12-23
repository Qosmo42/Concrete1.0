export interface CartItem {
  id: string;
  productId: string;
  handle: string;
  title: string;
  image: string;
  size: string;
  flavour: string;
  decoration?: string;
  inscription?: string;
  unitPrice: number;
  quantity: number;
}

export interface DiscountResult {
  valid: boolean;
  code: string;
  percentOff: number;
  amount: number;
  message: string;
}

export interface CartSummary {
  itemCount: number;
  subtotal: number;
  discount: DiscountResult;
  deliveryFee: number;
  total: number;
}

export interface DeliveryZone {
  id: string;
  name: string;
  region: string;
  fee: number;
  eta: string;
  sameDayCutoff: string;
}

export const DELIVERY_ZONES: DeliveryZone[] = [
  { id: 'ikeja-mainland', name: 'Everleigh Estate & Greenbank', region: 'Greenbank, QLD', fee: 8, eta: '2–3 hours', sameDayCutoff: '3:00 PM' },
  { id: 'surulere-yaba', name: 'Park Ridge, Munruben & Boronia Heights', region: 'Logan West, QLD', fee: 10, eta: '2–4 hours', sameDayCutoff: '3:00 PM' },
  { id: 'berger-agege', name: 'Springfield Lakes & Spring Mountain', region: 'Greater Springfield, QLD', fee: 11, eta: '3–4 hours', sameDayCutoff: '2:30 PM' },
  { id: 'vi-ikoyi-lekki1', name: 'Logan Reserve, Crestmead & Browns Plains', region: 'Logan City, QLD', fee: 12, eta: '3–4 hours', sameDayCutoff: '2:30 PM' },
  { id: 'ajah-chevron', name: 'Brisbane South & Sunnybank', region: 'Brisbane South, QLD', fee: 15, eta: '3–5 hours', sameDayCutoff: '2:00 PM' },
];

export const DISCOUNT_CODES: Record<string, { percent: number; label: string; minSubtotal?: number }> = {
  VILLA10: { percent: 10, label: '10% off celebration cakes' },
  DIVA10: { percent: 10, label: '10% off celebration cakes' },
  CELEBRATE5: { percent: 5, label: '5% off any order' },
  FIRSTORDER: { percent: 12, label: '12% welcome reward', minSubtotal: 40 },
};

export function formatUsd(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const roundedCents = Math.round(safe * 100);
  if (roundedCents % 100 === 0) {
    return `$${(roundedCents / 100).toLocaleString('en-US')}`;
  }
  return `$${(roundedCents / 100).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function validateDiscountCode(code: string, subtotal: number): DiscountResult {
  const normalized = code.trim().toUpperCase();
  if (!normalized) {
    return { valid: false, code: '', percentOff: 0, amount: 0, message: '' };
  }
  const promo = DISCOUNT_CODES[normalized];
  if (!promo) {
    return {
      valid: false,
      code: normalized,
      percentOff: 0,
      amount: 0,
      message: 'Code not recognised. Try VILLA10 or CELEBRATE5.',
    };
  }
  if (promo.minSubtotal && subtotal < promo.minSubtotal) {
    return {
      valid: false,
      code: normalized,
      percentOff: 0,
      amount: 0,
      message: `Minimum order of ${formatUsd(promo.minSubtotal)} required for ${normalized}.`,
    };
  }
  const amount = Math.round(((subtotal * promo.percent) / 100) * 100) / 100;
  return {
    valid: true,
    code: normalized,
    percentOff: promo.percent,
    amount,
    message: `${promo.label} applied (-${formatUsd(amount)})`,
  };
}

export function calculateCartSummary(
  items: CartItem[],
  options: {
    fulfillment?: 'delivery' | 'pickup';
    zoneId?: string;
    discountCode?: string;
  } = {}
): CartSummary {
  const itemCount = items.reduce((sum, item) => sum + Math.max(0, item.quantity), 0);
  const subtotal = items.reduce(
    (sum, item) => sum + Math.max(0, item.unitPrice) * Math.max(0, item.quantity),
    0
  );

  const discount = validateDiscountCode(options.discountCode ?? '', subtotal);
  const discountedSubtotal = Math.max(0, subtotal - discount.amount);

  let deliveryFee = 0;
  if (items.length > 0 && options.fulfillment !== 'pickup') {
    const zone = DELIVERY_ZONES.find((z) => z.id === options.zoneId) ?? DELIVERY_ZONES[0];
    // Free standard delivery over $300
    deliveryFee = discountedSubtotal >= 300 ? 0 : zone.fee;
  }

  return {
    itemCount,
    subtotal,
    discount,
    deliveryFee,
    total: Math.round((discountedSubtotal + deliveryFee) * 100) / 100,
  };
}

export interface CustomCakeEstimateInput {
  sizeId: string;
  shapeId: string;
  flavourId: string;
  icingId: string;
  decorationStyleId: string;
  fulfillment: 'delivery' | 'pickup';
  zoneId?: string;
}

const CUSTOM_SIZE_PRICES: Record<string, number> = {
  'single-6': 45,
  'single-8': 65,
  'single-10': 90,
  'double-10': 155,
  'double-12': 205,
  'triple-tier': 385,
};

const CUSTOM_SHAPE_DELTA: Record<string, number> = {
  round: 0,
  square: 8,
  heart: 12,
  rectangle: 16,
};

const CUSTOM_FLAVOUR_DELTA: Record<string, number> = {
  vanilla: 0,
  marble: 6,
  'red-velvet': 12,
  chocolate: 12,
  'double-delight': 15,
  fruit: 20,
};

const CUSTOM_ICING_DELTA: Record<string, number> = {
  buttercream: 0,
  'whipped-cream': 10,
  fondant: 32,
};

const CUSTOM_DECORATION_DELTA: Record<string, number> = {
  classic: 0,
  'floral-drip': 18,
  'gold-leaf': 26,
  'themed-sculpt': 40,
};

export function calculateCustomCakePrice(input: CustomCakeEstimateInput): {
  basePrice: number;
  deliveryFee: number;
  total: number;
} {
  const base = CUSTOM_SIZE_PRICES[input.sizeId] ?? 65;
  const shape = CUSTOM_SHAPE_DELTA[input.shapeId] ?? 0;
  const flavour = CUSTOM_FLAVOUR_DELTA[input.flavourId] ?? 0;
  const icing = CUSTOM_ICING_DELTA[input.icingId] ?? 0;
  const deco = CUSTOM_DECORATION_DELTA[input.decorationStyleId] ?? 0;
  const basePrice = base + shape + flavour + icing + deco;

  let deliveryFee = 0;
  if (input.fulfillment === 'delivery') {
    const zone = DELIVERY_ZONES.find((z) => z.id === input.zoneId) ?? DELIVERY_ZONES[0];
    deliveryFee = basePrice >= 300 ? 0 : zone.fee;
  }

  return {
    basePrice,
    deliveryFee,
    total: basePrice + deliveryFee,
  };
}

export function generateOrderReference(prefix = 'OBV'): string {
  const num = Math.floor(10000 + Math.random() * 90000);
  return `${prefix}-2026-${num}`;
}

export interface FilterableProduct {
  id: string;
  title: string;
  price: number;
  availableToday: boolean;
  categories: string[];
  occasions: string[];
  description: string;
  featuredRank: number;
}

export type SortOption = 'featured' | 'price-asc' | 'price-desc' | 'title-asc';

export function filterAndSortProducts<T extends FilterableProduct>(
  products: T[],
  filters: {
    category?: string;
    occasion?: string;
    availability?: 'all' | 'today' | 'preorder';
    maxPrice?: number;
    query?: string;
    sort?: SortOption;
  }
): T[] {
  const q = (filters.query ?? '').trim().toLowerCase();
  const filtered = products.filter((p) => {
    if (filters.category && filters.category !== 'all') {
      if (!p.categories.includes(filters.category) && !p.occasions.includes(filters.category)) {
        return false;
      }
    }
    if (filters.occasion && filters.occasion !== 'all') {
      if (!p.occasions.includes(filters.occasion)) {
        return false;
      }
    }
    if (filters.availability === 'today' && !p.availableToday) return false;
    if (filters.availability === 'preorder' && p.availableToday) return false;
    if (filters.maxPrice && p.price > filters.maxPrice) return false;
    if (q) {
      const hay = `${p.title} ${p.description} ${p.categories.join(' ')} ${p.occasions.join(' ')}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const sorted = [...filtered];
  switch (filters.sort) {
    case 'price-asc':
      sorted.sort((a, b) => a.price - b.price);
      break;
    case 'price-desc':
      sorted.sort((a, b) => b.price - a.price);
      break;
    case 'title-asc':
      sorted.sort((a, b) => a.title.localeCompare(b.title));
      break;
    default:
      sorted.sort((a, b) => a.featuredRank - b.featuredRank);
      break;
  }
  return sorted;
}

export const BUSINESS_WHATSAPP_NUMBER = '61430401154';
export const BUSINESS_WHATSAPP_DISPLAY = '+61-430-401-154';

export type BookingOrderStatus =
  | 'Booking Initiated'
  | 'Awaiting Business Confirmation'
  | 'Awaiting Payment'
  | 'Payment Confirmed'
  | 'Order Processing'
  | 'Ready for Pickup'
  | 'Out for Delivery'
  | 'Completed'
  | 'Cancelled';

export const BOOKING_ORDER_STATUSES: BookingOrderStatus[] = [
  'Booking Initiated',
  'Awaiting Business Confirmation',
  'Awaiting Payment',
  'Payment Confirmed',
  'Order Processing',
  'Ready for Pickup',
  'Out for Delivery',
  'Completed',
  'Cancelled',
];

export interface WhatsAppBookingInput {
  orderNumber?: string;
  fullName: string;
  whatsappPhone: string;
  email?: string;
  items: CartItem[];
  specialInstructions?: string;
  fulfillment: 'delivery' | 'pickup';
  deliveryAddress?: string;
  deliveryZoneName?: string;
  pickupLocation?: string;
  preferredDate: string;
  preferredTime: string;
  summary: CartSummary;
}

export function validateWhatsAppBooking(input: {
  fullName: string;
  whatsappPhone: string;
  email?: string;
  fulfillment: 'delivery' | 'pickup';
  deliveryAddress?: string;
  pickupLocation?: string;
  preferredDate: string;
  preferredTime: string;
  itemCount: number;
}): { valid: boolean; errors: Record<string, string> } {
  const errors: Record<string, string> = {};

  if (input.itemCount <= 0) {
    errors.items = 'Please add at least one cake or treat to your bag before booking.';
  }
  if (!input.fullName.trim()) {
    errors.fullName = 'Please enter your full name.';
  }
  const phoneDigits = input.whatsappPhone.replace(/\D/g, '');
  if (!input.whatsappPhone.trim() || phoneDigits.length < 7) {
    errors.whatsappPhone = 'Please enter a valid WhatsApp phone number.';
  }
  if (input.email && input.email.trim()) {
    const emailTrimmed = input.email.trim();
    if (!emailTrimmed.includes('@') || !emailTrimmed.includes('.')) {
      errors.email = 'Please enter a valid email address or leave it blank.';
    }
  }
  if (input.fulfillment === 'delivery' && !(input.deliveryAddress ?? '').trim()) {
    errors.deliveryAddress = 'Please enter your delivery address and landmark.';
  }
  if (input.fulfillment === 'pickup' && !(input.pickupLocation ?? '').trim()) {
    errors.pickupLocation = 'Please select a preferred pickup location.';
  }
  if (!input.preferredDate.trim()) {
    errors.preferredDate = 'Please select a preferred date.';
  }
  if (!input.preferredTime.trim()) {
    errors.preferredTime = 'Please select a preferred time window.';
  }

  return { valid: Object.keys(errors).length === 0, errors };
}

export function formatWhatsAppBookingMessage(input: WhatsAppBookingInput): string {
  const lines: string[] = [
    'NEW ORDER BOOKING',
    ...(input.orderNumber ? [`Booking Ref: ${input.orderNumber}`] : []),
    '',
    'Hello, I would like to place an order.',
    '',
    'CUSTOMER DETAILS',
    `Name: ${input.fullName.trim()}`,
    `Phone: ${input.whatsappPhone.trim()}`,
    `Email: ${input.email?.trim() ? input.email.trim() : 'Not provided'}`,
    '',
    'ORDER DETAILS',
    '',
  ];

  input.items.forEach((item, idx) => {
    lines.push(`${idx + 1}. ${item.title}`);
    if (item.size) lines.push(`   Size: ${item.size}`);
    if (item.flavour) lines.push(`   Flavour: ${item.flavour}`);
    if (item.decoration) lines.push(`   Customisation: ${item.decoration}`);
    if (item.inscription) lines.push(`   Cake Message: "${item.inscription}"`);
    lines.push(`   Quantity: ${item.quantity}`);
    lines.push(`   Price: ${formatUsd(item.unitPrice * item.quantity)}`);
    lines.push('');
  });

  const fulfillmentLabel = input.fulfillment === 'pickup' ? 'Store Pickup' : 'Delivery';
  const locationLine =
    input.fulfillment === 'pickup'
      ? `Pickup Location: ${input.pickupLocation?.trim() || 'Flagship Studio'}`
      : `Delivery Address: ${input.deliveryAddress?.trim() || ''}${
          input.deliveryZoneName ? ` (${input.deliveryZoneName})` : ''
        }`;

  lines.push('ADDITIONAL INFORMATION');
  lines.push(`Special Instructions: ${input.specialInstructions?.trim() || 'None'}`);
  lines.push(`Delivery/Pickup: ${fulfillmentLabel}`);
  lines.push(locationLine);
  lines.push(`Preferred Date: ${input.preferredDate}`);
  lines.push(`Preferred Time: ${input.preferredTime}`);
  lines.push('');
  lines.push('ORDER SUMMARY');
  lines.push(`Subtotal: ${formatUsd(input.summary.subtotal)}`);
  if (input.summary.discount.amount > 0) {
    lines.push(
      `Discount (${input.summary.discount.code}): -${formatUsd(input.summary.discount.amount)}`
    );
  }
  lines.push(
    `Delivery Fee: ${
      input.fulfillment === 'pickup'
        ? 'Free (Store Pickup)'
        : input.summary.deliveryFee === 0
        ? 'Free'
        : formatUsd(input.summary.deliveryFee)
    }`
  );
  lines.push(`TOTAL: ${formatUsd(input.summary.total)}`);
  lines.push('');
  lines.push('Please confirm the availability and provide the next steps for payment.');
  lines.push('');
  lines.push('Thank you.');

  return lines.join('\n');
}

export function buildWhatsAppBookingUrl(
  message: string,
  whatsappNumber = BUSINESS_WHATSAPP_NUMBER
): string {
  const digits = whatsappNumber.replace(/\D/g, '');
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}

