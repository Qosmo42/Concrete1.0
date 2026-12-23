-- 020_raw_load.sql
-- Bulk loads the filtered dump files (data/filtered/, written by
-- scripts/ingest/filter_dump.py) into raw. Variables substituted by the runner:
--   $(DataDir)   absolute path of data/filtered
--   $(ConfigDir) absolute path of config
--   $(RunId)     dq.run_log.run_id of this build
-- Files are '}'-delimited, LF-terminated, header on line 1, no quoting, code
-- page 1252 (the filter script confirmed every line is plain ASCII).

SET NOCOUNT ON;

BULK INSERT raw.v_load_gp_county FROM '$(DataDir)\GP_COUNTY.dsv'
    WITH (FIELDTERMINATOR = '}', ROWTERMINATOR = '0x0a', FIRSTROW = 2, CODEPAGE = '1252', TABLOCK, MAXERRORS = 0);
BULK INSERT raw.v_load_gp_district FROM '$(DataDir)\GP_DISTRICT.dsv'
    WITH (FIELDTERMINATOR = '}', ROWTERMINATOR = '0x0a', FIRSTROW = 2, CODEPAGE = '1252', TABLOCK, MAXERRORS = 0);
BULK INSERT raw.v_load_gp_date_range_cycle FROM '$(DataDir)\GP_DATE_RANGE_CYCLE.dsv'
    WITH (FIELDTERMINATOR = '}', ROWTERMINATOR = '0x0a', FIRSTROW = 2, CODEPAGE = '1252', TABLOCK, MAXERRORS = 0);
BULK INSERT raw.v_load_og_operator_dw FROM '$(DataDir)\OG_OPERATOR_DW.dsv'
    WITH (FIELDTERMINATOR = '}', ROWTERMINATOR = '0x0a', FIRSTROW = 2, CODEPAGE = '1252', TABLOCK, MAXERRORS = 0);
BULK INSERT raw.v_load_og_regulatory_lease_dw FROM '$(DataDir)\OG_REGULATORY_LEASE_DW.dsv'
    WITH (FIELDTERMINATOR = '}', ROWTERMINATOR = '0x0a', FIRSTROW = 2, CODEPAGE = '1252', TABLOCK, MAXERRORS = 0);
BULK INSERT raw.v_load_og_county_lease_cycle FROM '$(DataDir)\OG_COUNTY_LEASE_CYCLE.dsv'
    WITH (FIELDTERMINATOR = '}', ROWTERMINATOR = '0x0a', FIRSTROW = 2, CODEPAGE = '1252', TABLOCK,
          BATCHSIZE = 1000000, MAXERRORS = 0);
BULK INSERT raw.v_load_og_lease_cycle FROM '$(DataDir)\OG_LEASE_CYCLE.dsv'
    WITH (FIELDTERMINATOR = '}', ROWTERMINATOR = '0x0a', FIRSTROW = 2, CODEPAGE = '1252', TABLOCK,
          BATCHSIZE = 1000000, MAXERRORS = 0);
BULK INSERT raw.v_load_puf_county FROM '$(ConfigDir)\puf_counties.csv'
    WITH (FORMAT = 'CSV', FIRSTROW = 2, CODEPAGE = '65001', ROWTERMINATOR = '0x0a', TABLOCK, MAXERRORS = 0);
GO

-- Malformed lines (data/filtered/*.malformed.json) are inserted into
-- raw.malformed_line by build_warehouse.py just before this script runs.
-- (OPENROWSET(BULK) could not open them under the same login that BULK INSERT
-- uses; the files are small, so the runner loads them instead.)

-- Index the two large tables on their source line number: dq.rejects pulls the
-- original raw row back out by it. Also applies page compression to the load.
CREATE UNIQUE CLUSTERED INDEX cx_raw_og_county_lease_cycle ON raw.og_county_lease_cycle (_source_row)
    WITH (DATA_COMPRESSION = PAGE);
CREATE UNIQUE CLUSTERED INDEX cx_raw_og_lease_cycle ON raw.og_lease_cycle (_source_row)
    WITH (DATA_COMPRESSION = PAGE);
GO

EXEC dq.usp_log_count $(RunId), 'raw', 'raw.gp_county';
EXEC dq.usp_log_count $(RunId), 'raw', 'raw.gp_district';
EXEC dq.usp_log_count $(RunId), 'raw', 'raw.gp_date_range_cycle';
EXEC dq.usp_log_count $(RunId), 'raw', 'raw.og_operator_dw';
EXEC dq.usp_log_count $(RunId), 'raw', 'raw.og_regulatory_lease_dw';
EXEC dq.usp_log_count $(RunId), 'raw', 'raw.og_county_lease_cycle';
EXEC dq.usp_log_count $(RunId), 'raw', 'raw.og_lease_cycle';
EXEC dq.usp_log_count $(RunId), 'raw', 'raw.malformed_line';
EXEC dq.usp_log_count $(RunId), 'raw', 'raw.puf_county';
GO
