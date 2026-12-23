"""One object per commit. Projections can be replayed from the owning object."""

import csv, io, os, threading, hashlib, random, time, json, re
from .config import local, root, client, ident, REGION, uid, now, Problem, require

FIELDS = {
    "users.csv": [
        "user_id",
        "email",
        "display_name",
        "password_hash",
        "salt",
        "created_at",
        "updated_at",
        "status",
    ],
    "datasets.csv": [
        "dataset_id",
        "dataset_name",
        "dataset_name_normalized",
        "description",
        "schema_policy",
        "notification_email",
        "created_at",
        "updated_at",
        "status",
        "current_schema_version",
        "current_rule_version",
        "last_run_id",
        "last_run_status",
        "last_quality_score",
    ],
    "dataset_names.csv": ["dataset_name_normalized", "dataset_id", "created_at"],
    "activity.csv": [
        "activity_id",
        "timestamp",
        "user_id",
        "dataset_id",
        "run_id",
        "activity_type",
        "description",
        "status",
    ],
    "run_history.csv": [
        "run_id",
        "dataset_id",
        "run_number",
        "created_at",
        "started_at",
        "completed_at",
        "status",
        "source_file_key",
        "source_file_name",
        "file_format",
        "file_size_bytes",
        "row_count",
        "clean_row_count",
        "quarantined_row_count",
        "schema_version",
        "rule_version",
        "quality_score",
        "rules_passed",
        "rules_failed",
        "anomaly_count",
        "notification_status",
        "error_code",
        "error_message",
    ],
    "quality_history.csv": [
        "run_id",
        "dataset_id",
        "created_at",
        "overall_score",
        "completeness_score",
        "validity_score",
        "uniqueness_score",
        "consistency_score",
        "statistical_score",
        "row_count",
        "null_count",
        "duplicate_count",
        "anomaly_count",
    ],
    "schema_history.csv": [
        "schema_version",
        "created_at",
        "schema_file_key",
        "schema_fingerprint",
        "change_summary",
        "approved_by",
        "approval_status",
    ],
    "rule_history.csv": [
        "rule_version",
        "created_at",
        "rule_file_key",
        "rule_count",
        "created_by",
        "change_summary",
    ],
}
_LOCK = threading.RLock()


class Conflict(Exception):
    pass


def encode(x):
    return json.dumps(x, ensure_ascii=False, separators=(",", ":"), allow_nan=False).encode()


def table(rows, fields):
    out = io.StringIO(newline="")
    w = csv.DictWriter(out, fieldnames=fields, extrasaction="ignore")
    w.writeheader()
    w.writerows(rows)
    return out.getvalue().encode()


def digest(data):
    return hashlib.sha256(data).hexdigest()


def check_key(k):
    require(
        re.fullmatch("[a-zA-Z0-9_./-]+", k) and not set(k.split("/")) & {"", ".", ".."}, "Invalid key"
    )
    return k


class Store:
    def __init__(self):
        self.local = local()
        if self.local:
            self.base = root() / "objects"
        else:
            from botocore.config import Config

            self.bucket = os.environ["DATA_BUCKET"]
            self.s3 = client(
                "s3",
                endpoint_url=f"https://s3.{REGION}.amazonaws.com",
                config=Config(
                    signature_version="s3v4",
                    s3={"addressing_style": "virtual"},
                    request_checksum_calculation="when_required",
                ),
            )

    def read(self, k):
        check_key(k)
        if self.local:
            with _LOCK:
                try:
                    b = (self.base / k).read_bytes()
                    return b, digest(b)
                except FileNotFoundError:
                    return None, None
        try:
            res = self.s3.get_object(Bucket=self.bucket, Key=k)
            return res["Body"].read(), res["ETag"]
        except self.s3.exceptions.ClientError as e:
            code = e.response["ResponseMetadata"]["HTTPStatusCode"]
            if code == 404:
                return None, None
            if code == 403 and not any(
                x["Key"] == k
                for x in self.s3.list_objects_v2(Bucket=self.bucket, Prefix=k, MaxKeys=1).get(
                    "Contents", []
                )
            ):
                return None, None
            raise

    def put(self, k, b, etag=None):
        check_key(k)
        if self.local:
            with _LOCK:
                p = self.base / k
                if (etag is None and p.exists()) or etag is not None and self.read(k)[1] != etag:
                    raise Conflict
                p.parent.mkdir(exist_ok=True, parents=True)
                temp = p.with_suffix("." + uid())
                temp.write_bytes(b)
                os.replace(temp, p)
                return
        try:
            self.s3.put_object(
                Bucket=self.bucket,
                Key=k,
                Body=b,
                **({"IfMatch": etag} if etag else {"IfNoneMatch": "*"}),
            )
        except self.s3.exceptions.ClientError as e:
            if e.response["ResponseMetadata"]["HTTPStatusCode"] in (409, 412):
                raise Conflict from None
            raise

    def immutable(self, k, b):
        try:
            self.put(k, b)
        except Conflict:
            if self.read(k)[0] != b:
                raise Problem("Version already committed. Refresh and retry.", 409)

    def get(self, k, default=None):
        data = self.read(k)[0]
        return json.loads(data) if data is not None else default

    def need(self, k):
        x = self.get(k)
        require(x is not None, "Resource not found", 404)
        return x

    def update(self, k, fn):
        for i in range(5):
            b, tag = self.read(k)
            if k.endswith(".csv"):
                fields = FIELDS[k.split("/")[-1]]
                rows = csv.DictReader(io.StringIO(b.decode(), newline="")) if b else None
                if rows and rows.fieldnames != fields:
                    raise ValueError("Metadata header mismatch")
                value = fn(list(rows) if rows else [])
                body = table(value, fields)
            else:
                value = fn(json.loads(b) if b else None)
                body = encode(value)
            if b == body:
                return value
            try:
                self.put(k, body, tag)
                return value
            except Conflict:
                time.sleep(random.uniform(0.003, 0.015) * 2**i)
        raise Problem("Concurrent change. Retry.", 409)

    def rows(self, k):
        b = self.read(k)[0]
        return list(csv.DictReader(io.StringIO(b.decode(), newline=""))) if b else []

    def upsert(self, key, row, field):
        return self.update(key, lambda rows: [r for r in rows if r[field] != str(row[field])] + [row])

    def download(self, k, v, path):
        check_key(k)
        if self.local:
            import shutil

            with _LOCK:
                shutil.copyfile(self.base / k, path)
            with path.open("rb") as f:
                require(hashlib.file_digest(f, "sha256").hexdigest() == v, "Source integrity error")
        else:
            self.s3.download_file(self.bucket, k, str(path), ExtraArgs={"VersionId": v})


