import test from "node:test";
import assert from "node:assert/strict";
import {
  buildMonthGrid,
  calculateDays,
  calculatePriceBreakdown,
  computeRailGeometry,
  computeWipeState,
  easeInOutCubic,
  formatCurrency,
  formatGuestsLabel,
  formatShortDate,
  generateBookingRef,
  isBetweenDates,
  isSameDay,
  matchesPriceTier,
  parseDateInputValue,
} from "./booking";

test("easeInOutCubic handles boundaries and midpoint", () => {
  assert.equal(easeInOutCubic(0), 0);
  assert.equal(easeInOutCubic(0.5), 0.5);
  assert.equal(easeInOutCubic(1), 1);
  assert.equal(easeInOutCubic(-0.5), 0);
  assert.equal(easeInOutCubic(1.5), 1);
});

test("buildMonthGrid creates Monday-first full week rows for Dec 2026", () => {
  const cells = buildMonthGrid(2026, 11); // December 2026 starts on Tuesday
  assert.equal(cells.length % 7, 0);
  assert.equal(cells[0].inCurrentMonth, false);
  assert.equal(cells[0].day, 30);
  assert.equal(cells[1].inCurrentMonth, true);
  assert.equal(cells[1].day, 1);
  assert.equal(cells.filter((c) => c.inCurrentMonth).length, 31);
});

test("date comparison and range formatting work accurately", () => {
  const d1 = new Date(2026, 11, 22);
  const d2 = new Date(2026, 11, 25);
  const d3 = new Date(2026, 11, 27);

  assert.equal(isSameDay(d1, new Date(2026, 11, 22)), true);
  assert.equal(isSameDay(d1, d2), false);
  assert.equal(isBetweenDates(d2, d1, d3), true);
  assert.equal(isBetweenDates(d1, d1, d3), false);
  assert.equal(formatShortDate(d1), "Dec 22");
  assert.equal(formatShortDate(null), "Add date");
  assert.equal(calculateDays(d1, d3), 5);
  assert.equal(isSameDay(parseDateInputValue("2026-12-22"), d1), true);
});

test("formatGuestsLabel handles singular, plural, and empty", () => {
  assert.equal(formatGuestsLabel(0, 0), "Add guests");
  assert.equal(formatGuestsLabel(1, 0), "1 guest");
  assert.equal(formatGuestsLabel(2, 1), "3 guests");
});

test("formatCurrency uses Indian grouping for INR and US grouping for USD", () => {
  assert.equal(formatCurrency(1300, "INR"), "₹1,09,200");
  assert.equal(formatCurrency(70, "INR"), "₹5,880");
  assert.equal(formatCurrency(1300, "USD"), "$1,300");
  assert.equal(formatCurrency(70, "USD"), "$70");
});

test("calculatePriceBreakdown applies long-stay discount, promo code, cleaning fee, and 12% GST", () => {
  const shortStay = calculatePriceBreakdown(100, 2);
  assert.equal(shortStay.baseSubtotalUsd, 200);
  assert.equal(shortStay.longStayDiscountUsd, 0);
  assert.equal(shortStay.promoDiscountUsd, 0);
  assert.equal(shortStay.cleaningFeeUsd, 30);
  assert.equal(shortStay.taxUsd, Math.round(230 * 0.12));
  assert.equal(shortStay.totalUsd, 230 + Math.round(230 * 0.12));

  const longPromo = calculatePriceBreakdown(1000, 5, "bangkok10");
  assert.equal(longPromo.baseSubtotalUsd, 5000);
  assert.equal(longPromo.longStayDiscountUsd, 400); // 8% off 5000
  assert.equal(longPromo.promoDiscountUsd, 460); // 10% off 4600
  const expectedTaxable = 5000 - 400 - 460 + 30;
  assert.equal(longPromo.taxUsd, Math.round(expectedTaxable * 0.12));
  assert.equal(longPromo.totalUsd, expectedTaxable + Math.round(expectedTaxable * 0.12));
});

test("matchesPriceTier classifies INR tiers accurately", () => {
  // $70 = ₹5,880 (budget), $170 = ₹14,280 (budget), $1200 = ₹1,00,800 (luxury)
  assert.equal(matchesPriceTier(70, "budget"), true);
  assert.equal(matchesPriceTier(170, "budget"), true);
  assert.equal(matchesPriceTier(1200, "luxury"), true);
  assert.equal(matchesPriceTier(500, "mid"), true); // ₹42,000
  assert.equal(matchesPriceTier(500, "all"), true);
});

test("generateBookingRef formats deterministic reference IDs", () => {
  assert.equal(generateBookingRef("riverside-teak-villa", 1234), "MTG-RIV-2234");
});

test("computeWipeState tracks right-to-left stops, mist peak, and scale interpolation", () => {
  const start = computeWipeState(0);
  assert.equal(start.transparentStopPct, 0);
  assert.equal(start.opaqueStopPct, -35);
  assert.equal(start.mistOpacity, 0);
  assert.equal(start.incomingScale, 1.12);
  assert.equal(start.outgoingScale, 1.04);

  const mid = computeWipeState(0.5);
  assert.ok(mid.mistOpacity > 0.9);
  assert.ok(mid.incomingScale < 1.12 && mid.incomingScale > 1.04);

  const end = computeWipeState(1);
  assert.equal(end.opaqueStopPct, 100);
  assert.equal(end.transparentStopPct, 135);
  assert.ok(end.mistOpacity < 0.0001);
  assert.equal(end.incomingScale, 1.04);
  assert.equal(end.outgoingScale, 1.09);
});

test("computeRailGeometry computes clamped sizes and centered concentric rings", () => {
  const rail = computeRailGeometry(1440, 900, 2);
  assert.equal(rail.items.length, 3);
  assert.equal(rail.items[2].active, true);
  assert.equal(rail.items[0].active, false);
  assert.ok(rail.activeSize >= 96 && rail.activeSize <= 190);
  assert.ok(rail.inactiveSize >= 46 && rail.inactiveSize <= 92);
  assert.ok(rail.outerRingRadius > rail.innerRingRadius);
  assert.ok(rail.connectorLeft > rail.captionRightEdge);
});
