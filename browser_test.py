"""Local Edge integration test, real inference with synthetic inputs only."""
from threading import Thread
from playwright.sync_api import sync_playwright
from werkzeug.serving import make_server
from app import app
import os

server=make_server('127.0.0.1',0,app)
Thread(target=server.serve_forever,daemon=True).start()
with sync_playwright() as p:
    b=p.chromium.launch(channel='msedge',headless=True)
    page=b.new_page(viewport={'width':1280,'height':920})
    page.set_default_timeout(30000)
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.goto(f'http://127.0.0.1:{server.server_port}')
    def shot(name):
        if os.getenv('CHECK_LAYOUT'):
            page.screenshot(path='../.venv/'+name+'.png',full_page=True)
    page.wait_for_selector('#decision')
    shot('home')
    page.click('#add')
    page.fill('#name','測試會議')
    page.select_option('#day',index=5)
    page.fill('#from','11:00')
    assert page.is_disabled('#save') and '30 分鐘' in page.inner_text('#problem')
    page.click('#alternative')
    assert page.input_value('#from')=='12:00'
    page.click('#save')
    page.wait_for_selector('#decision')
    page.click('[data-edit="2"]')
    page.fill('#from','11:40')
    assert '交通' in page.inner_text('#problem') and page.is_disabled('#save')
    page.click('#cancel')
    page.click('[data-remove="2"]')
    page.click('#quick')
    page.click('#trySpeech')
    page.click('#parse')
    page.wait_for_selector('#drafts button')
    assert page.locator('#drafts button').count()==2
    page.locator('#drafts button').first.click()
    assert page.is_disabled('#save')
    page.click('#cancel')
    page.click('#notice')
    for cost,end in [('250','16:00'),('480','16:30')]:
        if cost=='480':
            page.fill('#post',page.input_value('#post').replace('250','480').replace('16:00',end))
            assert not page.is_visible('#analysis')
        page.click('#analyze')
        page.wait_for_selector('#analysis')
        print(page.inner_text('#loading'),page.inner_text('#evidence'))
        assert cost in page.input_value('#fee') and page.input_value('#end')==end
        assert '測試甲' not in page.inner_text('#evidence')
    page.click('#include')
    assert page.is_visible('#err')
    page.check('#checked')
    page.click('#include')
    page.wait_for_selector('#decision')
    with page.expect_download() as download:
        page.click('#solve')
    assert download.value.path().read_text(encoding='utf8').count('BEGIN:VEVENT')==3
    assert page.locator('#calendar b').count()==3
    print(page.inner_text('#calendar'))
    shot('results')
    page.click('#no')
    page.select_option('#gap','60')
    page.wait_for_selector('#missing')
    assert '期末複習' in page.inner_text('#missing')
    page.click('#events')
    page.fill('#query','音樂市集')
    page.click('#search')
    page.wait_for_function("document.querySelectorAll('article').length===3")
    assert '巷口手作聚' in page.inner_text('#cards')
    page.uncheck('#fair')
    assert '聖誕生活節' in page.inner_text('#cards')
    page.click('#next')
    assert not page.locator('.entry').count()
    page.click('#prev')
    assert page.locator('.entry').count()==3
    page.set_viewport_size({'width':390,'height':844})
    assert page.evaluate('document.body.scrollWidth<=innerWidth')
    page.once('dialog',lambda d:d.accept())
    page.click('#reset')
    page.click('#add')
    page.fill('#name','自訂任務')
    page.click('#form .primary')
    page.wait_for_selector('#decision')
    assert '自訂任務' in page.inner_text('#calendar')
    page.click('#events')
    page.click('#all')
    page.wait_for_function("document.querySelectorAll('article button').length===23")
    assert page.locator('article a').count()==8
    page.click('#official')
    page.wait_for_function("document.querySelectorAll('article').length===8")
    assert page.evaluate('document.body.scrollWidth<=innerWidth')
    def analyze_card(title):
        card=page.locator('article').filter(has_text=title).first
        url=card.locator('a').get_attribute('href')
        card.locator('button').click()
        page.wait_for_selector('#analysis')
        print(title,page.inner_text('#evidence'),flush=True)
        assert page.locator('#reference a').get_attribute('href')==url
        assert page.evaluate('document.body.scrollWidth<=innerWidth')
        return url
    analyze_card('高雄聖誕生活節')
    assert page.is_disabled('#include')
    assert page.input_value('#fee')==''
    page.click('#events')
    url=analyze_card('國樂讓您輕鬆聽')
    assert not page.is_disabled('#include')
    assert page.input_value('#fee')=='免費入場'
    page.fill('#when','2026-12-19')
    page.fill('#start','17:00')
    page.fill('#end','18:00')
    page.check('#checked')
    page.click('#include')
    page.wait_for_selector('#calendar a')
    assert page.locator('#calendar a').get_attribute('href')==url
    page.click('#events')
    analyze_card('高流聖誕趴')
    assert page.input_value('#fee')==page.input_value('#org')==''
    page.fill('#when','2026-12-25')
    page.click('#jump')
    assert page.is_visible('#analysis') and page.input_value('#when')=='2026-12-25'
    page.click('#events')
    page.click('#mock')
    page.wait_for_function("document.querySelectorAll('article').length===15")
    assert not page.locator('article a').count()
    page.click('#notice')
    page.fill('#url','javascript:invalid')
    page.click('#analyze')
    assert page.is_visible('#err') and not page.locator('#context a').count()
    page.click('#newPost')
    assert page.input_value('#url')==page.input_value('#post')==''
    page.fill('#post','校園讀書會。2026-12-26 13:00-15:00。')
    page.fill('#url','https://example.org/activity')
    page.click('#analyze')
    page.wait_for_selector('#analysis')
    assert page.locator('#reference a').get_attribute('href')=='https://example.org/activity'
    assert not errors,errors
    b.close()
server.shutdown()
print('PASS')
