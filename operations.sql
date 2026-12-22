-- Flotza operations. Safe to apply again. No demo records.
BEGIN;
SET LOCAL lock_timeout = '5s';
ALTER TABLE vendors
  ALTER COLUMN business_name DROP NOT NULL,
  ALTER COLUMN business_address DROP NOT NULL,
  ALTER COLUMN pan_card_no DROP NOT NULL,
  ALTER COLUMN pan_card_photo_upload DROP NOT NULL,
  ALTER COLUMN aadhar_front_photo_upload DROP NOT NULL,
  ALTER COLUMN aadhar_back_photo_upload DROP NOT NULL,
  ALTER COLUMN adhar_no DROP NOT NULL;
ALTER TABLE drivers
  ALTER COLUMN address_line_1 DROP NOT NULL,
  ALTER COLUMN state DROP NOT NULL,
  ALTER COLUMN city DROP NOT NULL,
  ALTER COLUMN pin_code DROP NOT NULL,
  ALTER COLUMN current_address_proof DROP NOT NULL,
  ALTER COLUMN current_address DROP NOT NULL,
  ALTER COLUMN vendor_code DROP NOT NULL,
  ALTER COLUMN vendor_name DROP NOT NULL,
  ALTER COLUMN pan_card_no DROP NOT NULL,
  ALTER COLUMN pan_card_photo DROP NOT NULL,
  ALTER COLUMN aadhar_no DROP NOT NULL,
  ALTER COLUMN aadhar_front_photo DROP NOT NULL,
  ALTER COLUMN aadhar_back_photo DROP NOT NULL,
  ALTER COLUMN driving_licence_no DROP NOT NULL,
  ALTER COLUMN driving_licence_photo DROP NOT NULL,
  ALTER COLUMN profile_picture DROP NOT NULL;

ALTER TABLE orders
  ADD COLUMN IF NOT EXISTS service TEXT NOT NULL DEFAULT 'intracity-partload-sdd',
  ADD COLUMN IF NOT EXISTS stage TEXT NOT NULL DEFAULT 'Booked',
  ADD COLUMN IF NOT EXISTS driver_ref UUID REFERENCES drivers(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS booking_source TEXT NOT NULL DEFAULT 'Wallet',
  ADD COLUMN IF NOT EXISTS pickup_label TEXT,
  ADD COLUMN IF NOT EXISTS drop_label TEXT,
  ADD COLUMN IF NOT EXISTS delivered_at TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS orders_assignment ON orders(driver_ref,stage);
CREATE TABLE IF NOT EXISTS delivery_events (
  id BIGSERIAL PRIMARY KEY, order_id TEXT NOT NULL REFERENCES orders(order_id) ON DELETE CASCADE,
  stage TEXT NOT NULL, actor TEXT NOT NULL, note TEXT, created_at TIMESTAMPTZ DEFAULT now()
);
CREATE TABLE IF NOT EXISTS work_records (
  id BIGSERIAL PRIMARY KEY, kind TEXT NOT NULL, owner_id TEXT NOT NULL,
  fields JSONB NOT NULL, status TEXT NOT NULL, revision INT NOT NULL DEFAULT 1,
  archived BOOLEAN NOT NULL DEFAULT false, created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);
CREATE INDEX IF NOT EXISTS work_kind ON work_records(kind,owner_id,updated_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS unique_fleet_plate ON work_records(upper(fields->>'Registration')) WHERE kind='vehicles' AND NOT archived;
CREATE UNIQUE INDEX IF NOT EXISTS invoice_ref ON work_records(upper(fields->>'Invoice')) WHERE kind='invoices' AND NOT archived;
CREATE UNIQUE INDEX IF NOT EXISTS one_rate ON work_records((fields->>'Service')) WHERE kind='rates' AND status='Active' AND NOT archived;
CREATE TABLE IF NOT EXISTS activity_log (
  id BIGSERIAL PRIMARY KEY, actor TEXT NOT NULL, action TEXT NOT NULL,
  resource TEXT NOT NULL, reference TEXT NOT NULL, created_at TIMESTAMPTZ DEFAULT now()
);
ALTER TABLE job_applications ADD COLUMN IF NOT EXISTS stage TEXT DEFAULT 'Received',
  ADD COLUMN IF NOT EXISTS review_note TEXT DEFAULT '';
CREATE TABLE IF NOT EXISTS recovery_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), account_id UUID NOT NULL,
  account_type TEXT NOT NULL CHECK (account_type IN ('customer','vendor','driver','employee')),
  email TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'Pending', digest TEXT UNIQUE,
  requested_at TIMESTAMPTZ DEFAULT now(), expires_at TIMESTAMPTZ,
  UNIQUE(account_type,account_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS active_discount_code ON work_records(upper(fields->>'Code'))
  WHERE kind='coupons' AND status='Active' AND NOT archived;
COMMIT;
