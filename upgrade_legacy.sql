-- Only for the original 11-table Flotza schema. Run once on a backup first.
-- A conflicting table or incompatible constraint aborts the whole transaction.
BEGIN;
INSERT INTO approle (name) VALUES ('driver'), ('manager'), ('executive') ON CONFLICT DO NOTHING;
ALTER TABLE customers RENAME COLUMN phone_number TO mobile_number;
ALTER TABLE public.customers
    ALTER COLUMN alternate_number DROP NOT NULL,
    ALTER COLUMN company_name DROP NOT NULL,
    ALTER COLUMN first_line_address DROP NOT NULL,
    ALTER COLUMN second_line_address DROP NOT NULL,
    ALTER COLUMN state DROP NOT NULL,
    ALTER COLUMN city DROP NOT NULL,
    ALTER COLUMN pin_code DROP NOT NULL,
    ALTER COLUMN status_remarks DROP NOT NULL;
ALTER TABLE first_contact ALTER COLUMN message_id DROP DEFAULT;
ALTER TABLE first_contact ALTER COLUMN message_id TYPE TEXT USING message_id::text;
ALTER TABLE vendors ADD COLUMN status TEXT DEFAULT 'New', ADD COLUMN status_remarks TEXT;
ALTER TABLE employees
    ADD COLUMN aadhar_number TEXT, ADD COLUMN pan_number TEXT,
    ADD COLUMN aadhar_front BYTEA, ADD COLUMN aadhar_back BYTEA, ADD COLUMN pan_front BYTEA,
    DROP CONSTRAINT employees_designation_check,
    ADD CONSTRAINT employees_designation_check CHECK (designation IN ('Sub Super Admin', 'Dep. Head', 'Manager', 'Executive', 'Driver'));
ALTER TABLE place_manager ADD COLUMN connected_hub TEXT, ADD COLUMN search_identifier TEXT;
UPDATE place_manager SET search_identifier = concat_ws('-', place_id, company_name, contact_person_name, contact_person_mobile);
ALTER TABLE wallet_manager
    DROP CONSTRAINT wallet_manager_transaction_type_check,
    ADD CONSTRAINT wallet_manager_transaction_type_check CHECK (
        transaction_type IN ('Admin Allocated Balance','Admin Deducted Balance','Order Charge','Order Refund')
    );

CREATE TABLE od_limit_manager (
    customer_id TEXT PRIMARY KEY REFERENCES customers(customer_id) ON DELETE CASCADE,
    od_limit NUMERIC NOT NULL DEFAULT 0 CHECK (od_limit >= 0),
    access_given_time TIMESTAMPTZ,
    updated_at TIMESTAMPTZ DEFAULT now()
);

INSERT INTO od_limit_manager(customer_id) SELECT customer_id FROM customers;

CREATE FUNCTION initialize_customer_limit() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    INSERT INTO od_limit_manager(customer_id) VALUES (NEW.customer_id);
    RETURN NEW;
END;
$$;
CREATE TRIGGER initialize_customer_limit AFTER INSERT ON customers
    FOR EACH ROW EXECUTE FUNCTION initialize_customer_limit();

CREATE TABLE banking_details (
    bank_id SERIAL PRIMARY KEY, upi_id TEXT, qr_code_image TEXT,
    bank_name TEXT, account_name TEXT, account_number TEXT, ifsc_code TEXT,
    primary_status BOOLEAN DEFAULT false, status TEXT, status_remark TEXT,
    created_at TIMESTAMPTZ DEFAULT now(), updated_at TIMESTAMPTZ DEFAULT now()
);
CREATE TABLE manual_recharge_requests (
    request_id TEXT PRIMARY KEY, customer_id TEXT NOT NULL REFERENCES customers(customer_id),
    amount NUMERIC NOT NULL CHECK (amount > 0), screenshot TEXT,
    selected_bank_id INTEGER REFERENCES banking_details(bank_id) ON DELETE SET NULL,
    bank_transaction_id TEXT UNIQUE, status TEXT DEFAULT 'Pending', status_remark TEXT,
    created_at TIMESTAMPTZ DEFAULT now(), updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE commodities (keyword TEXT PRIMARY KEY, added_date DATE DEFAULT CURRENT_DATE);
CREATE TABLE blocked_keyword (keyword TEXT PRIMARY KEY, added_date DATE DEFAULT CURRENT_DATE);
CREATE TABLE time_windows (
    id SERIAL PRIMARY KEY, branch_id TEXT UNIQUE NOT NULL, dc_name TEXT, max_order_time TIME NOT NULL,
    created_at TIMESTAMPTZ DEFAULT now(), updated_at TIMESTAMPTZ DEFAULT now()
);
CREATE TABLE sdd_dynamic_pricing (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(), dynamic_price_id TEXT UNIQUE NOT NULL,
    base_fare_per_kg NUMERIC, volumetric_factor NUMERIC, chalaan_return_charges NUMERIC,
    express_delivery_surcharge_percentage NUMERIC, gst_percentage NUMERIC,
    cod_ranges JSONB, status TEXT, status_remark TEXT,
    created_date_time TIMESTAMPTZ DEFAULT now(), updated_date_time TIMESTAMPTZ DEFAULT now()
);
CREATE TABLE orders (
    order_id TEXT PRIMARY KEY, customer_id TEXT NOT NULL REFERENCES customers(customer_id),
    pickup_place_id TEXT, drop_place_id TEXT, schedule_date DATE, preferred_pickup_time TEXT,
    consignee_closing_time TEXT, pickup_note TEXT, drop_note TEXT, commodity JSONB,
    price_module_type TEXT, express_delivery BOOLEAN, express_charges NUMERIC,
    challan_return BOOLEAN, challan_pic TEXT, challan_return_status TEXT, challan_charges NUMERIC,
    cod_collection BOOLEAN, cod_amount NUMERIC, cod_status TEXT, cod_charges NUMERIC,
    dimensions JSONB, total_units INTEGER, total_gross_weight NUMERIC, total_vol_weight NUMERIC,
    total_volume NUMERIC, chargeable_weight NUMERIC, transportation_charges NUMERIC,
    applied_coupon TEXT, coupon_discount NUMERIC, pre_tax_amount NUMERIC,
    gst_percentage NUMERIC, gst_amount NUMERIC, final_payable NUMERIC NOT NULL CHECK (final_payable >= 0),
    created_at TIMESTAMPTZ DEFAULT now(), updated_at TIMESTAMPTZ DEFAULT now()
);
CREATE INDEX orders_by_customer ON orders(customer_id);

CREATE TABLE job_applications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    job TEXT NOT NULL, full_name TEXT NOT NULL, email TEXT NOT NULL,
    phone_number TEXT NOT NULL, referral_source TEXT NOT NULL,
    resume_name TEXT NOT NULL, resume BYTEA NOT NULL,
    created_at TIMESTAMPTZ DEFAULT now()
);
COMMIT;
