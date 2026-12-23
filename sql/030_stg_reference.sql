-- 030_stg_reference.sql
-- Typed, trimmed copies of the RRC reference tables, plus the county scope.

SET NOCOUNT ON;
GO

-- Title-case helper for display names ("EL PASO" -> "El Paso").
CREATE OR ALTER FUNCTION stg.fn_title_case (@s nvarchar(200))
RETURNS nvarchar(200)
WITH SCHEMABINDING
AS
BEGIN
    RETURN (
        SELECT STRING_AGG(UPPER(LEFT(w.value, 1)) + LOWER(SUBSTRING(w.value, 2, 200)), N' ')
               WITHIN GROUP (ORDER BY w.ordinal)
        FROM STRING_SPLIT(LTRIM(RTRIM(@s)), N' ', 1) AS w
        WHERE w.value <> N''
    );
END;
GO

-- RRC districts. DISTRICT_NO is the stored 01-14 code; DISTRICT_NAME is the
-- label people use (7B, 7C, 8A ...). tests/ checks this against the manual.
DROP TABLE IF EXISTS stg.district;
SELECT
    CAST(LTRIM(RTRIM(DISTRICT_NO)) AS char(2))      AS district_no,
    CAST(LTRIM(RTRIM(DISTRICT_NAME)) AS varchar(2)) AS district_code,
    LTRIM(RTRIM(OFFICE_LOCATION))                    AS office_location,
    _source_row
INTO stg.district
FROM raw.gp_district;
GO
ALTER TABLE stg.district ALTER COLUMN district_no char(2) NOT NULL;
GO
ALTER TABLE stg.district ADD CONSTRAINT pk_stg_district PRIMARY KEY (district_no);
GO

-- Counties, with the University Lands scope joined on. A county is in scope
-- when its RRC onshore name matches a row in config/puf_counties.csv.
DROP TABLE IF EXISTS stg.county;
SELECT
    CAST(LTRIM(RTRIM(c.COUNTY_NO)) AS char(3))          AS county_no,
    LTRIM(RTRIM(c.COUNTY_FIPS_CODE))                     AS county_fips3,
    UPPER(LTRIM(RTRIM(c.COUNTY_NAME)))                   AS county_name,
    stg.fn_title_case(c.COUNTY_NAME)                     AS county_name_display,
    CAST(LTRIM(RTRIM(c.DISTRICT_NO)) AS char(2))         AS district_no,
    LTRIM(RTRIM(c.DISTRICT_NAME))                        AS district_code,
    CAST(IIF(c.ON_SHORE_FLAG = N'Y', 1, 0) AS bit)       AS is_onshore,
    CAST(IIF(p.rrc_county_name IS NULL, 0, 1) AS bit)    AS is_puf_county,
    TRY_CONVERT(int, REPLACE(p.puf_acres, NCHAR(13), N'')) AS puf_acres,  -- tolerate a CRLF checkout
    p.source_name                                        AS puf_source_name,
    c._source_row
INTO stg.county
FROM raw.gp_county AS c
LEFT JOIN raw.puf_county AS p
    ON UPPER(LTRIM(RTRIM(p.rrc_county_name))) = UPPER(LTRIM(RTRIM(c.COUNTY_NAME)))
   AND c.ON_SHORE_FLAG = N'Y';
GO
ALTER TABLE stg.county ALTER COLUMN county_no char(3) NOT NULL;
GO
ALTER TABLE stg.county ADD CONSTRAINT pk_stg_county PRIMARY KEY (county_no);
GO

-- The RRC P-5 organization register: the authoritative current operator name.
DROP TABLE IF EXISTS stg.operator_register;
SELECT
    TRY_CONVERT(int, OPERATOR_NO)   AS operator_no,
    LTRIM(RTRIM(OPERATOR_NAME))     AS operator_name,
    LTRIM(RTRIM(P5_STATUS_CODE))    AS p5_status_code,
    _source_row
INTO stg.operator_register
FROM raw.og_operator_dw
WHERE TRY_CONVERT(int, OPERATOR_NO) IS NOT NULL;
GO

-- Regulatory lease register, one row per lease key (the source has one row per
-- well on gas leases). LEASE_NO is parsed to int because it is zero-padded in
-- some tables and not in others.
DROP TABLE IF EXISTS stg.regulatory_lease;
SELECT
    CAST(LTRIM(RTRIM(OIL_GAS_CODE)) AS char(1)) AS oil_gas_code,
    CAST(LTRIM(RTRIM(DISTRICT_NO)) AS char(2))  AS district_no,
    TRY_CONVERT(int, LEASE_NO)                  AS lease_no,
    MAX(LTRIM(RTRIM(LEASE_NAME)))               AS lease_name,
    MAX(LTRIM(RTRIM(FIELD_NAME)))               AS field_name,
    COUNT_BIG(*)                                AS register_rows
INTO stg.regulatory_lease
FROM raw.og_regulatory_lease_dw
WHERE TRY_CONVERT(int, LEASE_NO) IS NOT NULL
GROUP BY LTRIM(RTRIM(OIL_GAS_CODE)), LTRIM(RTRIM(DISTRICT_NO)), TRY_CONVERT(int, LEASE_NO);
CREATE UNIQUE CLUSTERED INDEX ux_stg_regulatory_lease ON stg.regulatory_lease (oil_gas_code, district_no, lease_no);
GO

-- Data currency, from the dump itself.
DROP TABLE IF EXISTS stg.date_range;
SELECT
    TRY_CONVERT(date, OLDEST_PROD_CYCLE_YEAR_MONTH + N'01', 112)  AS oldest_production_month,
    TRY_CONVERT(date, NEWEST_PROD_CYCLE_YEAR_MONTH + N'01', 112)  AS newest_production_month,
    TRY_CONVERT(date, NEWEST_SCHED_CYCLE_YEAR_MONTH + N'01', 112) AS newest_schedule_month,
    TRY_CONVERT(date, REPLACE(OIL_EXTRACT_DATE, N'-', N' '), 6)  AS extract_date  -- 14-NOV-26
INTO stg.date_range
FROM raw.gp_date_range_cycle;
GO

EXEC dq.usp_log_count $(RunId), 'stg', 'stg.district';
EXEC dq.usp_log_count $(RunId), 'stg', 'stg.county';
EXEC dq.usp_log_count $(RunId), 'stg', 'stg.operator_register';
EXEC dq.usp_log_count $(RunId), 'stg', 'stg.regulatory_lease';
GO
