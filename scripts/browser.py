"""Chrome regression on a fresh local root. All events use the shipped runtime."""

import os, sys, subprocess, tempfile, time, urllib.request, csv, json
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

out = Path(os.getenv("DG_EVIDENCE", "validation"))
out.mkdir(parents=True, exist_ok=True)


def journey(p, tmp):
    errors = []
    statuses = set()
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.on(
        "console",
        lambda msg: errors.append(msg.text)
        if msg.type == "error" and "409" not in msg.text and "favicon" not in msg.text
        else None,
    )

    def track(res):
        if (
            "/runs/" in res.url
            and res.ok
            and res.request.method == "GET"
            and len(res.url.split("/")[-1]) == 32
        ):
            statuses.add(res.json()["status"])

    p.on("response", track)

    def text(name):
        return p.get_by_text(name, exact=True).first

    def click(name):
        text(name).click()

    def label(name):
        return p.get_by_label(name, exact=False).first

    def shot(name):
        p.mouse.move(0, 0)
        p.evaluate("document.fonts.ready")
        p.wait_for_timeout(130)
        assert p.evaluate("document.documentElement.scrollWidth<=innerWidth"), name
        p.screenshot(path=out / (name + ".png"), full_page=True)

    def size(w, h):
        p.set_viewport_size(dict(width=w, height=h))

    def logout():
        p.get_by_role("button", name="Log out", exact=True).first.click()
        expect(text("Register")).to_be_visible()

    def login():
        p.locator("input[type=email]").fill("demo@example.invalid")
        label("Password").fill("local demo 2026")

    p.goto("http://127.0.0.1:8137")
    expect(text("Register")).to_be_visible()
    shot("portal")
    click("Register")
    label("Display name").fill("Asha Rao")
    login()
    p.get_by_role("button", name="Create account").click()
    logout()
    login()
    p.get_by_role("button", name="Sign in").click()
    click("New dataset")
    label("Dataset name").fill("Sales ledger")
    click("Create")
    expect(text("Sales ledger")).to_be_visible()
    click("New dataset")
    label("Dataset name").fill(" SALES  LEDGER ")
    click("Create")
    expect(text("Dataset name already exists")).to_be_visible()
    click("Cancel")
    print("PASS register, login, create and duplicate rejection", flush=True)

    def validate(file, first=False):
        label("Choose file").set_input_files(str(file))
        click("Upload and profile")
        expect(text("Approve schema")).to_be_visible(timeout=65000)
        if file.name == "sales_later.csv":
            expect(p.get_by_text("Added · channel", exact=False)).to_be_visible()
            shot("drift")
        click("Approve schema")
        if first:
            click("Custom rule")
            label("Rule type").select_option("unique")
            label("Column 1").select_option("id")
            shot("builder")
            click("Add rule")
            click("+ email_format · email")
            click("Custom rule")
            label("Rule type").select_option("numeric_range")
            label("Column 1").select_option("amount")
            p.locator("input[name=min]").fill("0")
            p.locator("input[name=max]").fill("500")
            click("Add rule")
            click("Save rules")
        click("Run validation")
        expect(text("Validation results")).to_be_visible(timeout=65000)
        print("PASS", file.name, flush=True)

    click("Upload")
    samples = Path("backend/sample_data")
    validate(samples / "sales_with_anomalies.csv", True)
    expect(text("Potential anomalies")).to_be_visible()
    shot("results")
    for kind in ("clean", "quarantine", "certificate", "report"):
        with p.expect_download() as d:
            click("Download " + kind)
        f = d.value.path()
        assert f.stat().st_size > 0
        if kind in ("clean", "quarantine"):
            assert (
                len(list(csv.DictReader(f.open(encoding="utf8"))))
                == {"clean": 116, "quarantine": 4}[kind]
            )
        if kind == "report":
            assert json.loads(f.read_bytes())["anomaly_count"] > 0
        if kind == "certificate":
            assert "Data quality certificate" in f.read_text(encoding="utf8")
    print("PASS four authorized downloads and row counts", flush=True)
    size(390, 844)
    shot("mobile-results")
    size(1380, 920)
    for file in [
        "sales_later.csv",
        "orders_sample.jsonl",
        "customers_sample.json",
        "orders.parquet",
        "orders.xlsx",
    ]:
        click("Dataset history →")
        click("Upload another file")
        validate(samples / file)
    click("Dataset history →")
    p.get_by_role("combobox").nth(1).select_option(index=3)
    shot("compare")
    click("Upload another file")
    big = Path(tmp) / "multipart.csv"
    with big.open("w", encoding="utf8") as f:
        f.write("id,email,amount,market,channel,note\n")
        for i in range(50001):
            f.write(
                str(i if i < 50000 else 0) + ",buyer@example.invalid,73,East,Web," + "a" * 175 + "\n"
            )
    assert big.stat().st_size > 10000000
    validate(big)
    expect(text("1 of 50001 checks failed")).to_be_visible()
    click("Overview")
    expect(text("Sales ledger")).to_be_visible()
    shot("overview")
    size(820, 900)
    shot("tablet")
    size(390, 844)
    shot("mobile")
    click("Settings")
    click("Send Verification Email")
    click("Send Test Alert")
    expect(text("Test alert · SIMULATED")).to_be_visible()
    size(1380, 920)
    shot("ses")
    click("Refresh status")
    expect(text("Verified")).to_be_visible()
    protected = p.url
    logout()
    p.goto(protected)
    expect(text("Register")).to_be_visible()
    assert not errors, errors
    print(
        "PASS comparison, multipart duplicate, simulated SES, logout, responsive layouts and JS console.",
        sorted(statuses),
    )


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as tmp:
        proc = subprocess.Popen(
            [sys.executable, "scripts/local_server.py"],
            env=dict(os.environ, DG_ROOT=tmp, DG_PORT="8137"),
        )
        try:
            for _ in range(100):
                if proc.poll() != None:
                    raise RuntimeError("server exited")
                try:
                    urllib.request.urlopen("http://127.0.0.1:8137/health", timeout=1)
                    break
                except OSError:
                    time.sleep(0.2)
            with sync_playwright() as pw:
                b = pw.chromium.launch(channel="chrome", headless=True)
                p = b.new_page(viewport=dict(width=1380, height=920))
                p.set_default_timeout(9000)
                try:
                    journey(p, tmp)
                except Exception:
                    print(p.locator("body").inner_text()[:950])
                    raise
                finally:
                    b.close()
        finally:
            proc.terminate()
            proc.wait()
