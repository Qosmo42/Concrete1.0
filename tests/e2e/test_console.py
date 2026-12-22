import json
from pathlib import Path

import pytest

from mini_spinnaker.seed import seed_demo

pytestmark = pytest.mark.e2e

EVIDENCE_DIR = Path(__file__).resolve().parents[2] / "docs" / "evidence"
EVIDENCE_DIR.mkdir(parents=True, exist_ok=True)


@pytest.fixture(scope="module")
def browser():
    from playwright.sync_api import sync_playwright

    with sync_playwright() as p:
        kwargs = {"headless": True}
        system_chrome = Path("/usr/bin/google-chrome")
        if system_chrome.exists():
            kwargs["executable_path"] = str(system_chrome)
        browser = p.chromium.launch(**kwargs)
        yield browser
        browser.close()


@pytest.fixture
def page_bundle(browser, server):
    context = browser.new_context(viewport={"width": 1280, "height": 950})
    page = context.new_page()
    errors = []
    page.on("pageerror", lambda exc: errors.append(f"pageerror: {exc}"))
    page.on(
        "console",
        lambda msg: errors.append(f"console: {msg.text}") if msg.type == "error" else None,
    )
    page.on("dialog", lambda dialog: dialog.accept())
    page.goto(server.base_url + "/")
    page.wait_for_selector('[data-testid="apps-page"]')
    yield page, errors
    context.close()


def create_app_ui(page, name="shop", display="Shop"):
    form = page.locator('form[data-form="create-app"]')
    form.locator('input[name="name"]').fill(name)
    form.locator('input[name="displayName"]').fill(display)
    form.locator('button[type="submit"]').click()
    page.wait_for_selector('[data-testid="app-workspace"]')


def create_lb_ui(page, name="shop-lb"):
    page.click('[data-testid="tab-load-balancers"]')
    form = page.locator('form[data-form="create-lb"]')
    form.locator('input[name="name"]').fill(name)
    form.locator('button[type="submit"]').click()
    page.wait_for_selector(f'[data-testid="lb-card-{name}"]')


def create_fw_ui(page, name="shop-fw"):
    page.click('[data-testid="tab-firewalls"]')
    form = page.locator('form[data-form="create-fw"]')
    form.locator('input[name="name"]').fill(name)
    form.locator('button[type="submit"]').click()
    page.wait_for_selector(f'[data-testid="fw-card-{name}"]')


def save_pipeline_ui(page, name, stages, parameters=None, triggers=None, validate=True):
    page.click('[data-testid="tab-pipelines"]')
    page.click('[data-action="new-pipeline"]')
    page.wait_for_selector('[data-testid="pipeline-editor"]')
    page.fill("#pipeline-name", name)
    page.fill("#pipeline-parameters", json.dumps(parameters or [], indent=2))
    page.fill("#pipeline-triggers", json.dumps(triggers or [], indent=2))
    page.fill("#pipeline-stages", json.dumps(stages, indent=2))
    if validate:
        page.click('[data-action="validate-pipeline"]')
        page.wait_for_selector('[data-testid="preview-valid"]')
    page.locator('form[data-form="save-pipeline"] button[type="submit"]').click()
    page.wait_for_selector(f'[data-testid="pipeline-card-{name}"]')


def start_run_ui(page, pipeline_name, image=None):
    card = page.locator(f'[data-testid="pipeline-card-{pipeline_name}"]')
    card.locator('[data-action="toggle-run"]').click()
    form = page.locator(f'[data-testid="pipeline-card-{pipeline_name}"] form[data-form="run-pipeline"]')
    form.wait_for()
    if image is not None:
        form.locator('input[name="param_image"]').fill(image)
    form.locator('button[type="submit"]').click()
    page.wait_for_selector('[data-testid="execution-detail"]')


def wait_exec_status(page, status, timeout=10000):
    page.wait_for_function(
        """(status) => {
            const heading = document.querySelector('[data-testid="execution-detail"] h1');
            return heading && heading.innerText.includes(status);
        }""",
        arg=status,
        timeout=timeout,
    )


def wait_stage_status(page, stage_id, status, timeout=10000):
    page.wait_for_selector(
        f'[data-testid="stage-{stage_id}"][data-status="{status}"]', timeout=timeout
    )


def rows_texts(page):
    rows = page.locator('[data-testid^="sg-row-"]')
    return [rows.nth(i).inner_text() for i in range(rows.count())]


def screenshot(page, name):
    page.screenshot(path=str(EVIDENCE_DIR / name), full_page=True)


