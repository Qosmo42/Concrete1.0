-- 005_dq_framework.sql
-- Data-quality bookkeeping. These tables are created once and kept across
-- builds, so the history of every run survives a warehouse rebuild. Rejected
-- rows and flags are kept for the latest run only (they are reproducible).
--
-- Principle: nothing is ever deleted silently. A row that fails a "reject" rule
-- is copied to dq.rejects with its rule, its natural key, a reason, and the full
-- raw row as JSON, before it is excluded from the warehouse.

IF OBJECT_ID(N'dq.run_log') IS NULL
CREATE TABLE dq.run_log (
    run_id            int IDENTITY(1, 1) NOT NULL CONSTRAINT pk_dq_run_log PRIMARY KEY,
    started_at        datetime2(0) NOT NULL CONSTRAINT df_dq_run_log_started DEFAULT SYSUTCDATETIME(),
    finished_at       datetime2(0) NULL,
    status            varchar(20)  NOT NULL CONSTRAINT df_dq_run_log_status DEFAULT 'running',
    git_commit        varchar(40)  NULL,
    source_zip_sha256 char(64)     NULL,
    notes             nvarchar(400) NULL
);

IF OBJECT_ID(N'dq.load_log') IS NULL
CREATE TABLE dq.load_log (
    run_id      int          NOT NULL,
    logged_at   datetime2(0) NOT NULL CONSTRAINT df_dq_load_log DEFAULT SYSUTCDATETIME(),
    stage       varchar(10)  NOT NULL,      -- raw | stg | dq | dw
    object_name sysname      NOT NULL,
    row_count   bigint       NOT NULL,
    note        nvarchar(400) NULL
);

IF OBJECT_ID(N'dq.[rule]') IS NULL
CREATE TABLE dq.[rule] (
    rule_id     char(4)       NOT NULL CONSTRAINT pk_dq_rule PRIMARY KEY,
    name        nvarchar(100) NOT NULL,
    description nvarchar(1000) NOT NULL,
    action      varchar(12)   NOT NULL CONSTRAINT ck_dq_rule_action CHECK (action IN ('reject', 'flag', 'canonicalize')),
    checked_at  nvarchar(200) NOT NULL      -- the grain a "row" means for this rule
);

IF OBJECT_ID(N'dq.rule_result') IS NULL
CREATE TABLE dq.rule_result (
    run_id       int     NOT NULL,
    rule_id      char(4) NOT NULL,
    rows_checked bigint  NOT NULL,
    rows_failed  bigint  NOT NULL,
    detail       nvarchar(1000) NULL,
    CONSTRAINT pk_dq_rule_result PRIMARY KEY (run_id, rule_id)
);

IF OBJECT_ID(N'dq.rejects') IS NULL
CREATE TABLE dq.rejects (
    run_id       int           NOT NULL,
    rule_id      char(4)       NOT NULL,
    source_table sysname       NOT NULL,
    _source_row  bigint        NOT NULL,
    natural_key  nvarchar(200) NULL,
    reason       nvarchar(400) NOT NULL,
    payload      nvarchar(max) NULL         -- the raw row, as JSON
);

IF OBJECT_ID(N'dq.flag') IS NULL
CREATE TABLE dq.flag (
    run_id       int           NOT NULL,
    rule_id      char(4)       NOT NULL,
    natural_key  nvarchar(200) NOT NULL,
    cycle_month  date          NULL,
    product_code varchar(4)    NULL,
    detail       nvarchar(400) NULL
);

IF OBJECT_ID(N'dq.operator_name_map') IS NULL
CREATE TABLE dq.operator_name_map (
    run_id         int           NOT NULL,
    operator_no    int           NOT NULL,
    name_variant   nvarchar(100) NOT NULL,
    canonical_name nvarchar(100) NOT NULL,
    canonical_from varchar(20)   NOT NULL,  -- p5_register | latest_report
    source_rows    bigint        NOT NULL,
    first_month    date          NOT NULL,
    last_month     date          NOT NULL
);
GO

