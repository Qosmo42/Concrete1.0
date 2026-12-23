"""Run after npm run build. Install playwright + chromium separately."""

from pathlib import Path
from playwright.sync_api import sync_playwright, expect
import os, tempfile, subprocess, shutil, time

with sync_playwright() as pw, tempfile.TemporaryDirectory() as tmp:
    for local in [False, True]:
        b = pw.chromium.launch(
            executable_path=os.environ.get("CHROME"), args=["--no-sandbox"]
        )
        url = Path("dist/index.html").absolute().as_uri()
        if local:
            import sys

            for k in ["dist", "backend"]:
                shutil.copytree(k, Path(tmp) / k)
            shutil.copy("server.py", tmp)
            server = subprocess.Popen([sys.executable, "server.py"], cwd=tmp)
            time.sleep(2)
            url = "http://127.0.0.1:8787"
        try:
            p = b.new_page()
            p.set_default_timeout(40000)
            errors = []
            p.on("pageerror", lambda e: errors.append(str(e)))
            p.goto(url)

            def click(text):
                p.get_by_role("button", name=text, exact=True).first.click()

            def save():
                click("Approve plan")
                p.get_by_role("dialog").wait_for(state="hidden")

            def n(num):
                expect(p.locator(".amount strong")).to_have_text(
                    str(num), timeout=40000
                )

            p.get_by_text("Round tables", exact=True).click()
            n(100)
            for k, num in [
                ("Confirm VVIPs", 110),
                ("Kapoor family", 116),
                ("Wheelchair RSVP", 117),
                ("Confirm remaining", 400),
            ]:
                click("Update RSVPs")
                p.get_by_text(k, exact=False).first.click()
                expect(p.locator(".metrics strong").nth(1)).to_have_text(
                    "0", timeout=40000
                )
                save()
                n(num)
            print("400 seated, stable", url, flush=True)
            n(400)
            click("History")
            click("Compare & restore")
            save()
            click("Seating plan")
            n(117)
            click("Guests")
            p.get_by_placeholder("Search name, family, table or ID").fill("G001")
            click("Meera Sharma")
            click("Check in")
            save()
            click("Check-in")
            p.get_by_placeholder("Search name, family, table or ID").fill("G001")
            click("Undo arrival")
            save()
            click("Seating plan")
            click("Edit venue")
            click("Pillar")
            p.locator(".floor").first.click(position={"x": 10, "y": 10}, force=True)
            click("Cancel")
            click("Edit venue")
            click("Generate layout")
            click("Review layout")
            save()
            n(117)
            click("Lock and return home")
            click("Create event")
            p.get_by_label("Event name").fill("Test wedding")
            p.get_by_label("Venue", exact=True).fill("Test hall")
            p.get_by_label("Expected guests").fill("72")
            click("Continue")
            click("Continue")
            p.get_by_label("Seating arrangement").select_option("Mixed")
            p.get_by_label("Rectangle", exact=True).check()
            p.get_by_label("Rectangle size by").select_option("Dimensions")
            p.get_by_label("Length (m)", exact=True).fill("7.8")
            p.get_by_label("Chairs per row").fill("7")
            click("Set passcode")
            p.get_by_label("Event passcode", exact=True).fill("sample demo 123")
            click("Create and open event")
            n(0)
            click("Lock and return home")
            p.get_by_label("Search occasions").fill("wedding hall")
            click("RSVP")
            p.get_by_label("Your full name").fill("Visitor")
            p.get_by_label("I need a wheelchair place").check()
            click("Send RSVP")
            click("Done")
            p.reload()
            click("Manage")
            p.get_by_label("Event passcode", exact=True).fill("bad-passcode")
            click("Unlock event")
            expect(p.get_by_role("alert")).to_contain_text("Incorrect")
            p.get_by_label("Event passcode", exact=True).fill("sample demo 123")
            click("Unlock event")
            n(0)
            p.locator("button.rsvp").click()
            click("Add as new guest")
            save()
            n(1)
            print("Event, passcode, search, RSVP passed", url, flush=True)
            click("Edit venue")
            p.get_by_label("Width (m)", exact=True).fill("40")
            p.get_by_label("Width (m)", exact=True).blur()
            expect(p.locator(".measure")).to_contain_text("40 × 40")
            v = p.locator(".floor").first.get_attribute("viewBox").split()
            assert v[2] == v[3]
            a, second = p.locator(".floor").first.locator(".table").all()[:2]
            start = a.get_attribute("transform")
            r1 = a.bounding_box()
            r2 = second.bounding_box()
            p.mouse.move(r1["x"] + r1["width"] / 2, r1["y"] + r1["height"] / 2)
            p.mouse.down()
            p.mouse.move(r2["x"] + r2["width"] / 2, r2["y"] + r2["height"] / 2, steps=6)
            p.mouse.up()
            expect(p.get_by_role("alert")).to_contain_text("Moved back")
            assert start == a.get_attribute("transform")
            click("Back to venue")
            p.get_by_text("Describe your venue").click()
            p.get_by_label("Venue description").fill(
                "Stage in the centre, wall behind it, restricted area 5 x 4 at top left"
            )
            click("Apply description")
            expect(p.locator(".natural").first).to_contain_text("Draft updated")
            expect(p.locator(".floor").first).to_contain_text("RESTRICTED")
            click("Review layout")
            save()
            n(1)
            print("Square, snapback, venue commands passed", url, flush=True)
            click("Check-in")
            click("Walk-in")
            p.get_by_label("Full name").fill("Test Guest")
            click("Review changes")
            save()
            click("Seating plan")
            n(2)
            assert not errors, errors
            print(
                "Reopen, restore, arrival, edit, setup, walk-in passed", url, flush=True
            )
        except Exception:
            if not p.is_closed():
                print(errors, p.locator("body").inner_text()[:1000])
            raise
        finally:
            if local:
                server.terminate()
                server.wait()
            b.close()