def meta(u):
    return f"app/metadata/users/{ident(u)}/"


def dataset(u, d):
    return f"app/datasets/{ident(u)}/{ident(d)}/"


def run(u, d, r):
    return dataset(u, d) + "runs/" + ident(r) + "/"


def cat(u):
    return meta(u) + "datasets.csv"


def info(s, u, d):
    return next((x for x in s.rows(cat(u)) if x["dataset_id"] == ident(d)), None) or missing()


def missing():
    raise Problem("Dataset not found", 404)


def activity(s, u, d, kind, r="", status="OK"):
    row = dict(
        activity_id=uid(),
        timestamp=now(),
        user_id=u,
        dataset_id=d,
        run_id=r,
        activity_type=kind,
        description=kind,
        status=status,
    )
    s.update(meta(u) + "activity.csv", lambda old: old[-999:] + [row])


def reconcile(s, u):
    # Read the authoritative catalog inside every retry. No lookup trusts this projection alone.
    key = meta(u) + "dataset_names.csv"

    def rebuild(_):
        return [
            {f: x[f] for f in FIELDS["dataset_names.csv"]}
            for x in s.rows(cat(u))
            if x["status"] == "ACTIVE"
        ]

    return s.update(key, rebuild)


def save_dataset(s, user, data, d=None, archive=False):
    u = user["user_id"]
    new = d is None
    d = d or uid()
    require(
        set(data)
        <= {"name", "dataset_name", "description", "notification_email", "schema_policy", "notify"},
        "Unexpected field",
    )

    def mutate(rows):
        if new:
            row = dict.fromkeys(FIELDS["datasets.csv"], "")
            row.update(dataset_id=d, status="ACTIVE", created_at=now(), schema_policy="STRICT")
            rows.append(row)
        else:
            row = next((x for x in rows if x["dataset_id"] == d), None) or missing()
        require(row["status"] == "ACTIVE", "Archived dataset", 409)
        name = data.get("name", data.get("dataset_name", row["dataset_name"]))
        require(
            isinstance(name, str) and 0 < len(name.strip()) <= 100 and name.isprintable(),
            "Provide a dataset name",
        )
        norm = " ".join(name.lower().split())
        require(
            not any(
                x["dataset_name_normalized"] == norm and x["dataset_id"] != d and x["status"] == "ACTIVE"
                for x in rows
            ),
            "Dataset name already exists",
            409,
        )
        desc = data.get("description", row["description"])
        policy = data.get("schema_policy", row["schema_policy"])
        email = data.get("notification_email", row["notification_email"])
        if "notify" in data:
            require(type(data["notify"]) is bool)
            email = user["email"] if data["notify"] else ""
        require(email in ("", user["email"]), "Use your own email", 403)
        require(
            policy in ("STRICT", "COMPATIBLE", "FLEXIBLE") and isinstance(desc, str) and len(desc) <= 500
        )
        row.update(
            dataset_name=name.strip(),
            dataset_name_normalized=norm,
            description=desc,
            schema_policy=policy,
            updated_at=now(),
            notification_email=email,
            status="ARCHIVED" if archive else "ACTIVE",
        )
        return rows

    s.update(cat(u), mutate)
    reconcile(s, u)
    activity(s, u, d, "Archive" if archive else "Create" if new else "Update")
    return info(s, u, d)
