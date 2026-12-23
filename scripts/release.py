"""Mumbai deployment steps for the protected GitHub job. Never log parameters."""

import json, os, subprocess, re, hashlib, tempfile, urllib.request, base64, sys
from pathlib import Path

if __package__:
    from .package_lambdas import NAMES, check_size, layer_size
else:
    from package_lambdas import NAMES, check_size, layer_size
REGION = "ap-south-1"
STACK = "dataguard-ai-dev"
LAYER = "arn:aws:lambda:ap-south-1:336392948345:layer:AWSSDKPandas-Python312:32"


def check(ok, message):
    if not ok:
        raise ValueError(message)


def command(*args, env=None, quiet=False):
    p = subprocess.run(
        args, env=env, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL if quiet else None, text=True
    )
    if p.returncode:
        raise RuntimeError(
            "Command failed at " + " ".join(args[:3]) + ". Review identity, stack events and quotas."
        )
    return p.stdout


def aws(*args, plain=False, quiet=False):
    out = command("aws", *args, "--region", REGION, "--no-cli-pager", "--output", "json", quiet=quiet)
    return out if plain or not out.strip() else json.loads(out)


def verify_layer():
    content = aws("lambda", "get-layer-version-by-arn", "--arn", LAYER)["Content"]
    with tempfile.TemporaryDirectory() as td:
        path = Path(td) / "layer.zip"
        with urllib.request.urlopen(content["Location"], timeout=45) as src:
            path.write_bytes(src.read())
        check(
            base64.b64encode(hashlib.sha256(path.read_bytes()).digest()).decode()
            == content["CodeSha256"],
            "Layer checksum mismatch",
        )
        size = layer_size(path)
        print("Managed layer bytes", size)
        return size


def verify_bucket(bucket, account):
    params = ["--bucket", bucket, "--expected-bucket-owner", account]
    aws("s3api", "head-bucket", *params)
    check(
        aws("s3api", "get-bucket-location", *params)["LocationConstraint"] == REGION,
        "Wrong bucket region",
    )
    block = aws("s3api", "get-public-access-block", *params)["PublicAccessBlockConfiguration"]
    check(len(block) == 4 and all(block.values()), "Enable block public access")


