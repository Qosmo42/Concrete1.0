import os, uuid, re
from pathlib import Path
from datetime import UTC, datetime

REGION = "ap-south-1"
if (
    os.getenv("AWS_REGION_NAME", REGION) != REGION
    or os.getenv("AWS_REGION", REGION) != REGION
    and os.getenv("AWS_LAMBDA_FUNCTION_NAME")
):
    raise RuntimeError("Mumbai deployment required")
LIMIT = 200_000_000
PART = 10_000_000
if os.getenv("LARGE_FILE_THRESHOLD_MB", "10") != "10":
    raise RuntimeError("Use 10 MB parts")


def local():
    return os.getenv("DG_LOCAL") == "1" and not os.getenv("AWS_LAMBDA_FUNCTION_NAME")


def root():
    return Path(os.getenv("DG_ROOT", ".data")).resolve()


def uid():
    return uuid.uuid4().hex


def now():
    return datetime.now(UTC).isoformat(timespec="milliseconds")


class Problem(Exception):
    def __init__(self, message, code=400):
        self.code = code
        super().__init__(message)


def require(ok, message="Invalid request", code=400):
    if not ok:
        raise Problem(message, code)


def ident(s):
    require(isinstance(s, str) and re.fullmatch("[a-f0-9]{32}", s), "Unknown resource", 404)
    return s


def client(name, **options):
    if local():
        raise RuntimeError("Cloud clients disabled")
    import boto3

    return boto3.client(name, region_name=REGION, **options)
