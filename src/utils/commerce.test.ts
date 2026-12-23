import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatUsd,
  validateDiscountCode,
  calculateCartSummary,
  calculateCustomCakePrice,
  filterAndSortProducts,
  validateWhatsAppBooking,
  formatWhatsAppBookingMessage,
  buildWhatsAppBookingUrl,
  BUSINESS_WHATSAPP_NUMBER,
  type CartItem,
} from './commerce';

test('formatUsd formats USD amounts cleanly with comma separators', () => {
  assert.equal(formatUsd(48), '$48');
  assert.equal(formatUsd(1250), '$1,250');
  assert.equal(formatUsd(48.5), '$48.50');
  assert.equal(formatUsd(0), '$0');
});

test('validateDiscountCode handles valid, invalid, and minimum threshold codes in USD', () => {
  const valid = validateDiscountCode('villa10', 100);
  assert.equal(valid.valid, true);
  assert.equal(valid.amount, 10);

  const belowMin = validateDiscountCode('FIRSTORDER', 30);
  assert.equal(belowMin.valid, false);
  assert.match(belowMin.message, /Minimum order/);

  const invalid = validateDiscountCode('UNKNOWN', 100);
  assert.equal(invalid.valid, false);
});

test('calculateCartSummary computes USD subtotal, discount, delivery fee, and free delivery threshold', () => {
  const items: CartItem[] = [
    {
      id: 'line-1',
      productId: 'marble-cake',
      handle: 'marble-cake',
      title: 'Marble Cake',
      image: '/img.jpg',
      size: 'Single 10"',
      flavour: 'Marble',
      unitPrice: 50,
      quantity: 2,
    },
  ];
  const deliverySummary = calculateCartSummary(items, {
    fulfillment: 'delivery',
    zoneId: 'ikeja-mainland',
    discountCode: 'VILLA10',
  });
  assert.equal(deliverySummary.itemCount, 2);
  assert.equal(deliverySummary.subtotal, 100);
  assert.equal(deliverySummary.discount.amount, 10);
  assert.equal(deliverySummary.deliveryFee, 8);
  assert.equal(deliverySummary.total, 98);

  const pickupSummary = calculateCartSummary(items, { fulfillment: 'pickup' });
  assert.equal(pickupSummary.deliveryFee, 0);
  assert.equal(pickupSummary.total, 100);

  const freeDeliveryItems: CartItem[] = [{ ...items[0], unitPrice: 320, quantity: 1 }];
  const freeSummary = calculateCartSummary(freeDeliveryItems, {
    fulfillment: 'delivery',
    zoneId: 'vi-ikoyi-lekki1',
  });
  assert.equal(freeSummary.deliveryFee, 0);
});

test('calculateCustomCakePrice accurately sums USD size, shape, flavour, icing, decoration, and delivery', () => {
  const res = calculateCustomCakePrice({
    sizeId: 'double-10',
    shapeId: 'heart',
    flavourId: 'red-velvet',
    icingId: 'fondant',
    decorationStyleId: 'gold-leaf',
    fulfillment: 'delivery',
    zoneId: 'ikeja-mainland',
  });
  // 155 + 12 + 12 + 32 + 26 = 237 + 8 delivery = 245
  assert.equal(res.basePrice, 237);
  assert.equal(res.deliveryFee, 8);
  assert.equal(res.total, 245);
});

test('filterAndSortProducts filters by category, availability, query and sorts by price', () => {
  const sample = [
    {
      id: '1',
      title: 'Marble Cake',
      price: 48,
      availableToday: true,
      categories: ['buttercream-cakes'],
      occasions: ['birthday'],
      description: 'Marble buttercream',
      featuredRank: 1,
    },
    {
      id: '2',
      title: 'Wedding Tier',
      price: 220,
      availableToday: false,
      categories: ['fondant-cakes'],
      occasions: ['wedding'],
      description: 'Three tier luxury',
      featuredRank: 2,
    },
    {
      id: '3',
      title: 'Banana Loaves',
      price: 16,
      availableToday: true,
      categories: ['loaf-cakes'],
      occasions: ['special-occasions'],
      description: 'Freshly baked banana loaf',
      featuredRank: 3,
    },
  ];

  const todayOnly = filterAndSortProducts(sample, {
    availability: 'today',
    sort: 'price-asc',
  });
  assert.equal(todayOnly.length, 2);
  assert.equal(todayOnly[0].id, '3');

  const queryMatch = filterAndSortProducts(sample, { query: 'wedding' });
  assert.equal(queryMatch.length, 1);
  assert.equal(queryMatch[0].id, '2');
});

