-- PostgreSQL 14+. Run once on an empty database.
BEGIN;
-- Create approle table
CREATE TABLE approle (
    name TEXT PRIMARY KEY
);

-- Insert default role '<role name>'
INSERT INTO approle (name) VALUES ('vendor');
INSERT INTO approle (name) VALUES ('sdddriver');
INSERT INTO approle (name) VALUES ('customer');
INSERT INTO approle (name) VALUES ('staff');
INSERT INTO approle (name) VALUES ('admin'), ('driver'), ('manager'), ('executive');

-- Create customers table (with fixed pan_card_no)
CREATE TABLE customers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    customer_id TEXT UNIQUE NOT NULL,
    app_role TEXT NOT NULL DEFAULT 'customer',
    first_name TEXT NOT NULL,
    last_name TEXT NOT NULL,
    full_name TEXT GENERATED ALWAYS AS (first_name || ' ' || last_name) STORED,
    mobile_number BIGINT NOT NULL,
    alternate_number BIGINT,
    email TEXT NOT NULL,
    company_name TEXT,
    first_line_address TEXT,
    second_line_address TEXT,
    state TEXT,
    city TEXT,
    pin_code BIGINT,
    full_address TEXT GENERATED ALWAYS AS (
        first_line_address || ', ' || 
        second_line_address || ', ' || 
        city || ', ' || 
        state || ' - ' || 
        pin_code::TEXT
    ) STORED,
    gst_no TEXT,
    adhar_no BIGINT,
    adhar_front_photo TEXT,
    adhar_back_photo TEXT,
    pan_card_no TEXT,
    pan_card_photo TEXT,
    profile_picture TEXT,
    wallet_balance BIGINT DEFAULT 0,
    referral_code TEXT UNIQUE NOT NULL DEFAULT (gen_random_uuid()::TEXT),
    reference_code TEXT,
    password TEXT NOT NULL,
    registration_date_time TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    status TEXT NOT NULL DEFAULT 'new registration' CHECK (status IN ('new registration', 'Approved', 'Hold', 'Suspended', 'Black Listed')),
    status_remarks TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT customers_email_unique UNIQUE (email),
    CONSTRAINT customers_mobile_number_unique UNIQUE (mobile_number),
    CONSTRAINT customers_alternate_number_unique UNIQUE (alternate_number),
    CONSTRAINT customers_gst_no_unique UNIQUE (gst_no),
    CONSTRAINT customers_adhar_no_unique UNIQUE (adhar_no),
    CONSTRAINT customers_pan_card_no_unique UNIQUE (pan_card_no),
    CONSTRAINT customers_email_check CHECK (email ~* '^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$'),
    CONSTRAINT customers_mobile_number_check CHECK (mobile_number BETWEEN 1000000000 AND 9999999999),
    CONSTRAINT customers_alternate_number_check CHECK (alternate_number BETWEEN 1000000000 AND 9999999999),
    CONSTRAINT customers_pin_code_check CHECK (pin_code BETWEEN 100000 AND 999999),
    CONSTRAINT customers_gst_no_check CHECK (gst_no ~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$|^$'),
    CONSTRAINT customers_adhar_no_check CHECK (adhar_no IS NULL OR adhar_no BETWEEN 100000000000 AND 999999999999),
    CONSTRAINT customers_pan_card_no_check CHECK (pan_card_no IS NULL OR pan_card_no ~ '^[A-Z]{5}[0-9]{4}[A-Z]{1}$'),
    CONSTRAINT customers_alternate_number_differs CHECK (alternate_number IS DISTINCT FROM mobile_number),
    CONSTRAINT customers_app_role_fkey FOREIGN KEY (app_role) REFERENCES approle(name) ON UPDATE CASCADE ON DELETE RESTRICT
);

