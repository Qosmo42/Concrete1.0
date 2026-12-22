import pytest

from mini_spinnaker.errors import ValidationError
from mini_spinnaker.validation import (
    validate_capacity,
    validate_firewall_spec,
    validate_load_balancer_spec,
    validate_slug,
)


@pytest.mark.parametrize("name", ["a", "shop", "shop-web-1", "a" * 63])
def test_validate_slug_accepts(name):
    assert validate_slug(name) == name


@pytest.mark.parametrize(
    "name", ["", "Shop", "-shop", "shop-", "shop_web", "a" * 64, None, 3]
)
def test_validate_slug_rejects(name):
    with pytest.raises(ValidationError):
        validate_slug(name)


def test_validate_capacity_normalizes_and_rejects_bad_values():
    assert validate_capacity({"min": 1, "max": 3, "desired": 2}) == {
        "min": 1,
        "max": 3,
        "desired": 2,
    }
    bad = [
        None,
        [],
        {"min": 1, "max": 3},
        {"min": 1, "max": 3, "desired": 2, "extra": 1},
        {"min": 2, "max": 1, "desired": 1},
        {"min": 1, "max": 3, "desired": 4},
        {"min": 1, "max": 3, "desired": 0},
        {"min": True, "max": 3, "desired": 1},
        {"min": 0, "max": 0, "desired": 0},
    ]
    for capacity in bad:
        with pytest.raises(ValidationError):
            validate_capacity(capacity)


def test_load_balancer_spec_validation():
    spec = validate_load_balancer_spec(
        {"name": "web-lb", "protocol": "HTTPS", "port": 443, "healthCheckPath": "/ok"}
    )
    assert spec == {
        "name": "web-lb",
        "protocol": "HTTPS",
        "port": 443,
        "healthCheckPath": "/ok",
    }
    for bad in [
        {"name": "web-lb", "protocol": "SMTP", "port": 25},
        {"name": "web-lb", "protocol": "HTTP", "port": 0},
        {"name": "web-lb", "protocol": "HTTP", "port": 70000},
        {"name": "web-lb", "protocol": "HTTP", "port": 80, "healthCheckPath": "health"},
        {"name": "web-lb", "protocol": "HTTP", "port": 80, "extra": 1},
    ]:
        with pytest.raises(ValidationError):
            validate_load_balancer_spec(bad)


def test_firewall_spec_validation_normalizes_rules():
    spec = validate_firewall_spec(
        {
            "name": "web-fw",
            "rules": [
                {"cidr": "10.0.0.7/24", "protocol": "TCP", "portRange": "80-90"},
                {"cidr": "0.0.0.0/0", "protocol": "any", "portRange": "*"},
            ],
        }
    )
    assert spec["rules"] == [
        {"cidr": "10.0.0.0/24", "protocol": "tcp", "portRange": "80-90"},
        {"cidr": "0.0.0.0/0", "protocol": "any", "portRange": "*"},
    ]
    for bad_rules in [
        [],
        None,
        [{"cidr": "not-a-cidr", "protocol": "tcp", "portRange": "80"}],
        [{"cidr": "0.0.0.0/0", "protocol": "sctp", "portRange": "80"}],
        [{"cidr": "0.0.0.0/0", "protocol": "tcp", "portRange": "90-80"}],
        [{"cidr": "0.0.0.0/0", "protocol": "tcp", "portRange": "http"}],
        [{"cidr": "0.0.0.0/0", "protocol": "tcp", "portRange": "80", "extra": 1}],
    ]:
        with pytest.raises(ValidationError):
            validate_firewall_spec({"name": "web-fw", "rules": bad_rules})
