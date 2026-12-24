ALTER TABLE "Sale"
  ADD COLUMN "checkoutRequestId" TEXT,
  ADD COLUMN "checkoutRequestHash" TEXT;

CREATE UNIQUE INDEX "Sale_checkoutRequestId_key" ON "Sale"("checkoutRequestId");

ALTER TABLE "Sale"
  ADD CONSTRAINT "Sale_checkout_request_pair" CHECK (
    ("checkoutRequestId" IS NULL AND "checkoutRequestHash" IS NULL)
    OR ("checkoutRequestId" IS NOT NULL AND "checkoutRequestHash" IS NOT NULL)
  );

ALTER TABLE "Sale"
  DROP CONSTRAINT "Sale_percentage_discount_range",
  ADD CONSTRAINT "Sale_percentage_discount_range" CHECK (
    "discountType" <> 'PERCENTAGE' OR "discountValue" <= 10000
  ),
  ADD CONSTRAINT "Sale_discount_not_above_subtotal" CHECK (
    "discountMinor" <= "subtotalMinor"
  ),
  ADD CONSTRAINT "Sale_total_matches_discount" CHECK (
    "totalMinor" = "subtotalMinor" - "discountMinor"
  );

ALTER TABLE "Sale"
  ALTER COLUMN "createdAt" TYPE TIMESTAMPTZ(3)
  USING "createdAt" AT TIME ZONE 'UTC';

CREATE TABLE "InvoiceSequence" (
  "dateKey" VARCHAR(8) NOT NULL,
  "lastNumber" INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "InvoiceSequence_pkey" PRIMARY KEY ("dateKey"),
  CONSTRAINT "InvoiceSequence_dateKey_format" CHECK ("dateKey" ~ '^[0-9]{8}$'),
  CONSTRAINT "InvoiceSequence_lastNumber_nonnegative" CHECK ("lastNumber" >= 0)
);