test('validateWhatsAppBooking validates required fields, optional email, and cart count', () => {
  const invalid = validateWhatsAppBooking({
    fullName: '',
    whatsappPhone: '123',
    email: 'bad-email',
    fulfillment: 'delivery',
    deliveryAddress: '',
    preferredDate: '',
    preferredTime: '',
    itemCount: 0,
  });
  assert.equal(invalid.valid, false);
  assert.ok(invalid.errors.items);
  assert.ok(invalid.errors.fullName);
  assert.ok(invalid.errors.whatsappPhone);
  assert.ok(invalid.errors.email);
  assert.ok(invalid.errors.deliveryAddress);
  assert.ok(invalid.errors.preferredDate);

  const validWithoutEmail = validateWhatsAppBooking({
    fullName: 'Amaka Okafor',
    whatsappPhone: '+61-430-401-154',
    email: '',
    fulfillment: 'pickup',
    pickupLocation: 'OneBakeVilla Studio — Everleigh Estate Greenbank, Australia',
    preferredDate: '2026-12-20',
    preferredTime: '2:00 PM – 4:00 PM',
    itemCount: 1,
  });
  assert.equal(validWithoutEmail.valid, true);
  assert.deepEqual(validWithoutEmail.errors, {});
});

test('formatWhatsAppBookingMessage and buildWhatsAppBookingUrl build accurate encoded WhatsApp links', () => {
  const items: CartItem[] = [
    {
      id: 'c1',
      productId: 'marble-cake',
      handle: 'marble-cake',
      title: 'Marble Cake',
      image: '/marble.jpg',
      size: 'Single 10"',
      flavour: 'Marble',
      decoration: 'Gold Drip',
      inscription: 'Happy Birthday!',
      unitPrice: 48,
      quantity: 2,
    },
  ];
  const summary = calculateCartSummary(items, { fulfillment: 'delivery', zoneId: 'ikeja-mainland' });
  const msg = formatWhatsAppBookingMessage({
    orderNumber: 'OBV-2026-99100',
    fullName: 'Amaka Okafor',
    whatsappPhone: '+61 430 401 154',
    items,
    specialInstructions: 'Ring the gate bell twice',
    fulfillment: 'delivery',
    deliveryAddress: '14 Admiralty Way',
    deliveryZoneName: 'Everleigh Estate & Greenbank',
    preferredDate: '2026-12-20',
    preferredTime: '2:00 PM – 4:00 PM',
    summary,
  });

  assert.match(msg, /^NEW ORDER BOOKING/);
  assert.match(msg, /Booking Ref: OBV-2026-99100/);
  assert.match(msg, /1\. Marble Cake/);
  assert.match(msg, /Size: Single 10"/);
  assert.match(msg, /Flavour: Marble/);
  assert.match(msg, /Customisation: Gold Drip/);
  assert.match(msg, /Cake Message: "Happy Birthday!"/);
  assert.match(msg, /Quantity: 2/);
  assert.match(msg, /Price: \$96/);
  assert.match(msg, /Special Instructions: Ring the gate bell twice/);
  assert.match(msg, /Subtotal: \$96/);
  assert.match(msg, /Delivery Fee: \$8/);
  assert.match(msg, /TOTAL: \$104/);
  assert.match(msg, /Please confirm the availability and provide the next steps for payment\./);

  const url = buildWhatsAppBookingUrl(msg);
  assert.ok(url.startsWith(`https://wa.me/${BUSINESS_WHATSAPP_NUMBER}?text=`));
  assert.equal(decodeURIComponent(url.split('?text=')[1]), msg);
});