def test_console_redblack_manual_judgment_and_rollback(page_bundle, server):
    page, errors = page_bundle
    create_app_ui(page)
    create_lb_ui(page)
    create_fw_ui(page)
    stages = [
        {
            "id": "deploy",
            "type": "deploy",
            "config": {
                "cluster": "web",
                "image": "${parameters.image}",
                "capacity": {"min": 1, "max": 3, "desired": 1},
                "loadBalancer": "shop-lb",
                "firewall": "shop-fw",
                "strategy": "redblack",
                "healthTimeoutSeconds": 5,
            },
        },
        {
            "id": "approve",
            "type": "manualJudgment",
            "dependsOn": ["deploy"],
            "config": {
                "instructions": "Promote this deployment?",
                "inputOptions": ["ship", "hold"],
            },
        },
        {"id": "settle", "type": "wait", "dependsOn": ["approve"], "config": {"seconds": 0.1}},
    ]
    save_pipeline_ui(
        page,
        "deploy-rb",
        stages,
        parameters=[{"name": "image", "default": "shop:1"}],
    )

    start_run_ui(page, "deploy-rb")
    wait_stage_status(page, "deploy", "SUCCEEDED")
    wait_stage_status(page, "approve", "WAITING")
    screenshot(page, "E006-e2e-manual-judgment.png")
    page.select_option('[data-judge-select="approve"]', "ship")
    page.click('[data-action="judge-continue"]')
    wait_exec_status(page, "SUCCEEDED")
    screenshot(page, "E006-e2e-execution-succeeded.png")

    page.click('a:has-text("Back to app")')
    page.wait_for_selector('[data-testid="app-workspace"]')
    page.click('[data-testid="tab-clusters"]')
    page.wait_for_selector('[data-testid^="sg-row-"]')
    rows = rows_texts(page)
    assert len(rows) == 1 and "shop:1" in rows[0]
    assert "ENABLED" in rows[0] and "HEALTHY" in rows[0] and "100%" in rows[0]

    page.click('[data-testid="tab-pipelines"]')
    start_run_ui(page, "deploy-rb", image="shop:2")
    wait_stage_status(page, "approve", "WAITING")
    page.select_option('[data-judge-select="approve"]', "ship")
    page.click('[data-action="judge-continue"]')
    wait_exec_status(page, "SUCCEEDED")
    page.click('a:has-text("Back to app")')
    page.wait_for_selector('[data-testid="app-workspace"]')
    page.click('[data-testid="tab-clusters"]')
    page.wait_for_selector('[data-testid^="sg-row-"]')
    rows = rows_texts(page)
    assert len(rows) == 2
    v1_row = next(text for text in rows if "shop:1" in text)
    v2_row = next(text for text in rows if "shop:2" in text)
    assert "DISABLED" in v1_row and "HEALTHY" in v1_row
    assert "ENABLED" in v2_row and "HEALTHY" in v2_row and "100%" in v2_row
    assert "0%" in v1_row

    page.click('[data-action="rollback-cluster"]')
    page.wait_for_selector('[data-testid="flash"]:has-text("rolled back safely")')
    page.wait_for_selector('[data-testid^="sg-row-"]')
    rows = rows_texts(page)
    v1_row = next(text for text in rows if "shop:1" in text)
    v2_row = next(text for text in rows if "shop:2" in text)
    assert "ENABLED" in v1_row and "100%" in v1_row
    assert "DISABLED" in v2_row and "0%" in v2_row
    screenshot(page, "E006-e2e-clusters-rollback.png")

    page.click('[data-testid="tab-executions"]')
    page.wait_for_selector('[data-testid="app-workspace"]')
    page.wait_for_selector('.audit-op:has-text("rollback.completed")')
    assert errors == [], errors


def test_console_pipeline_validation_and_error_display(page_bundle):
    page, errors = page_bundle
    create_app_ui(page)
    page.click('[data-testid="tab-pipelines"]')
    page.click('[data-action="new-pipeline"]')
    page.wait_for_selector('[data-testid="pipeline-editor"]')
    page.fill("#pipeline-name", "bad-pipe")
    cyclic = [
        {"id": "a", "type": "wait", "dependsOn": ["b"], "config": {"seconds": 0}},
        {"id": "b", "type": "wait", "dependsOn": ["a"], "config": {"seconds": 0}},
    ]
    page.fill("#pipeline-stages", json.dumps(cyclic, indent=2))
    page.click('[data-action="validate-pipeline"]')
    page.wait_for_selector('[data-testid="preview-error"]')
    flash_text = page.locator('[data-testid="flash"]').inner_text()
    assert "cycle" in flash_text.lower()
    assert "dependsOn" in page.input_value("#pipeline-stages")

    valid = [{"id": "wait", "type": "wait", "config": {"seconds": 0}}]
    page.fill("#pipeline-stages", json.dumps(valid, indent=2))
    page.click('[data-action="validate-pipeline"]')
    page.wait_for_selector('[data-testid="preview-valid"]')
    assert page.locator(".dag-node").count() == 1
    page.locator('form[data-form="save-pipeline"] button[type="submit"]').click()
    page.wait_for_selector('[data-testid="pipeline-card-bad-pipe"]')

    page.click('a.brand')
    page.wait_for_selector('[data-testid="apps-page"]')
    form = page.locator('form[data-form="create-app"]')
    form.locator('input[name="name"]').fill("shop")
    form.locator('button[type="submit"]').click()
    page.wait_for_selector('[data-testid="flash"]:has-text("already exists")')
    form = page.locator('form[data-form="create-app"]')
    form.locator('input[name="name"]').fill("Bad Name")
    form.locator('button[type="submit"]').click()
    page.wait_for_selector('[data-testid="flash"]:has-text("lowercase slug")')
    unexpected = [
        message
        for message in errors
        if not (
            message.startswith("console: Failed to load resource")
            and ("409 (Conflict)" in message or "422 (Unprocessable Entity)" in message)
        )
    ]
    assert unexpected == [], unexpected


