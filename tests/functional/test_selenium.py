import os
import time
from pathlib import Path

import pytest
from selenium import webdriver
from selenium.webdriver.chrome.options import Options
from selenium.webdriver.common.by import By
from selenium.webdriver.support import expected_conditions as EC
from selenium.webdriver.support.ui import WebDriverWait

BASE_URL = os.getenv("GATEWAY_URL", "http://localhost:5000")
SCREENSHOT_DIR = Path(os.getenv("SCREENSHOT_DIR", "test-reports/screenshots"))


@pytest.fixture(scope="session")
def driver():
    options = Options()
    options.add_argument("--headless=new")
    options.add_argument("--no-sandbox")
    options.add_argument("--disable-dev-shm-usage")
    options.add_argument("--window-size=1365,900")
    remote_url = os.getenv("SELENIUM_REMOTE_URL")
    if remote_url:
        chrome = webdriver.Remote(command_executor=remote_url, options=options)
    else:
        chrome = webdriver.Chrome(options=options)
    yield chrome
    chrome.quit()


@pytest.fixture(autouse=True)
def screenshot_on_failure(request, driver):
    yield
    report = getattr(request.node, "rep_call", None)
    if report is not None and report.failed:
        SCREENSHOT_DIR.mkdir(parents=True, exist_ok=True)
        driver.save_screenshot(str(SCREENSHOT_DIR / f"FAILED-{request.node.name}.png"))


def test_home_page_and_products(driver):
    driver.get(BASE_URL)
    WebDriverWait(driver, 45).until(EC.presence_of_element_located((By.TAG_NAME, "h1")))
    assert "CampusMart Microservices" in driver.page_source
    WebDriverWait(driver, 45).until(lambda d: "Wireless Mouse" in d.page_source)
    assert "Gateway:" in driver.find_element(By.ID, "health").text


def test_register_and_place_order(driver):
    driver.get(BASE_URL)
    suffix = str(int(time.time()))
    email = driver.find_element(By.ID, "email")
    email.clear()
    email.send_keys(f"kamal{suffix}@example.com")
    # Wait until every backend service reports ok before registering; on a
    # small CI host the first register call can otherwise race service warm-up.
    WebDriverWait(driver, 45).until(
        lambda d: d.find_element(By.ID, "health").text.count("ok") >= 4
    )
    driver.find_element(By.ID, "registerBtn").click()
    try:
        WebDriverWait(driver, 45).until(lambda d: "Registered user ID" in d.find_element(By.ID, "registerResult").text)
    except Exception:
        # One retry with a fresh email guards against a slow first response.
        suffix = str(int(time.time()))
        email = driver.find_element(By.ID, "email")
        email.clear()
        email.send_keys(f"kamal{suffix}@example.com")
        driver.find_element(By.ID, "registerBtn").click()
        WebDriverWait(driver, 45).until(lambda d: "Registered user ID" in d.find_element(By.ID, "registerResult").text)
    driver.find_element(By.ID, "orderBtn").click()
    WebDriverWait(driver, 45).until(lambda d: "confirmed" in d.find_element(By.ID, "orderResult").text)
