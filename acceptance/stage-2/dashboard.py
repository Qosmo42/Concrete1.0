import os
from urllib.parse import urlsplit

from common import ECOSYSTEMS, TOKENS, deployment, equal, finding, fixture, pkg, require


def dashboard(c):
    try:
        from playwright.sync_api import expect, sync_playwright
    except ImportError as error:
        raise AssertionError("dashboard requires Python Playwright and Chromium; see COVERAGE.md") from error

    names = ("Dash.A", "Dash.B")
    fleet = [deployment(name) for name in names]
    c.reset(fleet)
    package = "visible-package"
    versions = {"plain": "1.0.0", "heron": "0!1.0.0", "crane": "1.0.00-00", "wren": "1.0.0+live.01"}
    for eco, version in versions.items():
        c.release(eco, package, version)
    for index in range(31):
        eco = ECOSYSTEMS[index % 4]
        severity = 90 if index % 3 == 0 else 50
        c.publish(finding(eco, f"Dash-{index:03}", package, 0, None, severity=severity))
    for name in names:
        c.scan(name, 0, [pkg(eco, package, version) for eco, version in versions.items()])
    c.expect("POST", "/advisories/Dash-000/exploited", caller="feed", body={"day": 1})

    def make_rows(day, ecosystem=""):
        rows = []
        for name in names:
            for i in range(31):
                eco = ECOSYSTEMS[i % 4]
                if ecosystem and eco != ecosystem:
                    continue
                due = 7 if i % 3 == 0 else 90
                state = "exploited" if i == 0 else ("overdue" if day > due else "open")
                rows.append((f"exposure-{name}/Dash-{i:03}", f"{eco} {package}", versions[eco], due, state))
        return rows[:50]

    def origin(url):
        parts = urlsplit(url)
        return parts.scheme, parts.hostname, parts.port or (443 if parts.scheme == "https" else 80)

    base = origin(c.url)
    external = []
    executable = os.environ.get("PLAYWRIGHT_CHROMIUM_EXECUTABLE")
    browser_options = {"executable_path": executable} if executable else {}
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(**browser_options)
        context = browser.new_context(service_workers="block")
        page = context.new_page()

        def audit_request(route):
            if origin(route.request.url) == base:
                route.continue_()
            else:
                external.append(urlsplit(route.request.url).hostname)
                route.abort()

        context.route("**/*", audit_request)
        response = page.goto(c.url + "/dashboard", wait_until="load")
        equal(response.status, 200, "dashboard is publicly served")
        get = page.get_by_test_id
        token = get("dashboard-token")
        opened = get("dashboard-open")
        refresh = get("dashboard-refresh")
        error = get("dashboard-error")
        summary_or_exposure = page.locator('[data-testid^="summary-"]:visible, [data-testid^="exposure-"]:visible')
        expect(token).to_be_visible()
        expect(opened).to_be_visible()
        expect(summary_or_exposure).to_have_count(0)

        def expect_denied():
            expect(error).to_be_visible()
            require(error.inner_text().strip(), "dashboard error has a message")
            expect(summary_or_exposure).to_have_count(0)

        def expect_fleet(day, ecosystem=""):
            rows = make_rows(day, ecosystem)
            short = sum(i % 3 == 0 for i in range(31))
            baseline = 2 * (short * 180 + (31 - short) * 100 + 9 * 180)
            more = (short * 2 + 18) * 180 * 4 if day > 7 else 0
            expected = {"day": day, "open-exposures": 62, "overdue": 2 * short if day > 7 else 0,
                        "exploited-open": 2, "risk": baseline + more}
            expect(error).not_to_be_visible()
            for field, value in expected.items():
                summary = get(f"summary-{field}")
                expect(summary).to_be_visible()
                expect(summary).to_have_text(str(value))
            container = get("exposures")
            expect(container).to_be_visible()
            if rows:
                expect(get(rows[0][0])).to_be_visible()
            children = container.locator(":scope > *")
            expect(children).to_have_count(len(rows))
            ids = children.evaluate_all("(rows) => rows.map(row => row.getAttribute('data-testid'))")
            equal(ids, [row[0] for row in rows], "dashboard row membership and order")
            for row_id, label, version, due, state in rows:
                expect(get(row_id)).to_be_visible()
                for key, value in (("package", label), ("version", version), ("due", str(due)), ("state", state)):
                    field = get(f"{row_id}-{key}")
                    expect(field).to_be_visible()
                    expect(field).to_have_text(value)

        token.fill("unauthorized-dashboard-token")
        opened.click()
        expect_denied()
        token.fill(TOKENS["ops"])
        opened.click()
        expect_fleet(1)
        selector = get("exposures-ecosystem")
        expect(selector).to_be_visible()
        values = selector.locator("option").evaluate_all("(options) => options.map(option => option.value)")
        equal(sorted(values), sorted(["", *ECOSYSTEMS]), "dashboard ecosystem options")
        for eco in ECOSYSTEMS:
            selector.select_option(eco)
            expect_fleet(1, eco)
        selector.select_option("heron")
        expect_fleet(1, "heron")
        c.release("plain", "dashboard-clock", "1.0.0", 8)
        refresh.click()
        expect(selector).to_have_value("heron")
        expect(token).to_have_value(TOKENS["ops"])
        expect_fleet(8, "heron")
        selector.select_option("")
        expect_fleet(8)
        token.fill(TOKENS["red"])
        opened.click()
        expect_denied()
        token.fill(TOKENS["ops"])
        opened.click()
        expect_fleet(8)

        # Invalidate the already accepted token server-side and verify refresh clears the old view.
        c.expect("POST", "/_test/reset", status=204, body={**fixture(fleet), "ops_token": "ops-after-reset"})
        refresh.click()
        expect_denied()
        token.fill("ops-after-reset")
        opened.click()
        expect(get("summary-open-exposures")).to_have_text("0")
        expect(get("exposures").locator(":scope > *")).to_have_count(0)
        expect(error).not_to_be_visible()
        equal(external, [], "dashboard loads only from the service origin")
        browser.close()
