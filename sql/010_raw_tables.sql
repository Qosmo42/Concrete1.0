-- 010_raw_tables.sql
-- Landing tables that mirror the RRC PDQ dump exactly.
--
-- Rules for raw:
--   * Column names and order are the dump's own header, unchanged.
--   * Every dump column is nvarchar. No typing, no trimming, no cleaning here.
--   * Three columns are added: _source_row (the line number in the original
--     dump member, header = line 1, written by scripts/ingest/filter_dump.py),
--     _source_file and _loaded_at.
--   * Each table is loaded through a view that exposes only _source_row and the
--     dump columns, so BULK INSERT fills the other two from their defaults.
-- Dropped and recreated on every build: raw is always a fresh copy of the files.

DROP VIEW IF EXISTS raw.v_load_gp_county, raw.v_load_gp_district, raw.v_load_gp_date_range_cycle,
    raw.v_load_og_operator_dw, raw.v_load_og_regulatory_lease_dw, raw.v_load_og_county_lease_cycle,
    raw.v_load_og_lease_cycle, raw.v_load_puf_county;
DROP TABLE IF EXISTS raw.gp_county, raw.gp_district, raw.gp_date_range_cycle, raw.og_operator_dw,
    raw.og_regulatory_lease_dw, raw.og_county_lease_cycle, raw.og_lease_cycle, raw.malformed_line,
    raw.puf_county;
GO

CREATE TABLE raw.gp_county (
    _source_row bigint NOT NULL,
    COUNTY_NO nvarchar(10), COUNTY_FIPS_CODE nvarchar(10), COUNTY_NAME nvarchar(100),
    DISTRICT_NO nvarchar(10), DISTRICT_NAME nvarchar(10), ON_SHORE_FLAG nvarchar(10),
    ONSHORE_ASSC_CNTY_FLAG nvarchar(10),
    _source_file nvarchar(200) NOT NULL DEFAULT N'PDQ_DSV.zip/GP_COUNTY_DATA_TABLE.dsv',
    _loaded_at datetime2(0) NOT NULL DEFAULT SYSUTCDATETIME()
);

CREATE TABLE raw.gp_district (
    _source_row bigint NOT NULL,
    DISTRICT_NO nvarchar(10), DISTRICT_NAME nvarchar(10), OFFICE_PHONE_NO nvarchar(20),
    OFFICE_LOCATION nvarchar(100),
    _source_file nvarchar(200) NOT NULL DEFAULT N'PDQ_DSV.zip/GP_DISTRICT_DATA_TABLE.dsv',
    _loaded_at datetime2(0) NOT NULL DEFAULT SYSUTCDATETIME()
);

CREATE TABLE raw.gp_date_range_cycle (
    _source_row bigint NOT NULL,
    OLDEST_PROD_CYCLE_YEAR_MONTH nvarchar(10), NEWEST_PROD_CYCLE_YEAR_MONTH nvarchar(10),
    NEWEST_SCHED_CYCLE_YEAR_MONTH nvarchar(10), GAS_EXTRACT_DATE nvarchar(20),
    OIL_EXTRACT_DATE nvarchar(20),
    _source_file nvarchar(200) NOT NULL DEFAULT N'PDQ_DSV.zip/GP_DATE_RANGE_CYCLE_DATA_TABLE.dsv',
    _loaded_at datetime2(0) NOT NULL DEFAULT SYSUTCDATETIME()
);

CREATE TABLE raw.og_operator_dw (
    _source_row bigint NOT NULL,
    OPERATOR_NO nvarchar(10), OPERATOR_NAME nvarchar(100), P5_STATUS_CODE nvarchar(10),
    P5_LAST_FILED_DT nvarchar(20), OPERATOR_TAX_CERT_FLAG nvarchar(10), OPERATOR_SB639_FLAG nvarchar(10),
    FA_OPTION_CODE nvarchar(10), RECORD_STATUS_CODE nvarchar(10), EFILE_STATUS_CODE nvarchar(10),
    EFILE_EFFECTIVE_DT nvarchar(20), CREATE_BY nvarchar(100), CREATE_DT nvarchar(20),
    MODIFY_BY nvarchar(100), MODIFY_DT nvarchar(20),
    _source_file nvarchar(200) NOT NULL DEFAULT N'PDQ_DSV.zip/OG_OPERATOR_DW_DATA_TABLE.dsv',
    _loaded_at datetime2(0) NOT NULL DEFAULT SYSUTCDATETIME()
);