-- Create vendors table with app_role as foreign key
CREATE TABLE vendors (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    vendor_id TEXT UNIQUE NOT NULL,
    app_role TEXT NOT NULL DEFAULT 'vendor',
    first_name TEXT NOT NULL,
    last_name TEXT NOT NULL,
    full_name TEXT GENERATED ALWAYS AS (first_name || ' ' || last_name) STORED,
    email TEXT NOT NULL,
    mobile_number BIGINT NOT NULL,
    alternate_no BIGINT,
    password TEXT NOT NULL,
    business_name TEXT NOT NULL,
    business_address TEXT NOT NULL,
    gst_number TEXT,
    gst_upload TEXT,
    pan_card_no TEXT NOT NULL,
    pan_card_photo_upload TEXT NOT NULL,
    aadhar_front_photo_upload TEXT NOT NULL,
    aadhar_back_photo_upload TEXT NOT NULL,
    adhar_no TEXT NOT NULL,
    profile_photo TEXT,
    no_of_drivers INTEGER DEFAULT 0,
    no_of_vehicles INTEGER DEFAULT 0,
    current_pay_outstandings INTEGER DEFAULT 0,
    status TEXT DEFAULT 'New',
    status_remarks TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT vendors_email_unique UNIQUE (email),
    CONSTRAINT vendors_mobile_number_unique UNIQUE (mobile_number),
    CONSTRAINT vendors_alternate_no_unique UNIQUE (alternate_no),
    CONSTRAINT vendors_gst_number_unique UNIQUE (gst_number),
    CONSTRAINT vendors_pan_card_no_unique UNIQUE (pan_card_no),
    CONSTRAINT vendors_adhar_no_unique UNIQUE (adhar_no),
    CONSTRAINT vendors_password_unique UNIQUE (password),
    CONSTRAINT vendors_email_check CHECK (email ~* '^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$'),
    CONSTRAINT vendors_mobile_number_check CHECK (mobile_number BETWEEN 1000000000 AND 9999999999),
    CONSTRAINT vendors_alternate_no_check CHECK (alternate_no IS NULL OR alternate_no BETWEEN 1000000000 AND 9999999999),
    CONSTRAINT vendors_gst_number_check CHECK (gst_number ~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$|^$'),
    CONSTRAINT vendors_pan_card_no_check CHECK (pan_card_no ~ '^[A-Z]{5}[0-9]{4}[A-Z]{1}$'),
    CONSTRAINT vendors_adhar_no_check CHECK (adhar_no ~ '^[0-9]{12}$'),
    CONSTRAINT vendors_alternate_no_differs CHECK (alternate_no IS DISTINCT FROM mobile_number),
    CONSTRAINT vendors_app_role_fkey FOREIGN KEY (app_role) REFERENCES approle(name) ON UPDATE CASCADE ON DELETE RESTRICT
);

-- Create drivers table (new schema)
CREATE TABLE drivers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    driver_id TEXT UNIQUE NOT NULL,
    app_role TEXT NOT NULL DEFAULT 'sdddriver',
    first_name TEXT NOT NULL,
    last_name TEXT NOT NULL,
    full_name TEXT GENERATED ALWAYS AS (first_name || ' ' || last_name) STORED,
    email TEXT NOT NULL,
    mobile_number TEXT NOT NULL,
    alternate_number TEXT,
    password TEXT NOT NULL,
    address_line_1 TEXT NOT NULL,
    address_line_2 TEXT,
    state TEXT NOT NULL,
    city TEXT NOT NULL,
    pin_code TEXT NOT NULL,
    full_address TEXT GENERATED ALWAYS AS (
        address_line_1 || 
        COALESCE(', ' || address_line_2, '') || ', ' || 
        city || ', ' || 
        state || ' - ' || 
        pin_code
    ) STORED,
    current_address_proof TEXT NOT NULL,
    current_address TEXT NOT NULL,
    vendor_code TEXT NOT NULL,
    vendor_name TEXT NOT NULL,
    pan_card_no TEXT NOT NULL,
    pan_card_photo TEXT NOT NULL,
    aadhar_no TEXT NOT NULL,
    aadhar_front_photo TEXT NOT NULL,
    aadhar_back_photo TEXT NOT NULL,
    driving_licence_no TEXT NOT NULL,
    driving_licence_photo TEXT NOT NULL,
    profile_picture TEXT NOT NULL,
    cod_holdings NUMERIC(10,2) DEFAULT 0 CHECK (cod_holdings >= 0),
    chalan_holdings NUMERIC(10,2) DEFAULT 0 CHECK (chalan_holdings >= 0),
    total_deliveries INTEGER DEFAULT 0 CHECK (total_deliveries >= 0),
    customer_ratings NUMERIC(3,1) CHECK (customer_ratings IS NULL OR customer_ratings BETWEEN 1.0 AND 5.0),
    referral_code TEXT UNIQUE NOT NULL DEFAULT (gen_random_uuid()::TEXT),
    reference_code TEXT,
    status TEXT NOT NULL DEFAULT 'New' CHECK (status IN ('New', 'Approved', 'Hold', 'Suspended', 'Blacklisted')),
    status_remark TEXT,
    last_device_used JSONB,
    current_device_using JSONB,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT drivers_email_unique UNIQUE (email),
    CONSTRAINT drivers_mobile_number_unique UNIQUE (mobile_number),
    CONSTRAINT drivers_alternate_number_unique UNIQUE (alternate_number),
    CONSTRAINT drivers_pan_card_no_unique UNIQUE (pan_card_no),
    CONSTRAINT drivers_aadhar_no_unique UNIQUE (aadhar_no),
    CONSTRAINT drivers_driving_licence_no_unique UNIQUE (driving_licence_no),
    CONSTRAINT drivers_email_check CHECK (email ~* '^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$'),
    CONSTRAINT drivers_mobile_number_check CHECK (mobile_number ~ '^[0-9]{10,15}$'),
    CONSTRAINT drivers_alternate_number_check CHECK (alternate_number IS NULL OR alternate_number ~ '^[0-9]{10,15}$'),
    CONSTRAINT drivers_pin_code_check CHECK (pin_code ~ '^[0-9]{6,10}$'),
    CONSTRAINT drivers_pan_card_no_check CHECK (pan_card_no ~ '^[A-Z]{5}[0-9]{4}[A-Z]{1}$'),
    CONSTRAINT drivers_aadhar_no_check CHECK (aadhar_no ~ '^[0-9]{12}$'),
    CONSTRAINT drivers_alternate_number_differs CHECK (alternate_number IS DISTINCT FROM mobile_number),
    CONSTRAINT drivers_app_role_fkey FOREIGN KEY (app_role) REFERENCES approle(name) ON UPDATE CASCADE ON DELETE RESTRICT,
    CONSTRAINT drivers_vendor_code_fkey FOREIGN KEY (vendor_code) REFERENCES vendors(vendor_id) ON UPDATE CASCADE ON DELETE RESTRICT
);

