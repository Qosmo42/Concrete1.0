from uuid import uuid4

from app.admin_rbac import AdminPrincipal, authorize_admin_action


def principal(*, role="tenant_admin", active=True, custom_permissions=frozenset()):
    return AdminPrincipal(
        admin_user_id=uuid4(),
        tenant_id=TENANT_ID,
        role=role,
        custom_permissions=custom_permissions,
        active=active,
    )


TENANT_ID = uuid4()


def test_tenant_admin_can_manage_sensors_in_own_tenant():
    decision = authorize_admin_action(
        principal(), tenant_id=TENANT_ID, permission="sensors.manage"
    )
    assert decision.allowed
    assert decision.reason == "authorized"


def test_security_analyst_cannot_manage_sensors():
    decision = authorize_admin_action(
        principal(role="security_analyst"),
        tenant_id=TENANT_ID,
        permission="sensors.manage",
    )
    assert not decision.allowed
    assert decision.reason == "permission_denied"


def test_read_only_role_can_read_but_cannot_mutate():
    read = authorize_admin_action(
        principal(role="read_only"),
        tenant_id=TENANT_ID,
        permission="events.read",
    )
    write = authorize_admin_action(
        principal(role="read_only"),
        tenant_id=TENANT_ID,
        permission="admin.users.manage",
    )
    assert read.allowed
    assert not write.allowed


def test_inactive_administrator_is_denied():
    decision = authorize_admin_action(
        principal(active=False),
        tenant_id=TENANT_ID,
        permission="events.read",
    )
    assert not decision.allowed
    assert decision.reason == "administrator_inactive"


def test_cross_tenant_access_is_denied_even_for_tenant_admin():
    decision = authorize_admin_action(
        principal(), tenant_id=uuid4(), permission="events.read"
    )
    assert not decision.allowed
    assert decision.reason == "tenant_mismatch"


def test_unknown_permission_is_denied():
    decision = authorize_admin_action(
        principal(), tenant_id=TENANT_ID, permission="system.root"
    )
    assert not decision.allowed
    assert decision.reason == "unknown_permission"


def test_custom_grant_adds_only_known_permission():
    allowed = authorize_admin_action(
        principal(custom_permissions=frozenset({"admin.users.read"})),
        tenant_id=TENANT_ID,
        permission="admin.users.read",
    )
    unknown = authorize_admin_action(
        principal(custom_permissions=frozenset({"system.root"})),
        tenant_id=TENANT_ID,
        permission="system.root",
    )
    assert allowed.allowed
    assert not unknown.allowed