CREATE TABLE raw.og_regulatory_lease_dw (
    _source_row bigint NOT NULL,
    OIL_GAS_CODE nvarchar(10), DISTRICT_NO nvarchar(10), LEASE_NO nvarchar(20), DISTRICT_NAME nvarchar(10),
    LEASE_NAME nvarchar(100), OPERATOR_NO nvarchar(10), OPERATOR_NAME nvarchar(100), FIELD_NO nvarchar(20),
    FIELD_NAME nvarchar(100), WELL_NO nvarchar(20), LEASE_OFF_SCHED_FLAG nvarchar(10),
    LEASE_SEVERANCE_FLAG nvarchar(10),
    _source_file nvarchar(200) NOT NULL DEFAULT N'PDQ_DSV.zip/OG_REGULATORY_LEASE_DW_DATA_TABLE.dsv',
    _loaded_at datetime2(0) NOT NULL DEFAULT SYSUTCDATETIME()
);

CREATE TABLE raw.og_county_lease_cycle (
    _source_row bigint NOT NULL,
    OIL_GAS_CODE nvarchar(10), DISTRICT_NO nvarchar(10), LEASE_NO nvarchar(20), CYCLE_YEAR nvarchar(10),
    CYCLE_MONTH nvarchar(10), COUNTY_NO nvarchar(10), OPERATOR_NO nvarchar(10), FIELD_NO nvarchar(20),
    CYCLE_YEAR_MONTH nvarchar(10), FIELD_TYPE nvarchar(10), GAS_WELL_NO nvarchar(20),
    PROD_REPORT_FILED_FLAG nvarchar(10),
    CNTY_LSE_OIL_PROD_VOL nvarchar(20), CNTY_LSE_OIL_ALLOW nvarchar(20), CNTY_LSE_OIL_ENDING_BAL nvarchar(20),
    CNTY_LSE_GAS_PROD_VOL nvarchar(20), CNTY_LSE_GAS_ALLOW nvarchar(20), CNTY_LSE_GAS_LIFT_INJ_VOL nvarchar(20),
    CNTY_LSE_COND_PROD_VOL nvarchar(20), CNTY_LSE_COND_LIMIT nvarchar(20), CNTY_LSE_COND_ENDING_BAL nvarchar(20),
    CNTY_LSE_CSGD_PROD_VOL nvarchar(20), CNTY_LSE_CSGD_LIMIT nvarchar(20), CNTY_LSE_CSGD_GAS_LIFT nvarchar(20),
    CNTY_LSE_OIL_TOT_DISP nvarchar(20), CNTY_LSE_GAS_TOT_DISP nvarchar(20), CNTY_LSE_COND_TOT_DISP nvarchar(20),
    CNTY_LSE_CSGD_TOT_DISP nvarchar(20), DISTRICT_NAME nvarchar(10), LEASE_NAME nvarchar(100),
    OPERATOR_NAME nvarchar(100), FIELD_NAME nvarchar(100), COUNTY_NAME nvarchar(100),
    _source_file nvarchar(200) NOT NULL DEFAULT N'PDQ_DSV.zip/OG_COUNTY_LEASE_CYCLE_DATA_TABLE.dsv',
    _loaded_at datetime2(0) NOT NULL DEFAULT SYSUTCDATETIME()
) WITH (DATA_COMPRESSION = PAGE);