def test_console_highlander_and_resource_controls(page_bundle, server):
    page, errors = page_bundle
    seed_demo(server.cloud, server.executor)
    page.goto(server.base_url + "/#/apps/shop/pipelines")
    page.wait_for_selector('[data-testid="pipeline-card-deploy-highlander"]')
    start_run_ui(page, "deploy-highlander")
    wait_exec_status(page, "SUCCEEDED")
    page.click('a:has-text("Back to app")')
    page.wait_for_selector('[data-testid="app-workspace"]')
    page.click('[data-testid="tab-clusters"]')
    page.wait_for_selector('[data-testid^="sg-row-"]')
    rows = rows_texts(page)
    assert len(rows) == 1 and "shop:1" in rows[0] and "ENABLED" in rows[0] and "100%" in rows[0]

    page.click('[data-testid="tab-pipelines"]')
    start_run_ui(page, "deploy-highlander", image="shop:2")
    wait_exec_status(page, "SUCCEEDED")
    page.click('a:has-text("Back to app")')
    page.wait_for_selector('[data-testid="app-workspace"]')
    page.click('[data-testid="tab-clusters"]')
    page.wait_for_selector('[data-testid^="sg-row-"]')
    rows = rows_texts(page)
    assert len(rows) == 1 and "shop:2" in rows[0] and "ENABLED" in rows[0] and "100%" in rows[0]

    row = page.locator('[data-testid^="sg-row-"]').first
    row.locator('[data-resize-input]').fill("2")
    row.locator('[data-action="resize-sg"]').click()
    page.wait_for_selector('[data-testid="flash"]:has-text("resize requested")')
    page.wait_for_timeout(200)
    page.reload()
    page.wait_for_selector('[data-testid="app-workspace"]')
    page.click('[data-testid="tab-clusters"]')
    page.wait_for_selector('[data-testid^="sg-row-"]')
    row = page.locator('[data-testid^="sg-row-"]').first
    assert "HEALTHY" in row.inner_text() and "2 (min 1, max 3)" in row.inner_text()

    row.locator('[data-action="health-set"][data-healthy="false"]').click()
    page.wait_for_selector('[data-testid="flash"]:has-text("Simulated failure applied")')
    page.wait_for_selector('[data-testid^="sg-row-"]')
    row = page.locator('[data-testid^="sg-row-"]').first
    assert "UNHEALTHY" in row.inner_text() and "0%" in row.inner_text()
    screenshot(page, "E006-e2e-unhealthy-cluster.png")

    row.locator('[data-action="health-set"][data-healthy="true"]').click()
    page.wait_for_selector('[data-testid="flash"]:has-text("Simulated health restored")')
    page.wait_for_selector('[data-testid^="sg-row-"]')
    row = page.locator('[data-testid^="sg-row-"]').first
    assert "HEALTHY" in row.inner_text() and "100%" in row.inner_text()
    row.locator('[data-action="health-set"][data-healthy="none"]').click()
    page.wait_for_selector('[data-testid="flash"]:has-text("override cleared")')
    page.wait_for_selector('[data-testid^="sg-row-"]')
    row = page.locator('[data-testid^="sg-row-"]').first
    assert row.locator('[data-action="health-set"][data-healthy="none"]').count() == 0

    row.locator('[data-action="disable-sg"]').click()
    page.wait_for_selector('[data-testid="flash"]:has-text("disabled")')
    page.wait_for_selector('[data-testid^="sg-row-"]')
    row = page.locator('[data-testid^="sg-row-"]').first
    assert "DISABLED" in row.inner_text() and "0%" in row.inner_text()
    row.locator('[data-action="enable-sg"]').click()
    page.wait_for_selector('[data-testid="flash"]:has-text("enabled")')
    page.wait_for_selector('[data-testid^="sg-row-"]')
    row = page.locator('[data-testid^="sg-row-"]').first
    assert "ENABLED" in row.inner_text() and "100%" in row.inner_text()

    row.locator('[data-action="destroy-sg"]').click()
    page.wait_for_selector('[data-testid="flash"]:has-text("destroyed")')
    page.wait_for_selector('.empty:has-text("No live server groups")')
    assert page.locator('[data-testid^="sg-row-"]').count() == 0
    assert errors == [], errors
