#!/usr/bin/env python3
"""Start a release in isolated CI paths with synthetic credentials and data."""
import pathlib
import json
import secrets
import shutil
import subprocess
import sys
import tempfile

source = pathlib.Path(sys.argv[1]).resolve()
if not (source / "compose.yaml").is_file():
    sys.exit("Release Compose missing")
meminfo = pathlib.Path("/proc/meminfo").read_text()
available = int(next(line.split()[1] for line in meminfo.splitlines() if line.startswith("MemAvailable:")))
if available < 2 * 1024 * 1024:
    sys.exit("Rehearsal requires at least 2 GiB available memory")
root = pathlib.Path(tempfile.mkdtemp(prefix="collectiva-compose-ci-"))
shutil.copytree(source / "config", root / "config")
data = root / "data"
for name in ("postgres", "redis", "clamav", "storage"):
    (data / name).mkdir(parents=True)
env = root / "synthetic.env"
env.write_text("\n".join((
    "APP_NAME=PLAI COLLECTIVA",
    "APP_ENV=production",
    "APP_KEY=base64:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=",
    "APP_DEBUG=false",
    "APP_URL=https://collectiva.plai.ac.id",
    "DB_CONNECTION=pgsql",
    "DB_DATABASE=collectiva",
    "DB_USERNAME=collectiva_app",
    "DB_PASSWORD=ci-isolated-only",
    "SESSION_DRIVER=database",
    "SESSION_SECURE_COOKIE=true",
    "CACHE_STORE=redis",
    "QUEUE_CONNECTION=redis",
    "MAIL_MAILER=log",
    "DOCUMENT_SCANNER=clamd",
)) + "\n")
env.chmod(0o600)
secret = root / "postgres-password"
secret.write_text("ci-isolated-only\n")
# The temporary root is mode 0700 on the CI host; PostgreSQL must be able to
# read the bind-mounted secret as its non-root container user.
secret.chmod(0o444)
project = "collectiva-rehearsal-" + secrets.token_hex(8)
volume = project + "-postgres"
text = (source / "compose.yaml").read_text()
if "name: collectiva_postgres-data" not in text:
    sys.exit("Expected production volume declaration missing; refusing rehearsal")
text = text.replace("name: collectiva_postgres-data", "name: " + volume)
text = text.replace("context: .", "context: " + json.dumps(str(source)))
text = text.replace("collectiva-app:manual", project + ":local")
text = text.replace("./data", str(data))
text = text.replace("./shared/.env", str(env))
text = text.replace("./shared/secrets/postgres-password", str(secret))
text = text.replace("./shared/secrets/app-password", str(secret))
(root / "compose.yaml").write_text(text)
subprocess.run(["sudo", "chown", "-R", "33:33", str(data / "storage")], check=True)
compose = ["docker", "compose", "--env-file", "/dev/null", "-p", project, "-f", str(root / "compose.yaml")]
try:
    subprocess.run(["docker", "volume", "create", volume], check=True, stdout=subprocess.DEVNULL)
    subprocess.run(compose + ["build", "app"], check=True)
    subprocess.run(compose + ["up", "-d", "--wait", "--wait-timeout", "2400", "database", "redis", "clamav"], check=True)
    subprocess.run(compose + ["run", "--rm", "--no-deps", "app", "php", "artisan", "migrate", "--force", "--no-interaction"], check=True)
    subprocess.run(compose + ["up", "-d", "--wait", "--wait-timeout", "2400"], check=True)
    subprocess.run(compose + ["ps"], check=True)
    subprocess.run(compose + ["exec", "-T", "app", "wget", "-q", "-O", "/dev/null", "--header=Host: collectiva.plai.ac.id", "http://127.0.0.1:8080/up"], check=True)
    subprocess.run(compose + ["exec", "-T", "app", "php", "artisan", "route:list"], check=True, stdout=subprocess.DEVNULL)
    subprocess.run(compose + ["exec", "-T", "database", "psql", "-U", "postgres", "-d", "collectiva", "-c", "CREATE TABLE rehearsal_persistence (value text); INSERT INTO rehearsal_persistence VALUES ('ok')"], check=True, stdout=subprocess.DEVNULL)
    subprocess.run(compose + ["restart", "database"], check=True, stdout=subprocess.DEVNULL)
    database_value = subprocess.check_output(compose + ["exec", "-T", "database", "psql", "-U", "postgres", "-d", "collectiva", "-Atqc", "SELECT value FROM rehearsal_persistence"], text=True).strip()
    if database_value != "ok":
        sys.exit("PostgreSQL volume persistence failed")
    subprocess.run(compose + ["exec", "-T", "redis", "redis-cli", "SET", "rehearsal-persistence", "ok"], check=True, stdout=subprocess.DEVNULL)
    subprocess.run(compose + ["restart", "redis"], check=True, stdout=subprocess.DEVNULL)
    redis_value = subprocess.check_output(compose + ["exec", "-T", "redis", "redis-cli", "GET", "rehearsal-persistence"], text=True).strip()
    if redis_value != "ok":
        sys.exit("Redis append-only persistence failed")
    subprocess.run(compose + ["exec", "-T", "app", "sh", "-c", "printf ok > storage/app/rehearsal-persistence"], check=True)
    subprocess.run(compose + ["restart", "app"], check=True, stdout=subprocess.DEVNULL)
    storage_value = subprocess.check_output(compose + ["exec", "-T", "app", "cat", "storage/app/rehearsal-persistence"], text=True).strip()
    if storage_value != "ok":
        sys.exit("Application storage persistence failed")
    subprocess.run(compose + ["up", "-d", "--wait", "--wait-timeout", "120"], check=True, stdout=subprocess.DEVNULL)
    print("Isolated Compose services, upstream and persistent mounts healthy")
finally:
    subprocess.run(compose + ["down"], check=False)