CREATE TABLE employees (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    employee_id TEXT UNIQUE NOT NULL,
    first_name TEXT NOT NULL,
    last_name TEXT NOT NULL,
    full_name TEXT NOT NULL,
    email TEXT NOT NULL,
    mobile_number BIGINT NOT NULL,
    app_roles TEXT NOT NULL,
    designation TEXT NOT NULL CHECK (designation IN ('Sub Super Admin', 'Dep. Head', 'Manager', 'Executive', 'Driver')),
    department TEXT NOT NULL CHECK (department IN ('HR', 'Accounts', 'Operation', 'Sales & Marketing', 'CSD', 'IT.Tech')),
    reporting_manager TEXT,
    aadhar_number TEXT, pan_number TEXT,
    aadhar_front BYTEA, aadhar_back BYTEA, pan_front BYTEA,
    password TEXT NOT NULL CHECK (LENGTH(password) >= 8),
    status TEXT NOT NULL CHECK (status IN ('Active', 'Suspended', 'Terminated')),
    status_remarks TEXT NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT employees_email_unique UNIQUE (email),
    CONSTRAINT employees_mobile_number_unique UNIQUE (mobile_number),
    CONSTRAINT employees_mobile_number_check CHECK (mobile_number BETWEEN 1000000000 AND 9999999999),
    CONSTRAINT employees_email_check CHECK (email ~* '^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$'),
    CONSTRAINT employees_app_roles_fkey FOREIGN KEY (app_roles) REFERENCES approle(name) ON UPDATE CASCADE ON DELETE RESTRICT,
    CONSTRAINT employees_reporting_manager_fkey FOREIGN KEY (reporting_manager) REFERENCES employees(employee_id) ON UPDATE CASCADE ON DELETE SET NULL
);

