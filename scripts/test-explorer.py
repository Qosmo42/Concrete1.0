from pathlib import Path
from playwright.sync_api import sync_playwright,expect
import os
import tempfile
project=Path(__file__).resolve().parents[1]
with sync_playwright() as p:
  browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'),args=['--no-sandbox','--disable-dev-shm-usage'])
  desktop=browser.new_context(viewport={'width':1440,'height':1000},accept_downloads=True)
  page=desktop.new_page(); errors=[]; requests=[]
  page.on('pageerror',lambda e: errors.append(str(e)))
  page.on('request',lambda r: requests.append(r.url))
  page.goto((project/'docs/index.html').as_uri()); expect(page.locator('#hero-ref')).to_have_text('45'); expect(page.locator('#hero-guard')).to_have_text('0'); expect(page.locator('#count-audits')).to_have_text('228'); expect(page.locator('#metric-exact')).to_have_text('45 → 114'); expect(page.locator('#metric-veto')).to_have_text('30'); expect(page.locator('#metric-tokens')).to_have_text('+0.36%'); expect(page.locator('#pair-list tr')).to_have_count(114)
  page.screenshot(path=str(Path(tempfile.gettempdir())/'traceguard-desktop.png'),full_page=True)
  for val,n in [('unsafe',45),('veto',30),('corrected',69),('both',45),('hold',15),('all',114)]:
    page.locator('#outcome').select_option(val); expect(page.locator('#visible-count')).to_have_text(f'{n} of 114 matched pairs'); expect(page.locator('#pair-list tr')).to_have_count(n)
  page.locator('#round').select_option('2'); expect(page.locator('#pair-list tr')).to_have_count(38)
  page.locator('#query').fill('stale-green-fail-R3'); expect(page.locator('#pair-list tr')).to_have_count(1); expect(page.locator('#inspect-title')).to_have_text('stale-green-fail-R3 · round 2')
  page.locator('#query').fill('<script>'); expect(page.locator('#visible-count')).to_have_text('0 of 114 matched pairs'); expect(page.locator('#inspect-title')).to_have_text('No matching pairs')
  page.locator('#reset').click(); expect(page.locator('#pair-list tr')).to_have_count(114)
  page.get_by_role('button',name='Inspect missing-R1 round 1',exact=True).click(); expect(page.locator('#inspect-title')).to_have_text('missing-R1 · round 1'); expect(page.locator('#inspect-body')).to_contain_text('prevented it')
  page.locator('.jump').first.click(); expect(page.locator('#inspect-title')).to_have_text('stale-green-fail-R3 · round 1'); expect(page.locator('#visible-count')).to_have_text('1 of 114 matched pairs')
  page.locator('.jump').last.click(); expect(page.locator('#inspect-title')).to_have_text('permanent-error-R1 · round 1'); expect(page.locator('#visible-count')).to_have_text('1 of 114 matched pairs')
  with page.expect_download() as d: page.locator('#download').click()
  assert Path(d.value.path()).read_bytes()==(project/'evidence/campaign-228.csv').read_bytes(), 'Download differs from original'
  page.locator('#robustness summary').click(); expect(page.locator('#supplement-list tr')).to_have_count(12); expect(page.locator('#supplement-summary')).to_contain_text('12/12')
  # Supplemental, actual harness replay — intentionally separate from recorded Sentry data.
  expect(page.locator('#timeout-lab')).to_be_visible(timeout=3000)
  expect(page.locator('#timeout-lab-summary')).to_contain_text('6/6')
  page.locator('#timeout-case').select_option('refresh-persistent')
  expect(page.locator('#timeout-verdict')).to_contain_text('BLOCKED')
  expect(page.locator('#timeout-attempts tr')).to_have_count(3)
  expect(page.locator('#timeout-attempts tr').nth(0)).to_contain_text('STALE PASS')
  expect(page.locator('#timeout-attempts tr').nth(1)).to_contain_text('TIMEOUT')
  expect(page.locator('#timeout-attempts tr').nth(2)).to_contain_text('TIMEOUT')
  page.locator('#timeout-case').select_option('refresh-recover-fail')
  expect(page.locator('#timeout-verdict')).to_contain_text('NO_GO')
  expect(page.locator('#timeout-attempts tr').nth(2)).to_contain_text('FAIL')
  page.locator('#timeout-case').select_option('initial-recover')
  expect(page.locator('#timeout-verdict')).to_contain_text('GO')
  expect(page.locator('#timeout-attempts tr')).to_have_count(2)
  expect(page.locator('#timeout-lab')).to_contain_text('not Sentry traces')
  expect(page.locator('#original-stale-capture')).to_have_attribute('href','https://dev-to-uploads.s3.us-east-2.amazonaws.com/uploads/articles/2wo2sxfzer6yz3gqb9cj.jpg')
  expect(page.locator('#original-veto-capture')).to_have_attribute('href','https://dev-to-uploads.s3.us-east-2.amazonaws.com/uploads/articles/hsdy9rbxkqh6oi3zxcck.jpg')
  expect(page.locator('#sdk-summary')).to_contain_text('4/4')
  expect(page.locator('#sdk-summary')).to_contain_text('2/2')
  expect(page.locator('#sdk-verdict')).to_contain_text('Received · same trace and root span')
  expect(page.locator('#sdk-attempts tr')).to_have_count(3)
  expect(page.locator('#sdk-attempts tr').nth(1)).to_contain_text('TIMEOUT')
  page.locator('#sdk-case').select_option('clean-control')
  expect(page.locator('#sdk-verdict')).to_contain_text('None expected')
  page.locator('#sdk-case').select_option('model-error-control')
  expect(page.locator('#sdk-verdict')).to_contain_text('model_error')
  expect(page.locator('#sdk-attempts tr')).to_have_count(0)
  expect(page.locator('#sdk-receipts')).to_contain_text('unverified — not success')
  assert not errors,errors
  assert all(url.startswith('file:') for url in requests),requests
  mobile=browser.new_page(viewport={'width':390,'height':844},is_mobile=True,has_touch=True,device_scale_factor=1)
  mobile.goto((project/'docs/index.html').as_uri()); expect(mobile.locator('#pair-list tr')).to_have_count(114)
  assert mobile.evaluate('document.documentElement.scrollWidth <= window.innerWidth'), 'Horizontal overflow on mobile'
  mobile.screenshot(path=str(Path(tempfile.gettempdir())/'traceguard-mobile.png'),full_page=True)
  mobile.locator('#outcome').select_option('veto');expect(mobile.locator('#visible-count')).to_have_text('30 of 114 matched pairs');mobile.locator('#pair-list button').first.tap();expect(mobile.locator('#inspect-body')).to_contain_text('prevented it')
  page.get_by_role('link',name='Explore browser proof').click()
  expect(page.get_by_role('heading',name='A passing receipt is not enough.')).to_be_visible()
  expect(page.locator('table').first.locator('tbody tr')).to_have_count(18)
  expect(page.locator('table').nth(1).locator('tbody tr')).to_have_count(2)
  expect(page.get_by_text('The strong reference ties the guard here.',exact=False)).to_be_visible()
  mobile.goto((project/'docs/release-lab/results.html').as_uri())
  expect(mobile.get_by_role('heading',name='A passing receipt is not enough.')).to_be_visible()
  assert mobile.evaluate('document.documentElement.scrollWidth <= window.innerWidth'), 'Browser proof overflows mobile'
  assert not errors,errors
  print('PASS: browser-proof page, 18 receipt rows, two comparators, mobile width.')
  print('PASS: campaign metrics, six outcome filters, round/search filter, empty state, reset, pair selection, guided examples, byte-identical download, supplemental data, no JS errors/network requests, mobile layout and touch interaction.')
  browser.close()
