-- 040_stg_production.sql
-- Typed copies of the two production tables, still one row per source row.
-- Nothing is removed here: rows that fail to parse keep NULLs in the typed
-- columns and a note in parse_problem, and DQ01 rejects them in 050.

SET NOCOUNT ON;

-- One integer per lease. A lease is OIL_GAS_CODE + DISTRICT_NO + LEASE_NO
-- (lease numbers are unique only within a district, and oil and gas leases are
-- numbered separately). LEASE_NO is compared as an integer because the RRC
-- tables disagree on zero-padding.
DROP TABLE IF EXISTS stg.lease_key;
CREATE TABLE stg.lease_key (
    lease_id     int IDENTITY(1, 1) NOT NULL CONSTRAINT pk_stg_lease_key PRIMARY KEY,
    oil_gas_code char(1) NOT NULL,
    district_no  char(2) NOT NULL,
    lease_no     int     NOT NULL,
    CONSTRAINT uq_stg_lease_key UNIQUE (oil_gas_code, district_no, lease_no)
);
INSERT stg.lease_key (oil_gas_code, district_no, lease_no)
SELECT oil_gas_code, district_no, lease_no
FROM (
    SELECT LTRIM(RTRIM(OIL_GAS_CODE)) AS oil_gas_code, LTRIM(RTRIM(DISTRICT_NO)) AS district_no,
           TRY_CONVERT(int, LEASE_NO) AS lease_no
    FROM raw.og_county_lease_cycle
    UNION
    SELECT LTRIM(RTRIM(OIL_GAS_CODE)), LTRIM(RTRIM(DISTRICT_NO)), TRY_CONVERT(int, LEASE_NO)
    FROM raw.og_lease_cycle
) AS k
WHERE oil_gas_code IN (N'O', N'G') AND LEN(district_no) = 2 AND lease_no IS NOT NULL
ORDER BY oil_gas_code, district_no, lease_no;
GO

-- County-lease-month rows (the county split).
DROP TABLE IF EXISTS stg.county_lease_month;
SELECT
    r._source_row,
    k.lease_id,
    CAST(NULLIF(LTRIM(RTRIM(r.OIL_GAS_CODE)), N'') AS char(1))     AS oil_gas_code,
    CAST(NULLIF(LTRIM(RTRIM(r.DISTRICT_NO)), N'') AS char(2))      AS district_no,
    TRY_CONVERT(int, r.LEASE_NO)                                   AS lease_no,
    CAST(NULLIF(LTRIM(RTRIM(r.COUNTY_NO)), N'') AS char(3))        AS county_no,
    TRY_CONVERT(date, r.CYCLE_YEAR_MONTH + N'01', 112)             AS cycle_month,
    TRY_CONVERT(int, r.OPERATOR_NO)                                AS operator_no,
    CAST(NULLIF(LTRIM(RTRIM(r.FIELD_NO)), N'') AS varchar(8))      AS field_no,
    CAST(NULLIF(LTRIM(RTRIM(r.PROD_REPORT_FILED_FLAG)), N'') AS char(1)) AS report_filed,
    TRY_CONVERT(bigint, r.CNTY_LSE_OIL_PROD_VOL)                   AS oil_bbl,
    TRY_CONVERT(bigint, r.CNTY_LSE_GAS_PROD_VOL)                   AS gas_mcf,
    TRY_CONVERT(bigint, r.CNTY_LSE_COND_PROD_VOL)                  AS cond_bbl,
    TRY_CONVERT(bigint, r.CNTY_LSE_CSGD_PROD_VOL)                  AS csgd_mcf,
    CAST(LTRIM(RTRIM(r.LEASE_NAME)) AS nvarchar(100))              AS lease_name,
    CAST(LTRIM(RTRIM(r.OPERATOR_NAME)) AS nvarchar(100))           AS operator_name,
    CAST(LTRIM(RTRIM(r.FIELD_NAME)) AS nvarchar(100))              AS field_name,
    CAST(NULLIF(CONCAT_WS(N'; ',
        IIF(r.OIL_GAS_CODE IS NULL OR LTRIM(RTRIM(r.OIL_GAS_CODE)) NOT IN (N'O', N'G'), N'oil/gas code not O or G', NULL),
        IIF(r.DISTRICT_NO IS NULL OR LEN(LTRIM(RTRIM(r.DISTRICT_NO))) <> 2, N'district number missing', NULL),
        IIF(TRY_CONVERT(int, r.LEASE_NO) IS NULL, N'lease number not numeric', NULL),
        IIF(r.COUNTY_NO IS NULL OR LEN(LTRIM(RTRIM(r.COUNTY_NO))) <> 3, N'county number missing', NULL),
        IIF(TRY_CONVERT(date, r.CYCLE_YEAR_MONTH + N'01', 112) IS NULL, N'production month not YYYYMM', NULL),
        IIF(TRY_CONVERT(bigint, r.CNTY_LSE_OIL_PROD_VOL) IS NULL, N'oil volume not a whole number', NULL),
        IIF(TRY_CONVERT(bigint, r.CNTY_LSE_GAS_PROD_VOL) IS NULL, N'gas volume not a whole number', NULL),
        IIF(TRY_CONVERT(bigint, r.CNTY_LSE_COND_PROD_VOL) IS NULL, N'condensate volume not a whole number', NULL),
        IIF(TRY_CONVERT(bigint, r.CNTY_LSE_CSGD_PROD_VOL) IS NULL, N'casinghead gas volume not a whole number', NULL)
    ), N'') AS nvarchar(400))                                      AS parse_problem,
    CAST(NULL AS char(4))                                          AS reject_rule