CREATE TABLE raw.og_lease_cycle (
    _source_row bigint NOT NULL,
    OIL_GAS_CODE nvarchar(10), DISTRICT_NO nvarchar(10), LEASE_NO nvarchar(20), CYCLE_YEAR nvarchar(10),
    CYCLE_MONTH nvarchar(10), CYCLE_YEAR_MONTH nvarchar(10), LEASE_NO_DISTRICT_NO nvarchar(20),
    OPERATOR_NO nvarchar(10), FIELD_NO nvarchar(20), FIELD_TYPE nvarchar(10), GAS_WELL_NO nvarchar(20),
    PROD_REPORT_FILED_FLAG nvarchar(10),
    LEASE_OIL_PROD_VOL nvarchar(20), LEASE_OIL_ALLOW nvarchar(20), LEASE_OIL_ENDING_BAL nvarchar(20),
    LEASE_GAS_PROD_VOL nvarchar(20), LEASE_GAS_ALLOW nvarchar(20), LEASE_GAS_LIFT_INJ_VOL nvarchar(20),
    LEASE_COND_PROD_VOL nvarchar(20), LEASE_COND_LIMIT nvarchar(20), LEASE_COND_ENDING_BAL nvarchar(20),
    LEASE_CSGD_PROD_VOL nvarchar(20), LEASE_CSGD_LIMIT nvarchar(20), LEASE_CSGD_GAS_LIFT nvarchar(20),
    LEASE_OIL_TOT_DISP nvarchar(20), LEASE_GAS_TOT_DISP nvarchar(20), LEASE_COND_TOT_DISP nvarchar(20),
    LEASE_CSGD_TOT_DISP nvarchar(20), DISTRICT_NAME nvarchar(10), LEASE_NAME nvarchar(100),
    OPERATOR_NAME nvarchar(100), FIELD_NAME nvarchar(100),
    _source_file nvarchar(200) NOT NULL DEFAULT N'PDQ_DSV.zip/OG_LEASE_CYCLE_DATA_TABLE.dsv',
    _loaded_at datetime2(0) NOT NULL DEFAULT SYSUTCDATETIME()
) WITH (DATA_COMPRESSION = PAGE);

-- Lines whose field count did not match the header. The filter script set them
-- aside rather than let them shift columns in a bulk load; DQ01 rejects them.
CREATE TABLE raw.malformed_line (
    source_table nvarchar(100) NOT NULL,
    _source_row bigint NOT NULL,
    field_count int NOT NULL,
    expected_field_count int NOT NULL,
    line_text nvarchar(max) NOT NULL,
    _loaded_at datetime2(0) NOT NULL DEFAULT SYSUTCDATETIME()
);

-- Not from the dump: the county scope from University Lands (config/puf_counties.csv).
CREATE TABLE raw.puf_county (
    source_name nvarchar(100), rrc_county_name nvarchar(100), puf_acres nvarchar(20),
    _source_file nvarchar(200) NOT NULL DEFAULT N'config/puf_counties.csv',
    _loaded_at datetime2(0) NOT NULL DEFAULT SYSUTCDATETIME()
);
GO

CREATE VIEW raw.v_load_gp_county AS
    SELECT _source_row, COUNTY_NO, COUNTY_FIPS_CODE, COUNTY_NAME, DISTRICT_NO, DISTRICT_NAME, ON_SHORE_FLAG,
           ONSHORE_ASSC_CNTY_FLAG FROM raw.gp_county;
GO
CREATE VIEW raw.v_load_gp_district AS
    SELECT _source_row, DISTRICT_NO, DISTRICT_NAME, OFFICE_PHONE_NO, OFFICE_LOCATION FROM raw.gp_district;
GO
CREATE VIEW raw.v_load_gp_date_range_cycle AS
    SELECT _source_row, OLDEST_PROD_CYCLE_YEAR_MONTH, NEWEST_PROD_CYCLE_YEAR_MONTH, NEWEST_SCHED_CYCLE_YEAR_MONTH,
           GAS_EXTRACT_DATE, OIL_EXTRACT_DATE FROM raw.gp_date_range_cycle;
