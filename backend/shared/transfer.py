"""Capability URLs for direct object IO. Uploads never enter the API event body."""

import time, math, re, json, hashlib
from .config import LIMIT, PART, uid, now, require
from .s3_store import run, encode, check_key
from .auth import b64, un64, sign
from .parsers import options

ARTIFACTS = dict(
    clean="clean_records.csv",
    quarantine="quarantined_records.csv",
    certificate="quality_certificate.html",
    report="final_report.json",
)


def capability(method, key, **claims):
    token = b64(encode(dict(method=method, key=key, exp=int(time.time()) + 300, **claims)))
    return "/objects/" + token + "." + sign(token, "object")


def decode(token, method):
    import hmac

    a, b = token.split(".")
    require(hmac.compare_digest(sign(a, "object"), b), "Invalid object signature", 403)
    p = json.loads(un64(a))
    require(p["method"] == method and p["exp"] > time.time(), "Expired link", 403)
    check_key(p["key"])
    return p


def initiate(s, user, ds, data):
    u = user["user_id"]
    d = ds["dataset_id"]
    r = uid()
    base = run(u, d, r)
    filename = data.get("filename", data.get("file_name", ""))
    size = data.get("size_bytes", data.get("file_size_bytes"))
    require(
        type(filename) == str
        and re.fullmatch(r"[^/\\\x00-\x1f]{1,180}\.(csv|json|jsonl|xlsx|parquet)", filename, re.I),
        "Check file extension",
    )
    kind = filename.rsplit(".", 1)[1].lower()
    require(data.get("format", data.get("file_format", kind)) == kind, "Format mismatch")
    require(type(size) == int and 0 < size <= LIMIT, "Use a file up to 200,000,000 bytes", 413)
    opts = data.get("format_options", {})
    options(opts)
    key = base + "source/original." + kind
    n = math.ceil(size / PART)
    multi = ""
    if n > 1:
        multi = uid() if s.local else s.s3.create_multipart_upload(Bucket=s.bucket, Key=key)["UploadId"]
    m = dict(
        user_id=u,
        dataset_id=d,
        run_id=r,
        source_file_key=key,
        source_file_name=filename,
        file_format=kind,
        file_size_bytes=size,
        format_options=opts,
        status="CREATED",
        created_at=now(),
        multi=multi,
        expires=int(time.time()) + 3600,
        parts=n,
    )
    s.immutable(base + "run_manifest.json", encode(m))
    m = s.update(base + "run_manifest.json", lambda x: x | dict(status="UPLOAD_PENDING"))
    return links(s, m)


def links(s, m):
    require(m["status"] == "UPLOAD_PENDING" and m["expires"] > time.time(), "Upload closed", 409)
    urls = []
    for i in range(1, m["parts"] + 1):
        size = min(PART, m["file_size_bytes"] - (i - 1) * PART)
        key = m["source_file_key"]
        if s.local:
            url = capability(
                "PUT", key, u=m["user_id"], d=m["dataset_id"], r=m["run_id"], part=i, size=size
            )
        else:
            args = dict(Bucket=s.bucket, Key=key, ContentLength=size)
            if m["multi"]:
                args.update(UploadId=m["multi"], PartNumber=i)
            else:
                args.update(IfNoneMatch="*")
            url = s.s3.generate_presigned_url(
                "upload_part" if m["multi"] else "put_object", Params=args, ExpiresIn=300
            )
        urls.append(dict(part_number=i, url=url, size=size))
    return dict(
        upload_id=m["run_id"],
        multipart=bool(m["multi"]),
        part_size=PART,
        parts=urls,
        expires_in=300,
        url=urls[0]["url"],
    )


def partkey(m, i):
    return "temporary/" + m["user_id"] + "/" + m["run_id"] + "/" + str(i)


def put_local(s, p, data):
    require(s.local)
    m = s.need(run(p["u"], p["d"], p["r"]) + "run_manifest.json")
    require(
        m["status"] == "UPLOAD_PENDING" and len(data) == p["size"] and m["expires"] > time.time(),
        "Invalid part",
        409,
    )
    key = partkey(m, p["part"]) if m["multi"] else p["key"]
    s.immutable(key, data)
    return '"' + hashlib.sha256(data).hexdigest() + '"'


def seal(s, m, data):
    key = m["source_file_key"]
    n = m["parts"]
    size = m["file_size_bytes"]
    tags = data.get("etags", data.get("parts", []))
    if m["multi"]:
        require(type(tags) == list and len(tags) == n, "Missing parts")
        tags = [
            a if isinstance(a, str) else a["ETag"] if a["PartNumber"] == i else None
            for i, a in enumerate(tags, 1)
        ]
        require(all(type(a) == str and len(a) <= 100 for a in tags), "Invalid part list")
    if s.local:
        if m["multi"]:
            import tempfile

            with tempfile.TemporaryFile() as tmp:
                for i, tag in enumerate(tags, 1):
                    b, h = s.read(partkey(m, i))
                    require(
                        h and tag == '"' + h + '"' and len(b) == min(PART, size - (i - 1) * PART),
                        "Part mismatch",
                        409,
                    )
                    tmp.write(b)
                tmp.seek(0)
                s.immutable(key, tmp.read())
        path = s.base / key
        require(path.exists() and path.stat().st_size == size, "Size mismatch")
        with path.open("rb") as f:
            return hashlib.file_digest(f, "sha256").hexdigest()
    args = dict(Bucket=s.bucket, Key=key)
    if m["multi"]:
        mp = dict(**args, UploadId=m["multi"])
        try:
            parts = s.s3.list_parts(**mp).get("Parts", [])
            require(
                len(parts) == n
                and all(
                    x["PartNumber"] == i
                    and x["Size"] == min(PART, size - (i - 1) * PART)
                    and x["ETag"] == tags[i - 1]
                    for i, x in enumerate(parts, 1)
                ),
                "Invalid uploaded parts",
            )
            s.s3.complete_multipart_upload(
                **mp,
                MultipartUpload={"Parts": [{"PartNumber": i, "ETag": v} for i, v in enumerate(tags, 1)]},
                IfNoneMatch="*",
            )
        except s.s3.exceptions.ClientError as e:
            if e.response["Error"]["Code"] not in ("NoSuchUpload", "PreconditionFailed"):
                raise
    head = s.s3.head_object(**args)
    require(
        head["ContentLength"] == size and head.get("VersionId") not in ("null", None),
        "Check uploaded size and bucket versioning",
    )
    return head["VersionId"]


def download_url(s, base, artifact):
    require(artifact in ARTIFACTS, "Invalid artifact")
    name = ARTIFACTS[artifact]
    key = base + "results/" + name
    if s.local:
        return capability("GET", key)
    return s.s3.generate_presigned_url(
        "get_object",
        Params=dict(
            Bucket=s.bucket,
            Key=key,
            ResponseContentDisposition=f'attachment; filename="{name}"',
            ResponseContentType="application/octet-stream",
        ),
        ExpiresIn=300,
    )
