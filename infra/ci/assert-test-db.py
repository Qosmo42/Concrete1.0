#!/usr/bin/env python3
"""Refuse any destructive test command unless the database is the CI-only PostgreSQL service."""
import os
import ipaddress
import json
import subprocess
import sys
import xml.etree.ElementTree as ET

ci = os.environ.get("GITHUB_ACTIONS") == "true"
run_id = os.environ.get("GITHUB_RUN_ID", "")
if ci and not run_id.isdecimal():
    sys.exit("Invalid CI run identity")
expected_role = f"collectiva_ci_{run_id}" if ci else "collectiva_test"
required = {"DB_CONNECTION": "pgsql", "DB_HOST": "127.0.0.1",
            "DB_PORT": "5432", "DB_DATABASE": "plai_collectiva_test",
            "DB_USERNAME": expected_role, "APP_ENV": "testing"}
for key, value in required.items():
    if os.environ.get(key) != value:
        sys.exit(f"Unsafe test database configuration: {key}")
if os.environ.get("DB_URL"):
    sys.exit("DB_URL must be unset for isolated tests")
tree = ET.parse("phpunit.xml")
configured = {node.attrib["name"]: node.attrib.get("value", "") for node in tree.findall(".//env")}
for key, value in required.items():
    if key != "DB_USERNAME" and configured.get(key) != value:
        sys.exit(f"phpunit.xml differs from isolated test database: {key}")
if ci:
    container_id = os.environ.get("POSTGRES_CONTAINER_ID", "")
    network_name = os.environ.get("POSTGRES_NETWORK", "")
    github_env = os.environ.get("GITHUB_ENV", "")
    if not container_id or not network_name or not github_env:
        sys.exit("GitHub PostgreSQL service identity is incomplete")
    inspected = subprocess.run(
        ["docker", "inspect", "--type", "container", container_id],
        capture_output=True, text=True, check=True,
    )
    container = json.loads(inspected.stdout)[0]
    networks = container.get("NetworkSettings", {}).get("Networks") or {}
    if (container.get("Id") != container_id
            or container.get("State", {}).get("Health", {}).get("Status") != "healthy"
            or set(networks) != {network_name}):
        sys.exit("GitHub PostgreSQL service container is not healthy on its assigned network")
    address = networks[network_name].get("IPAddress", "")
    try:
        ip = ipaddress.ip_address(address)
    except ValueError:
        sys.exit("GitHub PostgreSQL service address is invalid")
    if ip.version != 4 or not ip.is_private or ip.is_loopback or ip.is_link_local:
        sys.exit("GitHub PostgreSQL service address is not an isolated Docker address")
    with open(github_env, "a", encoding="utf-8") as environment_file:
        environment_file.write(f"CI_POSTGRES_SERVER_IP={ip}\n")
    expected_address = str(ip)
else:
    expected_address = "127.0.0.1"

identity_check = '''
$dsn = sprintf('pgsql:host=%s;port=%s;dbname=%s', getenv('DB_HOST'), getenv('DB_PORT'), getenv('DB_DATABASE'));
$connection = new PDO($dsn, getenv('DB_USERNAME'), getenv('DB_PASSWORD'), [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
echo json_encode($connection->query("select current_database() as database, current_user as role, host(inet_server_addr()) as address, inet_server_port() as port, shobj_description((select oid from pg_database where datname=current_database()), 'pg_database') as marker, (select rolsuper or rolcreatedb or rolcreaterole or rolreplication or rolbypassrls from pg_roles where rolname=current_user) as privileged, exists(select 1 from pg_auth_members where member=(select oid from pg_roles where rolname=current_user)) as role_membership, exists(select 1 from pg_database where datname <> current_database() and has_database_privilege(current_user, oid, 'CONNECT')) as other_database_access")->fetch(PDO::FETCH_ASSOC));
'''
identity_result = subprocess.run(
    ["php", "-r", identity_check], capture_output=True, text=True,
)
if identity_result.returncode != 0:
    sys.exit("Unable to verify the isolated PostgreSQL server identity")
try:
    identity = json.loads(identity_result.stdout)
except json.JSONDecodeError:
    sys.exit("PostgreSQL server identity is invalid")
if (identity.get("database") != "plai_collectiva_test"
        or identity.get("role") != expected_role
        or identity.get("address") != expected_address
        or identity.get("marker") != "collectiva-isolated-test-v1"
        or identity.get("privileged") is not False
        or identity.get("role_membership") is not False
        or identity.get("other_database_access") is not False
        or int(identity.get("port", 0)) != 5432):
    sys.exit("PostgreSQL server identity does not match the isolated test target")
print("Isolated PostgreSQL test database identity verified")