-- Creating Messages table
CREATE TABLE first_contact (
    message_id TEXT PRIMARY KEY,
    full_name TEXT NOT NULL,
    email TEXT NOT NULL CHECK (email ~* '^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$'),
    phone_number TEXT NOT NULL CHECK (phone_number ~ '^[0-9]{10}$'),
    message TEXT NOT NULL,
    date_time TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    assigned_to TEXT,
    status TEXT NOT NULL DEFAULT 'New Query',
    outcome TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Create place_manager table with enums and constraints
CREATE TABLE place_manager (
    -- Primary Key
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    -- Unique Place ID like KBC1, KBW1 etc
    place_id TEXT UNIQUE NOT NULL,
    connected_hub TEXT,
    search_identifier TEXT,

    -- Company name
    company_name TEXT NOT NULL,

    -- Place Type: Must be either 'Pickup Place' or 'Consignee Place'
    place_type TEXT NOT NULL CHECK (place_type IN ('Pickup Place', 'Consignee Place')),

    -- Address Details
    address_line1 TEXT NOT NULL,
    address_line2 TEXT NOT NULL,

    -- Nearest transport points
    nearest_railway_station TEXT NOT NULL,
    nearest_bus_stop TEXT NOT NULL,
    landmark TEXT NOT NULL,

    -- City and State
    city TEXT NOT NULL,
    state TEXT NOT NULL,

    -- 6-digit Indian Pincode
    pincode INTEGER NOT NULL CHECK (pincode >= 100000 AND pincode <= 999999),

    -- Full Address auto-generated
    full_address TEXT GENERATED ALWAYS AS (address_line1 || ' ' || address_line2) STORED NOT NULL,

    -- Geo Coordinates
    latitude NUMERIC NOT NULL,
    longitude NUMERIC NOT NULL,

    -- Contact Person Details
    contact_person_name TEXT NOT NULL,
    contact_person_mobile BIGINT NOT NULL CHECK (contact_person_mobile::TEXT ~ '^[6-9][0-9]{9}$'),
    alternate_number BIGINT NOT NULL CHECK (alternate_number::TEXT ~ '^[6-9][0-9]{9}$'),

    -- Parking Availability: Must be either 'YES' or 'NO'
    parking_place_availability TEXT NOT NULL CHECK (parking_place_availability IN ('YES', 'NO')),

    -- Timestamps
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,

    -- Customer Info
    place_source TEXT NOT NULL,          -- Customer ID
    place_source_name TEXT NOT NULL,     -- Customer Name (mandatory)

    -- Creator Info
    created_by TEXT NOT NULL,

    -- Status and Remarks
    status TEXT NOT NULL DEFAULT 'New Registration',
    status_remarks TEXT,

    -- GST Number (optional, but format-validated)
    gst_no TEXT CHECK (gst_no ~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$')
);

-- Create trigger function to update updated_at timestamp
CREATE OR REPLACE FUNCTION update_timestamp()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = CURRENT_TIMESTAMP;
    RETURN NEW;
END;
$$ language 'plpgsql';

-- Create triggers for each table
CREATE TRIGGER update_customers_timestamp
    BEFORE UPDATE ON customers
    FOR EACH ROW
    EXECUTE FUNCTION update_timestamp();

CREATE TRIGGER update_drivers_timestamp
    BEFORE UPDATE ON drivers
    FOR EACH ROW
    EXECUTE FUNCTION update_timestamp();

CREATE TRIGGER update_vendors_timestamp
    BEFORE UPDATE ON vendors
    FOR EACH ROW
    EXECUTE FUNCTION update_timestamp();

CREATE TRIGGER update_employees_timestamp
    BEFORE UPDATE ON employees
    FOR EACH ROW
    EXECUTE FUNCTION update_timestamp();

CREATE TRIGGER update_messages_timestamp
    BEFORE UPDATE ON first_contact
    FOR EACH ROW
    EXECUTE FUNCTION update_timestamp();

CREATE TABLE vehicle (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    -- Auto-generated Vehicle ID like KBV1, KBV2...
    vehicle_id TEXT UNIQUE NOT NULL,

    vehicle_registration_no VARCHAR(20) UNIQUE NOT NULL,
    owner_name VARCHAR(50) NOT NULL,
    owner_address TEXT,
    owner_mobile_number VARCHAR(15) NOT NULL CHECK (owner_mobile_number ~ '^[6-9][0-9]{9}$'),

    vehicle_rc_card_upload BYTEA NOT NULL,
    vehicle_registration_date DATE NOT NULL,

    vehicle_brand_manufacturer VARCHAR(30),
    vehicle_type VARCHAR(20) NOT NULL,
    vehicle_model_name VARCHAR(30) NOT NULL,
    vehicle_sub_model_name VARCHAR(30),

    container_size TEXT NOT NULL,

    payload_capacity NUMERIC(10,2) NOT NULL,
    total_volume NUMERIC,
    total_cbm NUMERIC,

    engine_no VARCHAR(50),
    chasis_no VARCHAR(30) NOT NULL,

    passing_upto DATE NOT NULL,
    insurance_upto DATE NOT NULL,
    insurance_copy BYTEA NOT NULL,

    puc_expiry_date DATE NOT NULL,
    puc_certificate_upload BYTEA NOT NULL,

    state TEXT NOT NULL,
    city TEXT NOT NULL,
    hub TEXT,
    vendor TEXT,

    intrasdd_access TEXT NOT NULL CHECK (intrasdd_access IN ('YES', 'NO')),
    intrandd_access TEXT NOT NULL CHECK (intrandd_access IN ('YES', 'NO')),
    intrafull_access TEXT NOT NULL CHECK (intrafull_access IN ('YES', 'NO')),
    intrarental_access TEXT NOT NULL CHECK (intrarental_access IN ('YES', 'NO')),
    interpart_access TEXT NOT NULL CHECK (interpart_access IN ('YES', 'NO')),
    interfull_access TEXT NOT NULL CHECK (interfull_access IN ('YES', 'NO')),
    interbid_access TEXT NOT NULL CHECK (interbid_access IN ('YES', 'NO')),

    status TEXT NOT NULL CHECK (status IN ('Active', 'Inactive', 'Pending', 'Rejected')),
    status_remark TEXT
);

CREATE TABLE wallet_manager (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    -- Unique transaction serial number
    serial_number NUMERIC UNIQUE NOT NULL,

    -- Transaction date in DDMMYY format
    transaction_date DATE NOT NULL,

    -- Transaction time
    transaction_time TIME NOT NULL,

    -- Transaction ID from portal or system
    transaction_id TEXT UNIQUE NOT NULL,

    -- Portal-related info (optional)
    portal_transaction_id TEXT,
    portal_transaction_remarks_1 TEXT,
    portal_transaction_remarks_2 TEXT,

    -- Transaction flow direction: Credit or Debit
    credit_debit TEXT NOT NULL CHECK (credit_debit IN ('credit', 'debit')),

    -- Type of transaction
    transaction_type TEXT NOT NULL CHECK (
        transaction_type IN (
            'Admin Allocated Balance',
            'Admin Deducted Balance',
            'Order Charge', 'Order Refund'
        )
    ),

    -- Amount added or deducted
    amount NUMERIC NOT NULL,

    -- Payment method used (if applicable)
    payment_method TEXT,

    -- Linked customer ID
    customer_id TEXT NOT NULL,

    -- Customer's wallet balance after transaction
    user_wallet_balance NUMERIC NOT NULL,

    -- Additional remarks or reason for the transaction
    remarks TEXT,

    -- Updated central company balance
    central_balance NUMERIC NOT NULL,

    -- Record creation and update timestamps
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Create the dc_manager table with additional JSON columns
CREATE TABLE dc_manager (
    -- Unique UUID for each DC manager (auto-generated)
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    -- Branch ID like KBDC1, KBDC2... (backend will generate and must be unique)
    branch_id TEXT NOT NULL UNIQUE,

    -- Name of the distribution center
    branch_name TEXT NOT NULL,

    -- Nearest railway station name
    nearest_station TEXT NOT NULL,

    -- Nearest bus stop name
    nearest_bus_stop TEXT NOT NULL,

    -- State name (e.g., Karnataka, Maharashtra)
    state TEXT NOT NULL,

    -- City name (e.g., Bengaluru, Mumbai)
    city TEXT NOT NULL,

    -- 6-digit pin code constraint: must be between 100000 and 999999
    pin_code INTEGER NOT NULL CHECK (pin_code >= 100000 AND pin_code <= 999999),

    -- Geographic coordinates of the DC
    latitude DOUBLE PRECISION NOT NULL,
    longitude DOUBLE PRECISION NOT NULL,

    -- lat_long column auto-generated as "latitude,longitude"
    lat_long TEXT NOT NULL GENERATED ALWAYS AS (latitude::TEXT || ',' || longitude::TEXT) STORED,

    -- Full address passed from frontend (like "12, XYZ St, City - 560001")
    full_address TEXT NOT NULL,

    -- Mobile number of the DC branch (must start with 6-9 and be 10 digits)
    mobile_number TEXT NOT NULL CHECK (mobile_number ~ '^[6-9][0-9]{9}$'),

    -- Status of the branch (Active by default)
    status TEXT NOT NULL DEFAULT 'Active'
        CHECK (status IN ('Active', 'Inactive', 'Suspended')),

    -- Optional remarks for branch
    remark TEXT,

    -- New optional JSON fields to store various ranges (geo coordinates etc.)
    -- Pickup area range (optional JSON)
    pick_up_range JSON,

    -- Consignee area range (optional JSON)
    consignee_up_range JSON,

    -- Staff login range (optional JSON)
    staff_login_range JSON,

    -- Driver login range (optional JSON)
    driver_login_range JSON,

    -- Record timestamps (auto-filled)
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- Final table structure
CREATE TABLE public.sdd_fixed_pricing (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  -- Customer Details
  customer_id TEXT NOT NULL,
  customer_name TEXT NOT NULL,

  -- Dimension Info
  dimension_id TEXT NOT NULL UNIQUE,
  dimension_name TEXT NOT NULL,
  length NUMERIC NOT NULL,
  breadth NUMERIC NOT NULL,
  height NUMERIC NOT NULL,
  weight NUMERIC NOT NULL,

  -- Pricing Details
  dimension_charge NUMERIC NOT NULL,
  volumetric_factor NUMERIC NOT NULL,
  chalaan_return_charges NUMERIC NOT NULL,
  express_delivery_percentage NUMERIC NOT NULL,
  gst_percentage NUMERIC NOT NULL,

  -- COD Ranges as JSON and Charges as NUMERIC
  cod_range_1 JSON NULL,
  cod_charge_1 NUMERIC NULL,
  cod_range_2 JSON NULL,
  cod_charge_2 NUMERIC NULL,
  cod_range_3 JSON NULL,
  cod_charge_3 NUMERIC NULL,
  cod_range_4 JSON NULL,
  cod_charge_4 NUMERIC NULL,
  cod_range_5 JSON NULL,
  cod_charge_5 NUMERIC NULL,
  cod_range_6 JSON NULL,
  cod_charge_6 NUMERIC NULL,

  -- Status
  status TEXT NOT NULL DEFAULT 'deactive' CHECK (status IN ('active', 'deactive')),
  status_remarks TEXT,
  created_date_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_date_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE od_limit_manager (
    customer_id TEXT PRIMARY KEY REFERENCES customers(customer_id) ON DELETE CASCADE,
    od_limit NUMERIC NOT NULL DEFAULT 0 CHECK (od_limit >= 0),
    access_given_time TIMESTAMPTZ,
    updated_at TIMESTAMPTZ DEFAULT now()
);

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
