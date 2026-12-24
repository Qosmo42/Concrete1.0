"""Run actual Chromium UI assertions on a disposable checkout fixture.
Expected injected failures are observations, not a failing test harness.
A browser/navigation/locator exception invalidates the run; never fabricate PASS.
"""
from pathlib import Path
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from threading import Thread
from functools import partial
from hashlib import sha256
from importlib.metadata import version
import argparse, json, os
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[2]
APP = ROOT / 'docs/release-lab/index.html'
CONTRACT = Path(__file__).with_name('contract.json')
SPEC = json.loads(CONTRACT.read_text())

def login(page, password):
    page.get_by_label('Email', exact=True).fill('qa@example.test')
    page.get_by_label('Password', exact=True).fill(password)
    page.get_by_role('button', name='Sign in', exact=True).click()

def current_login(page):
    return page.locator('#login-status').inner_text()

def observations(page, rule):
    if rule == 'R1':
        login(page, 'wrong-password'); bad = current_login(page)
        page.get_by_role('button', name='Reset synthetic session').click()
        login(page, 'qa-lab-only'); good = current_login(page)
        return {'invalidLoginStatus':bad,'validLoginStatus':good}, {'invalidLoginStatus':'Invalid credentials','validLoginStatus':'Signed in'}
    login(page, 'qa-lab-only'); expect(page.locator('#login-status')).to_have_text('Signed in')
    page.get_by_role('button', name='Place test order').click()
    expect(page.get_by_test_id('order-id')).to_have_text('QA-ORDER-001')
    if rule == 'R2':
        page.reload(); expect(page.locator('#login-status')).to_have_text('Signed in')
        actual_id = page.get_by_test_id('order-id').inner_text() if page.locator('#invoice').is_visible() else None
        return {'orderIdAfterReload':actual_id}, {'orderIdAfterReload':'QA-ORDER-001'}
    return {'checkoutTotal':page.get_by_test_id('checkout-total').inner_text(),'invoiceTotal':page.get_by_test_id('invoice-total').inner_text()}, {'checkoutTotal':'€27.50','invoiceTotal':'€27.50'}

def run(output):
    class Quiet(SimpleHTTPRequestHandler):
        def log_message(self,*args): pass
    server=ThreadingHTTPServer(('127.0.0.1',0),partial(Quiet,directory=str(ROOT/'docs')))
    Thread(target=server.serve_forever,daemon=True).start()
    source_digest=sha256(APP.read_bytes()).hexdigest()
    contract_digest=sha256(CONTRACT.read_bytes()).hexdigest()
    rows=[]
    try:
        with sync_playwright() as p:
            browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'),args=['--no-sandbox','--disable-dev-shm-usage'])
            browser_version=browser.version
            for build, expected_by_rule in SPEC['builds'].items():
                for rule, expected_status in expected_by_rule.items():
                    ctx=browser.new_context()
                    page=ctx.new_page(); errors=[]
                    page.on('pageerror',lambda e: errors.append(str(e)))
                    try:
                        # Each requirement gets a fresh context. No shared cookies/storage.
                        response=page.goto(f'http://127.0.0.1:{server.server_port}/release-lab/?build={build}')
                        assert response and response.ok, f'Navigation failed for {build}'
                        expect(page.locator('#revision')).to_have_text(build)
                        actual, expected=observations(page,rule)
                        assert not errors, f'Page errors: {errors}'
                        status='PASS' if actual==expected else 'FAIL'
                        assert status==expected_status, (build,rule,status,expected_status,actual)
                        rows.append({'release':'DEMO-42','revision':build,'id':rule,'status':status,'observed':actual,'expected':expected})
                    finally: ctx.close()
            browser.close()
    finally:
        server.shutdown(); server.server_close()
    report={'schema':1,'kind':'actual Playwright Chromium assertions, synthetic app','playwrightVersion':version('playwright'),'browserVersion':browser_version,'appSha256':source_digest,'contractSha256':contract_digest,'rows':rows}
    output.parent.mkdir(parents=True,exist_ok=True)
    output.write_text(json.dumps(report,indent=2,ensure_ascii=False)+'\n')
    print(f'PASS: {len(rows)} actual Playwright UI observations; {sum(r["status"]=="FAIL" for r in rows)} intended defects detected.')
    print(json.dumps(report,ensure_ascii=False))

if __name__=='__main__':
    parser=argparse.ArgumentParser(); parser.add_argument('--out',type=Path,default=ROOT/'results/release-lab/playwright-receipts.json')
    run(parser.parse_args().out)
