from pathlib import Path
import yaml, pytest
from scripts import release, package_lambdas as pack


def test_infra():
    doc = yaml.compose(Path("infra/template.yaml").read_text())
    assert doc
    text = Path("infra/template.yaml").read_text()
    for name, count in [
        ("AWS::Lambda::Function", 4),
        ("AWS::SQS::Queue", 6),
        ("AWS::IAM::Role", 4),
        ("AWS::Logs::LogGroup", 4),
        ("AWS::Lambda::EventSourceMapping", 3),
        ("AWS::CloudWatch::Alarm", 7),
        ("Layers: [!Ref PandasLayerArn]", 4),
        ("Runtime: python3.12", 4),
    ]:
        assert text.count(name) == count
    assert all("VisibilityTimeout: " + str(n) in text for n in [1800, 3600, 180])
    assert "JwtSecret" not in text.split("Outputs:")[-1] and "NoEcho: true" in text
    assert release.LAYER in text
    assert not any(
        x in text for x in ["AWS::" + s for s in ("Cognito", "DynamoDB", "RDS", "ECR", "Serverless")]
    )
    config = yaml.safe_load(Path(".github/workflows/deploy.yml").read_text())
    assert config[True]["push"]["branches"] == ["main"] and set(config[True]) == {
        "push",
        "workflow_dispatch",
    }
    job = config["jobs"]["deploy"]
    assert (
        job["needs"] == "test"
        and "refs/heads/main" in job["if"]
        and job["permissions"]["id-token"] == "write"
    )
    assert "AWS_ACCESS_KEY" not in str(job) and "ap-south-1" in str(job)


def test_package(tmp_path):
    results = pack.package(tmp_path)
    assert results == pack.package(tmp_path)
    assert len(results) == 4 and max(x["combined_reference"] for x in results.values()) < 250 * 1024**2
    with pytest.raises(ValueError):
        pack.check_size(200000000, 100000000)


@pytest.mark.parametrize("case", ["ok", "account", "branch", "bucket", "role", "region", "retry"])
def test_deploy(monkeypatch, tmp_path, case):
    # No AWS process or calls. Return only fixture objects.
    folder = tmp_path / "build"
    pack.package(folder)
    monkeypatch.chdir(tmp_path)
    account = "0" * 12
    web = "dataguard-ai-dev-frontendbucket-test"
    region = release.REGION
    env = dict(
        GITHUB_ACTIONS="true",
        GITHUB_EVENT_NAME="push",
        GITHUB_REF="refs/heads/main",
        AWS_REGION=region,
        AWS_DEPLOY_ROLE_ARN="arn:aws:iam::" + account + ":role/fixture",
        GITHUB_SHA="a" * 40,
        SES_SENDER_EMAIL="sender@example.invalid",
        JWT_SECRET="x" * 48,
        GITHUB_STEP_SUMMARY=str(tmp_path / "summary"),
    )
    if case == "branch":
        env["GITHUB_REF"] = "refs/heads/other"
    if case == "region":
        env["AWS_REGION"] = "wrong"
    calls = []

    def aws(svc, op, *args, **kw):
        calls.append((op, *args))
        if op == "get-caller-identity":
            return dict(
                Account="wrong" if case == "account" else account,
                Arn=f"arn:aws:sts::{account}:assumed-role/fixture/test" if case != "role" else "wrong",
            )
        if op == "get-bucket-location":
            return dict(LocationConstraint=region)
        if op == "get-public-access-block":
            return dict(PublicAccessBlockConfiguration=dict.fromkeys("abcd", True))
        if op == "get-bucket-versioning":
            return dict(Status="Enabled")
        if op == "put-object":
            assert args[3].startswith("a" * 40 + "/") and "--if-none-match" in args
            if case == "retry":
                raise RuntimeError
        if op == "get-object":
            Path(args[-1]).write_bytes((folder / Path(args[3]).name).read_bytes())
        if op == "deploy":
            params = Path(args[-1].removeprefix("file://"))
            assert "x" * 48 in params.read_text()
        if op == "describe-stacks":
            outputs = dict(
                FrontendBucketName=web,
                DataBucketName=web if case == "bucket" else "data",
                Region=region,
                ApiBaseUrl="https://fixture.execute-api.ap-south-1.amazonaws.com",
                CloudFrontUrl="https://fixture.cloudfront.net",
                CloudFrontDistributionId="TEST",
            )
            return dict(
                Stacks=[
                    dict(
                        StackId=f"arn:aws:cloudformation:{region}:{account}:stack/dataguard-ai-dev/example",
                        StackStatus="CREATE_COMPLETE",
                        Outputs=[dict(OutputKey=k, OutputValue=v) for k, v in outputs.items()],
                    )
                ]
            )
        if op == "describe-stack-resource":
            return dict(
                StackResourceDetail={"PhysicalResourceId": web, "ResourceType": "AWS::S3::Bucket"}
            )
        return {}

    def node(*args, env):
        assert args[0] == "npm" and env["VITE_API_BASE_URL"] and "JWT_SECRET" not in env
        path = Path("frontend/dist")
        path.mkdir(parents=True)
        (path / "index.html").write_text("ok")

    monkeypatch.setattr(release, "aws", aws)
    monkeypatch.setattr(release, "command", node)
    if case in ("ok", "retry"):
        release.deploy(env, folder, lambda: pack.LAYER_BYTES)
        assert sum(c[0] == "put-object" for c in calls) == 4 and calls[-1][0] == "create-invalidation"
        assert "--delete" in calls[-2] and "s3://" + web + "/" in calls[-2]
        assert "x" * 48 not in str(calls)
    else:
        with pytest.raises(ValueError):
            release.deploy(env, folder, lambda: pack.LAYER_BYTES)
        assert all("--delete" not in c for c in calls)