CREATE OR ALTER PROCEDURE dq.usp_log_count
    @run_id int, @stage varchar(10), @object_name sysname, @note nvarchar(400) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @n bigint, @sql nvarchar(max) =
        N'SELECT @n = COUNT_BIG(*) FROM ' + QUOTENAME(PARSENAME(@object_name, 2)) + N'.' + QUOTENAME(PARSENAME(@object_name, 1));
    EXEC sys.sp_executesql @sql, N'@n bigint OUTPUT', @n = @n OUTPUT;
    INSERT dq.load_log (run_id, stage, object_name, row_count, note) VALUES (@run_id, @stage, @object_name, @n, @note);
END;
GO

-- Rule definitions live here, in code, so the table always matches the rules
-- that actually run. Thresholds named in a description are the ones used.
MERGE dq.[rule] AS t
USING (VALUES
 ('DQ01', N'Malformed record or key', N'A source line whose field count does not match the header, or a row whose key fields (oil/gas code O or G, district, lease number, county number, production month YYYYMM) are missing or cannot be parsed, or whose volume fields are not whole numbers. The row is rejected.', 'reject', N'one county-lease-month source row'),
 ('DQ02', N'Duplicate lease-county-month', N'More than one source row for the same lease (oil/gas code + district + lease number), county and month. The row with the lowest source line number is kept; the others are rejected. The reason records whether the duplicate''s volumes were identical or conflicting.', 'reject', N'one county-lease-month source row'),
 ('DQ03', N'Negative volume', N'A produced volume below zero for one product. Only that product row is rejected; the lease''s other product in the same month is kept.', 'reject', N'one lease-county-product-month row'),
 ('DQ04', N'Operator name variants', N'One RRC operator number reported under more than one spelling of the operator name. All rows are kept and the name is canonicalized: to the name on the RRC P-5 organization register (OG_OPERATOR_DW) when the operator number is on it, otherwise to the name on the operator''s most recent report.', 'canonicalize', N'one operator number'),
 ('DQ05', N'Unresolvable county or district', N'A county number that is not in the RRC county table (GP_COUNTY) or a district number that is not in the RRC district table (GP_DISTRICT). The row is rejected.', 'reject', N'one county-lease-month source row'),
 ('DQ06', N'Month gap or unfiled report', N'A month between a lease''s first and last report in a county for which there is no source row (gap), or a row whose production report was not filed (PROD_REPORT_FILED_FLAG = N). Only months up to RRC''s newest production month count: the dump''s rows for later schedule months are slots for reports not yet due. Flag only: a gap is never filled and never treated as zero, because a missing report and a reported zero are different facts.', 'flag', N'one lease-county-month'),
 ('DQ07', N'Implausible spike', N'A filed monthly volume more than 10 times the median of the same lease, county and product''s previous 12 filed reports with volume above zero (which can span more than 12 calendar months), and only when at least 6 such reports exist. Computed in Python with pandas (scripts/pipeline/dq07_spikes.py), because T-SQL has no windowed median. Flag only: the volume is kept.', 'flag', N'one lease-county-product-month row'),
 ('DQ08', N'County split does not reconcile', N'For one lease and month (through RRC''s newest production month), the sum of its county-split volumes (OG_COUNTY_LEASE_CYCLE, all counties) differs from the lease total (OG_LEASE_CYCLE) for at least one product by more than 1 unit, a month missing from one table counting as zero volume there; or the lease total appears more than once. Lease-months present in one table only with zero volume agree and are counted separately in the detail. Flag only. RRC describes the county split as an estimate, so the lease total is the reference.', 'flag', N'one lease-month'),
 ('DQ09', N'Lease not on regulatory register', N'A lease that is not on the RRC regulatory lease table (OG_REGULATORY_LEASE_DW). Flag only: leases that are no longer on the schedule still have real production history.', 'flag', N'one lease')
) AS s (rule_id, name, description, action, checked_at)
ON t.rule_id = s.rule_id
WHEN MATCHED THEN UPDATE SET name = s.name, description = s.description, action = s.action, checked_at = s.checked_at
WHEN NOT MATCHED THEN INSERT (rule_id, name, description, action, checked_at)
    VALUES (s.rule_id, s.name, s.description, s.action, s.checked_at)
WHEN NOT MATCHED BY SOURCE THEN DELETE;
GO
