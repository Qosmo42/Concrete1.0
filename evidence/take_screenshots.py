import time
from selenium import webdriver
from selenium.webdriver.chrome.options import Options
from selenium.webdriver.common.by import By
from selenium.webdriver.support import expected_conditions as EC
from selenium.webdriver.support.ui import WebDriverWait

opts = Options()
for a in ["--headless=new","--no-sandbox","--disable-dev-shm-usage","--window-size=1500,1000"]:
    opts.add_argument(a)
d = webdriver.Chrome(options=opts)
try:
    d.get("http://localhost:5000")
    WebDriverWait(d, 15).until(lambda x: "Wireless Mouse" in x.page_source)
    time.sleep(1)
    d.save_screenshot("evidence/screenshots/01-gateway-home.png")
    email = d.find_element(By.ID, "email"); email.clear(); email.send_keys(f"shot{int(time.time())}@example.com")
    d.find_element(By.ID, "registerBtn").click()
    WebDriverWait(d, 15).until(lambda x: "Registered user ID" in x.find_element(By.ID, "registerResult").text)
    d.find_element(By.ID, "orderBtn").click()
    WebDriverWait(d, 15).until(lambda x: "confirmed" in x.find_element(By.ID, "orderResult").text)
    time.sleep(1)
    d.save_screenshot("evidence/screenshots/02-gateway-order-confirmed.png")
    d.get("http://localhost:9090/targets")
    time.sleep(3)
    d.save_screenshot("evidence/screenshots/03-prometheus-targets.png")
    d.get("http://localhost:9090/graph?g0.expr=sum%20by%20(endpoint)%20(rate(gateway_requests_total%5B1m%5D))&g0.tab=0&g0.stacked=0&g0.range_input=15m")
    time.sleep(4)
    d.save_screenshot("evidence/screenshots/04-prometheus-graph.png")
    d.get("http://localhost:3000/login")
    WebDriverWait(d, 15).until(EC.presence_of_element_located((By.NAME, "user")))
    d.find_element(By.NAME, "user").send_keys("admin")
    d.find_element(By.NAME, "password").send_keys("admin")
    d.find_element(By.CSS_SELECTOR, "button[type='submit']").click()
    time.sleep(3)
    d.get("http://localhost:3000/d/campusmart-overview/campusmart-microservices-overview?orgId=1&refresh=5s&kiosk")
    time.sleep(8)
    d.save_screenshot("evidence/screenshots/05-grafana-dashboard.png")
    print("screenshots done")
finally:
    d.quit()
