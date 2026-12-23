from app.identity import SensorPrincipal, authorize_event


def make_principal(**overrides):
    values = {
        "sensor_id": "sensor-01",
        "tenant_id": "tenant-a",
        "allowed_assets": frozenset({"router-01", "host-02"}),
        "allowed_event_families": frozenset({"arp_identity_change", "dns_resolver_change"}),
        "active": True,
    }
    values.update(overrides)
    return SensorPrincipal(**values)


def test_authorizes_event_inside_tenant_and_scope():
    result = authorize_event(make_principal(), tenant_id="tenant-a", asset_ref="router-01", event_family="arp_identity_change")
    assert result.allowed is True
    assert result.reason == "authorized"


def test_rejects_cross_tenant_access():
    result = authorize_event(make_principal(), tenant_id="tenant-b", asset_ref="router-01", event_family="arp_identity_change")
    assert result.allowed is False
    assert result.reason == "tenant_mismatch"


def test_rejects_asset_outside_sensor_scope():
    result = authorize_event(make_principal(), tenant_id="tenant-a", asset_ref="other-router", event_family="arp_identity_change")
    assert result.allowed is False
    assert result.reason == "asset_not_authorized"


def test_rejects_event_family_outside_sensor_scope():
    result = authorize_event(make_principal(), tenant_id="tenant-a", asset_ref="router-01", event_family="session_security_alert")
    assert result.allowed is False
    assert result.reason == "event_family_not_authorized"


def test_rejects_inactive_sensor():
    result = authorize_event(make_principal(active=False), tenant_id="tenant-a", asset_ref="router-01", event_family="arp_identity_change")
    assert result.allowed is False
    assert result.reason == "sensor_inactive"