INTO stg.county_lease_month
FROM raw.og_county_lease_cycle AS r
LEFT JOIN stg.lease_key AS k
    ON  k.oil_gas_code = LTRIM(RTRIM(r.OIL_GAS_CODE))
    AND k.district_no  = LTRIM(RTRIM(r.DISTRICT_NO))
    AND k.lease_no     = TRY_CONVERT(int, r.LEASE_NO);

ALTER TABLE stg.county_lease_month ADD CONSTRAINT pk_stg_county_lease_month PRIMARY KEY (_source_row)
    WITH (DATA_COMPRESSION = PAGE);
CREATE INDEX ix_stg_clm_grain ON stg.county_lease_month (lease_id, county_no, cycle_month)
    INCLUDE (report_filed, reject_rule) WITH (DATA_COMPRESSION = PAGE);
GO

-- Lease-month rows (the lease totals the county split is reconciled against).
DROP TABLE IF EXISTS stg.lease_month;
SELECT
    r._source_row,
    k.lease_id,
    TRY_CONVERT(date, r.CYCLE_YEAR_MONTH + N'01', 112)             AS cycle_month,
    CAST(NULLIF(LTRIM(RTRIM(r.PROD_REPORT_FILED_FLAG)), N'') AS char(1)) AS report_filed,
    TRY_CONVERT(bigint, r.LEASE_OIL_PROD_VOL)                      AS oil_bbl,
    TRY_CONVERT(bigint, r.LEASE_GAS_PROD_VOL)                      AS gas_mcf,
    TRY_CONVERT(bigint, r.LEASE_COND_PROD_VOL)                     AS cond_bbl,
    TRY_CONVERT(bigint, r.LEASE_CSGD_PROD_VOL)                     AS csgd_mcf
INTO stg.lease_month
FROM raw.og_lease_cycle AS r
LEFT JOIN stg.lease_key AS k
    ON  k.oil_gas_code = LTRIM(RTRIM(r.OIL_GAS_CODE))
    AND k.district_no  = LTRIM(RTRIM(r.DISTRICT_NO))
    AND k.lease_no     = TRY_CONVERT(int, r.LEASE_NO);

ALTER TABLE stg.lease_month ADD CONSTRAINT pk_stg_lease_month PRIMARY KEY (_source_row)
    WITH (DATA_COMPRESSION = PAGE);
CREATE INDEX ix_stg_lm_lease_month ON stg.lease_month (lease_id, cycle_month) WITH (DATA_COMPRESSION = PAGE);
GO

EXEC dq.usp_log_count $(RunId), 'stg', 'stg.lease_key';
EXEC dq.usp_log_count $(RunId), 'stg', 'stg.county_lease_month';
EXEC dq.usp_log_count $(RunId), 'stg', 'stg.lease_month';
GO
