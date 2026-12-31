"""Design constants taken from the simulation model (Tables 3.7, 3.8, 3.15 and 3.16)."""

from __future__ import annotations

KiB = 1024
MiB = 1024 * KiB
GiB = 1024 * MiB

# ---- 3.3.3 chunking parameters -------------------------------------------------
CHUNK_MIN = 1 * MiB
CHUNK_AVG = 4 * MiB
CHUNK_MAX = 16 * MiB
ZSTD_LEVEL = 3
NONCE_BYTES = 12  # random 96-bit nonce for AES-256-GCM
UPLOAD_RETRIES = 3  # 3.3.2: retry up to three times then alert
MULTIPART_THRESHOLD = 8 * MiB
MULTIPART_PART_SIZE = 8 * MiB

# ---- regions (data residency inside India) ------------------------------------
PRIMARY_REGION = "ap-south-1"  # Mumbai
DR_REGION = "ap-south-2"  # Hyderabad
PRIMARY_BUCKET = "dr-backup-primary"
DR_BUCKET = "dr-backup-replica"

# ---- 3.3.4 storage classes and lifecycle (Table 3.7) ---------------------------
STANDARD = "STANDARD"
STANDARD_IA = "STANDARD_IA"
GLACIER_IR = "GLACIER_IR"
GLACIER = "GLACIER"  # Glacier Flexible Retrieval
DEEP_ARCHIVE = "DEEP_ARCHIVE"
ARCHIVAL_CLASSES = {GLACIER, DEEP_ARCHIVE}
STORAGE_CLASSES = [STANDARD, STANDARD_IA, GLACIER_IR, GLACIER, DEEP_ARCHIVE]

LIFECYCLE_TRANSITIONS = [
    (30, STANDARD_IA),
    (90, GLACIER),
    (365, DEEP_ARCHIVE),
]
EXPIRATION_DAYS = 2555  # 7 years
NONCURRENT_EXPIRATION_DAYS = 90
GOVERNANCE_RETENTION_DAYS = 30
ARCHIVE_PREFIX = "archive/"
CHUNK_PREFIX = "chunks/"
MANIFEST_PREFIX = "manifests/"
CATALOG_PREFIX = "catalog/"
LOG_PREFIX = "logs/"

REPLICATION_RTC_MINUTES = 15

# ---- Table 3.12: retrieval delay and total restore time for 10 GB -------------
RETRIEVAL_DELAY_SECONDS = {
    STANDARD: 0,
    STANDARD_IA: 0,
    GLACIER_IR: 0,
    GLACIER: 4 * 3600,  # standard retrieval 3-5 h
    DEEP_ARCHIVE: 12 * 3600,
}
GLACIER_EXPEDITED_SECONDS = 3 * 60

# ---- 3.3.5 DR health check -----------------------------------------------------
HEALTH_CHECK_INTERVAL_S = 30
HEALTH_CHECK_FAILURE_THRESHOLD = 3  # -> about 90 s detection

# ---- Table 3.8 recovery tiers ---------------------------------------------------
TIERS = {
    1: dict(
        name="Web app and database",
        frequency_min=30,
        rpo_min=60,
        rto_min=30,
        strategy="pilot_light",
    ),
    2: dict(
        name="File servers, user data",
        frequency_min=12 * 60,
        rpo_min=24 * 60,
        rto_min=4 * 60,
        strategy="backup_restore",
    ),
    3: dict(
        name="Archives, old records",
        frequency_min=24 * 60,
        rpo_min=48 * 60,
        rto_min=24 * 60,
        strategy="backup_restore_archive",
    ),
}

# ---- Table 3.15 / 3.16 cost model ------------------------------------------------
PRICES_USD_GB_MONTH = {
    STANDARD: 0.025,
    STANDARD_IA: 0.019,
    GLACIER: 0.005,
    DEEP_ARCHIVE: 0.002,
}
COST_SHARES = {STANDARD: 0.10, STANDARD_IA: 0.20, GLACIER: 0.40, DEEP_ARCHIVE: 0.30}
MISC_MONTHLY_USD = 40.0
TAPE_UPFRONT_USD = 6000.0
TAPE_MONTHLY_USD = 450.0
COST_MONTHS = 36
