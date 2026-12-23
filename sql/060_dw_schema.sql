-- 060_dw_schema.sql
-- The star schema the Power BI semantic model reads.
-- Dropped and rebuilt on every build (facts first, because of foreign keys).

DROP TABLE IF EXISTS dw.fact_production_monthly, dw.fact_completeness_monthly;
DROP TABLE IF EXISTS dw.dim_date, dw.dim_county, dw.dim_operator, dw.dim_lease, dw.dim_product;
GO

-- Calendar at day grain, so Power BI accepts it as the model's date table (a
-- marked date table must have contiguous dates). Facts join on the first day of
-- the production month.
-- Texas state fiscal year: September 1 to August 31, named for the calendar year
-- in which it ends (FY2027 = 2026-09-01 to 2027-08-31). Source: see docs/DATA-DICTIONARY.md.
CREATE TABLE dw.dim_date (
    date_key          int         NOT NULL CONSTRAINT pk_dim_date PRIMARY KEY,  -- yyyymmdd
    [date]            date        NOT NULL CONSTRAINT uq_dim_date_date UNIQUE,
    [year]            smallint    NOT NULL,
    month_no          tinyint     NOT NULL,
    month_name        varchar(9)  NOT NULL,
    month_short       char(3)     NOT NULL,
    year_month        char(7)     NOT NULL,   -- 2026-09
    month_start       date        NOT NULL,
    quarter_no        tinyint     NOT NULL,
    fiscal_year       smallint    NOT NULL,
    fiscal_year_label char(6)     NOT NULL,   -- FY2027
    fiscal_month_no   tinyint     NOT NULL,   -- September = 1
    fiscal_quarter_no tinyint     NOT NULL,
    month_index       int         NOT NULL    -- months since 1993-01, for month arithmetic
);

CREATE TABLE dw.dim_county (
    county_key          smallint      NOT NULL CONSTRAINT pk_dim_county PRIMARY KEY,  -- RRC county number
    county_no           char(3)       NOT NULL CONSTRAINT uq_dim_county_no UNIQUE,
    county_name         nvarchar(100) NOT NULL,
    county_fips         char(5)       NULL,     -- 48 + county code
    district_code       varchar(4)    NULL,
    is_puf_county       bit           NOT NULL,
    puf_acres           int           NULL,
    scope_label         varchar(20)   NOT NULL  -- 'PUF county' | 'Other county'
);

CREATE TABLE dw.dim_operator (
    operator_key        int           NOT NULL CONSTRAINT pk_dim_operator PRIMARY KEY,  -- RRC operator number; -1 = unknown
    operator_no         char(6)       NOT NULL,
    operator_name       nvarchar(100) NOT NULL,  -- canonical name (DQ04)
    name_variants       int           NOT NULL,
    name_source         varchar(20)   NOT NULL,  -- p5_register | latest_report | unknown
    p5_status_code      varchar(4)    NULL
);

CREATE TABLE dw.dim_lease (
    lease_key           int           NOT NULL CONSTRAINT pk_dim_lease PRIMARY KEY,
    oil_gas_code        char(1)       NOT NULL,
    lease_type          varchar(10)   NOT NULL,  -- Oil lease | Gas well
    district_no         char(2)       NOT NULL,
    district_code       varchar(4)    NOT NULL,  -- RRC label, e.g. 7C
    lease_no            int           NOT NULL,
    lease_id            varchar(20)   NOT NULL,  -- O-7C-12345, unique
    lease_name          nvarchar(100) NOT NULL,  -- most recent name reported
    field_name          nvarchar(100) NULL,      -- most recent field reported
    primary_county_key  smallint      NOT NULL,  -- county with the largest share of its BOE
    primary_county_name nvarchar(100) NOT NULL,
    first_month         date          NOT NULL,
    last_month          date          NOT NULL,
    on_lease_register   bit           NOT NULL,  -- DQ09
    CONSTRAINT uq_dim_lease_natural UNIQUE (oil_gas_code, district_no, lease_no),
    CONSTRAINT uq_dim_lease_id UNIQUE (lease_id)
);

CREATE TABLE dw.dim_product (
    product_key   tinyint       NOT NULL CONSTRAINT pk_dim_product PRIMARY KEY,
    product_code  varchar(4)    NOT NULL CONSTRAINT uq_dim_product_code UNIQUE,
    product_name  varchar(30)   NOT NULL,
    product_group varchar(10)   NOT NULL,   -- Liquids | Gas
    unit          varchar(3)    NOT NULL,   -- BBL | MCF
    units_per_boe tinyint       NOT NULL,   -- 1 BBL = 1 BOE; 6 MCF = 1 BOE
    sort_order    tinyint       NOT NULL
);

-- GRAIN: one row per lease per county per product per month.
-- The plan stated "one row per lease per product per month". The RRC splits a
-- lease's production across the counties its wells are in (an estimate, per the
-- PDQ manual), and county is this project's scope dimension, so county is part
-- of the grain. Summing over counties gives the lease-level figure.
-- Not in this table: rows rejected by DQ01/02/03/05 (see dq.rejects) and
-- unfiled reports with zero volume, which are missing reports rather than
-- reported zeros (they are counted in fact_completeness_monthly instead).
CREATE TABLE dw.fact_production_monthly (
    date_key      int      NOT NULL CONSTRAINT fk_fpm_date     REFERENCES dw.dim_date (date_key),
    lease_key     int      NOT NULL CONSTRAINT fk_fpm_lease    REFERENCES dw.dim_lease (lease_key),
    county_key    smallint NOT NULL CONSTRAINT fk_fpm_county   REFERENCES dw.dim_county (county_key),
    product_key   tinyint  NOT NULL CONSTRAINT fk_fpm_product  REFERENCES dw.dim_product (product_key),
    operator_key  int      NOT NULL CONSTRAINT fk_fpm_operator REFERENCES dw.dim_operator (operator_key),
    volume        bigint   NOT NULL,   -- BBL or MCF, per dim_product.unit
    report_filed  bit      NOT NULL,
    spike_flag    bit      NOT NULL,   -- DQ07; the volume is kept
    _source_row   bigint   NOT NULL,   -- line in OG_COUNTY_LEASE_CYCLE_DATA_TABLE.dsv
    CONSTRAINT pk_fact_production_monthly PRIMARY KEY CLUSTERED (lease_key, county_key, product_key, date_key)
        WITH (DATA_COMPRESSION = PAGE)
);

-- GRAIN: one row per county per month. How many lease-county series were
-- expected to report (the month falls between the series' first and last
-- report), and how many did, did not file, or have no row at all (DQ06).
CREATE TABLE dw.fact_completeness_monthly (
    date_key         int      NOT NULL CONSTRAINT fk_fcm_date   REFERENCES dw.dim_date (date_key),
    county_key       smallint NOT NULL CONSTRAINT fk_fcm_county REFERENCES dw.dim_county (county_key),
    series_expected  int      NOT NULL,
    series_reported  int      NOT NULL,
    series_unfiled   int      NOT NULL,
    series_gap       int      NOT NULL,
    CONSTRAINT pk_fact_completeness_monthly PRIMARY KEY CLUSTERED (county_key, date_key)
);
GO