GO
CREATE VIEW raw.v_load_og_operator_dw AS
    SELECT _source_row, OPERATOR_NO, OPERATOR_NAME, P5_STATUS_CODE, P5_LAST_FILED_DT, OPERATOR_TAX_CERT_FLAG,
           OPERATOR_SB639_FLAG, FA_OPTION_CODE, RECORD_STATUS_CODE, EFILE_STATUS_CODE, EFILE_EFFECTIVE_DT,
           CREATE_BY, CREATE_DT, MODIFY_BY, MODIFY_DT FROM raw.og_operator_dw;
GO
CREATE VIEW raw.v_load_og_regulatory_lease_dw AS
    SELECT _source_row, OIL_GAS_CODE, DISTRICT_NO, LEASE_NO, DISTRICT_NAME, LEASE_NAME, OPERATOR_NO, OPERATOR_NAME,
           FIELD_NO, FIELD_NAME, WELL_NO, LEASE_OFF_SCHED_FLAG, LEASE_SEVERANCE_FLAG FROM raw.og_regulatory_lease_dw;
GO
CREATE VIEW raw.v_load_og_county_lease_cycle AS
    SELECT _source_row, OIL_GAS_CODE, DISTRICT_NO, LEASE_NO, CYCLE_YEAR, CYCLE_MONTH, COUNTY_NO, OPERATOR_NO,
           FIELD_NO, CYCLE_YEAR_MONTH, FIELD_TYPE, GAS_WELL_NO, PROD_REPORT_FILED_FLAG, CNTY_LSE_OIL_PROD_VOL,
           CNTY_LSE_OIL_ALLOW, CNTY_LSE_OIL_ENDING_BAL, CNTY_LSE_GAS_PROD_VOL, CNTY_LSE_GAS_ALLOW,
           CNTY_LSE_GAS_LIFT_INJ_VOL, CNTY_LSE_COND_PROD_VOL, CNTY_LSE_COND_LIMIT, CNTY_LSE_COND_ENDING_BAL,
           CNTY_LSE_CSGD_PROD_VOL, CNTY_LSE_CSGD_LIMIT, CNTY_LSE_CSGD_GAS_LIFT, CNTY_LSE_OIL_TOT_DISP,
           CNTY_LSE_GAS_TOT_DISP, CNTY_LSE_COND_TOT_DISP, CNTY_LSE_CSGD_TOT_DISP, DISTRICT_NAME, LEASE_NAME,
           OPERATOR_NAME, FIELD_NAME, COUNTY_NAME FROM raw.og_county_lease_cycle;
GO
CREATE VIEW raw.v_load_og_lease_cycle AS
    SELECT _source_row, OIL_GAS_CODE, DISTRICT_NO, LEASE_NO, CYCLE_YEAR, CYCLE_MONTH, CYCLE_YEAR_MONTH,
           LEASE_NO_DISTRICT_NO, OPERATOR_NO, FIELD_NO, FIELD_TYPE, GAS_WELL_NO, PROD_REPORT_FILED_FLAG,
           LEASE_OIL_PROD_VOL, LEASE_OIL_ALLOW, LEASE_OIL_ENDING_BAL, LEASE_GAS_PROD_VOL, LEASE_GAS_ALLOW,
           LEASE_GAS_LIFT_INJ_VOL, LEASE_COND_PROD_VOL, LEASE_COND_LIMIT, LEASE_COND_ENDING_BAL,
           LEASE_CSGD_PROD_VOL, LEASE_CSGD_LIMIT, LEASE_CSGD_GAS_LIFT, LEASE_OIL_TOT_DISP, LEASE_GAS_TOT_DISP,
           LEASE_COND_TOT_DISP, LEASE_CSGD_TOT_DISP, DISTRICT_NAME, LEASE_NAME, OPERATOR_NAME, FIELD_NAME
    FROM raw.og_lease_cycle;
GO
CREATE VIEW raw.v_load_puf_county AS
    SELECT source_name, rrc_county_name, puf_acres FROM raw.puf_county;
GO
