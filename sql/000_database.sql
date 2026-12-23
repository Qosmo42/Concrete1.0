-- 000_database.sql
-- Creates the MineralAnalytics database and its schemas. Safe to re-run.
-- Runs against master; every later script runs inside MineralAnalytics.

IF DB_ID(N'MineralAnalytics') IS NULL
    CREATE DATABASE MineralAnalytics;
GO

-- Rebuildable from source at any time, so no point paying for a full log.
ALTER DATABASE MineralAnalytics SET RECOVERY SIMPLE;
GO

USE MineralAnalytics;
GO

-- raw: the dump exactly as published, every column text, never cleaned
-- stg: typed and keyed, still one row per source row
-- dq : data-quality rules, their results, rejected rows and flags
-- dw : the star schema the Power BI semantic model reads
IF SCHEMA_ID(N'raw') IS NULL EXEC (N'CREATE SCHEMA raw');
IF SCHEMA_ID(N'stg') IS NULL EXEC (N'CREATE SCHEMA stg');
IF SCHEMA_ID(N'dq')  IS NULL EXEC (N'CREATE SCHEMA dq');
IF SCHEMA_ID(N'dw')  IS NULL EXEC (N'CREATE SCHEMA dw');
GO
