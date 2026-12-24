CREATE TABLE IF NOT EXISTS categories (
    id bigint PRIMARY KEY CHECK (id > 0),
    name text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS customers (
    id bigint PRIMARY KEY CHECK (id > 0),
    name text NOT NULL,
    email text NOT NULL,
    city text NOT NULL,
    state text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS products (
    id bigint PRIMARY KEY CHECK (id > 0),
    category_id bigint references categories NOT NULL,
    name text NOT NULL,
    price numeric(12,2) check (price >= 0) NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS orders (
    id bigint PRIMARY KEY CHECK (id > 0),
    customer_id bigint references customers NOT NULL,
    ordered_on date NOT NULL,
    status text check (status in ('Completed','Cancelled','Pending')) NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS order_items (
    id bigint PRIMARY KEY CHECK (id > 0),
    order_id bigint references orders NOT NULL,
    product_id bigint references products NOT NULL,
    quantity integer check (quantity > 0) NOT NULL,
    unit_price numeric(12,2) check (unit_price >= 0) NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS payments (
    id bigint PRIMARY KEY CHECK (id > 0),
    order_id bigint references orders NOT NULL,
    method text check (method in ('UPI','Credit Card','Debit Card','Cash On Delivery','Net Banking')) NOT NULL,
    status text check (status in ('Success','Failed','Pending')) NOT NULL,
    amount numeric(14,2) check (amount >= 0) NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS shipments (
    id bigint PRIMARY KEY CHECK (id > 0),
    order_id bigint references orders NOT NULL,
    promised_on date NOT NULL,
    delivered_on date,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS pipeline_logs (
    run_id uuid PRIMARY KEY,
    started_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    ended_at timestamptz,
    status text NOT NULL CHECK (status IN ('running','success','failed')),
    extracted bigint NOT NULL DEFAULT 0, accepted bigint NOT NULL DEFAULT 0,
    inserted bigint NOT NULL DEFAULT 0, updated bigint NOT NULL DEFAULT 0,
    rejected bigint NOT NULL DEFAULT 0, duplicates bigint NOT NULL DEFAULT 0,
    error text
);
CREATE TABLE IF NOT EXISTS rejected_records (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    run_id uuid NOT NULL REFERENCES pipeline_logs,
    source text NOT NULL, record_number bigint NOT NULL,
    reason text NOT NULL, payload jsonb NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(run_id, source, record_number)
);