def deploy(env, folder, measure=verify_layer):
    check(
        env.get("GITHUB_ACTIONS") == "true"
        and env["GITHUB_REF"] == "refs/heads/main"
        and env["GITHUB_EVENT_NAME"] in ("push", "workflow_dispatch")
        and env["AWS_REGION"] == REGION,
        "Requires the protected main job in Mumbai",
    )
    role = env["AWS_DEPLOY_ROLE_ARN"]
    check(re.fullmatch(r"arn:aws:iam::[0-9]{12}:role/[\w+=,.@-]+", role), "Check deployment role")
    account = role.split(":")[4]
    sha = env["GITHUB_SHA"]
    sender = env["SES_SENDER_EMAIL"]
    secret = env.pop("JWT_SECRET")
    check(
        bool(re.fullmatch("[a-f0-9]{40}", sha))
        and re.fullmatch(r"[a-zA-Z0-9._+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}", sender)
        and 32 <= len(secret.strip()) <= len(secret) <= 128,
        "Invalid release settings",
    )
    who = aws("sts", "get-caller-identity")
    check(
        who["Account"] == account
        and who["Arn"].startswith(f"arn:aws:sts::{account}:assumed-role/{role.split('/')[-1]}/"),
        "Unexpected account or role",
    )
    aws("cloudformation", "validate-template", "--template-body", "file://infra/template.yaml")
    bucket = f"dataguard-ai-artifacts-{account}-{REGION}"
    verify_bucket(bucket, account)
    check(
        aws("s3api", "get-bucket-versioning", "--bucket", bucket)["Status"] == "Enabled",
        "Version the artifact bucket",
    )
    layer = measure()
    manifest = json.loads((folder / "checksums.json").read_bytes())
    for name in NAMES:
        item = manifest[name]
        file = folder / (name + ".zip")
        key = sha + "/" + file.name
        check_size(layer_size(file), layer)
        check(
            hashlib.sha256(file.read_bytes()).hexdigest() == item["sha256"]
            and file.stat().st_size < 50000000,
            "Package integrity failed",
        )
        args = ["--bucket", bucket, "--key", key, "--expected-bucket-owner", account]
        try:
            aws(
                "s3api",
                "put-object",
                *args,
                "--body",
                str(file),
                "--if-none-match",
                "*",
                "--metadata",
                "sha256=" + item["sha256"],
                quiet=True,
            )
        except RuntimeError:
            with tempfile.TemporaryDirectory() as td:
                copy = Path(td) / file.name
                aws("s3api", "get-object", *args, str(copy))
                check(
                    hashlib.sha256(copy.read_bytes()).hexdigest() == item["sha256"],
                    "Existing SHA key has different bytes",
                )
    with tempfile.TemporaryDirectory() as td:
        p = Path(td) / "parameters.json"
        params = dict(
            ArtifactsBucketName=bucket,
            CodeVersion=sha,
            SenderEmail=sender,
            JwtSecret=secret,
            EnvironmentName="dev",
            CreateSenderIdentity="false",
        )
        p.write_text(json.dumps([dict(ParameterKey=k, ParameterValue=v) for k, v in params.items()]))
        aws(
            "cloudformation",
            "deploy",
            "--template-file",
            "infra/template.yaml",
            "--stack-name",
            STACK,
            "--role-arn",
            f"arn:aws:iam::{account}:role/DataGuardMumbaiStackRole",
            "--capabilities",
            "CAPABILITY_NAMED_IAM",
            "--no-fail-on-empty-changeset",
            "--tags",
            "Project=DataGuardAI",
            "Environment=dev",
            "--parameter-overrides",
            "file://" + str(p),
            plain=True,
            quiet=True,
        )
    stack = aws("cloudformation", "describe-stacks", "--stack-name", STACK)["Stacks"][0]
    check(
        stack["StackId"].startswith(f"arn:aws:cloudformation:{REGION}:{account}:stack/{STACK}/")
        and stack["StackStatus"] in ("CREATE_COMPLETE", "UPDATE_COMPLETE"),
        "Check stack events",
    )
    out = {x["OutputKey"]: x["OutputValue"] for x in stack["Outputs"]}
    web = out["FrontendBucketName"]
    api = out["ApiBaseUrl"]
    url = out["CloudFrontUrl"]
    dist = out["CloudFrontDistributionId"]
    check(
        out["Region"] == REGION
        and re.fullmatch(r"https://[a-z0-9]+\.execute-api\.ap-south-1\.amazonaws\.com", api)
        and re.fullmatch(r"https://[a-z0-9]+\.cloudfront\.net", url)
        and re.fullmatch("[A-Z0-9]+", dist),
        "Unexpected endpoints",
    )
    check(
        web not in (bucket, out["DataBucketName"])
        and re.fullmatch("dataguard-ai-dev-frontendbucket-[a-z0-9]+", web),
        "Unexpected website bucket",
    )
    actual = aws(
        "cloudformation",
        "describe-stack-resource",
        "--stack-name",
        STACK,
        "--logical-resource-id",
        "FrontendBucket",
    )["StackResourceDetail"]
    check(
        actual["PhysicalResourceId"] == web and actual["ResourceType"] == "AWS::S3::Bucket",
        "Wrong website resource",
    )
    verify_bucket(web, account)
    clean = {k: env[k] for k in ("PATH", "HOME", "LANG") if k in env}
    command("npm", "--prefix", "frontend", "run", "build", env=clean | {"VITE_API_BASE_URL": api})
    check(Path("frontend/dist/index.html").is_file(), "Missing website")
    aws("s3", "sync", "frontend/dist/", f"s3://{web}/", "--delete", "--only-show-errors", plain=True)
    aws("cloudfront", "create-invalidation", "--distribution-id", dist, "--paths", "/*")
    with open(env["GITHUB_STEP_SUMMARY"], "a") as f:
        f.write(f"## DataGuard AI\n[Website]({url}) · [API health]({api}/health)\n")


if __name__ == "__main__":
    try:
        deploy(os.environ, Path("build"))
    except Exception as exc:
        sys.exit(
            str(exc)
            if type(exc) in (ValueError, RuntimeError)
            else "Deployment stopped. Verify bootstrap, configuration and stack events."
        )
