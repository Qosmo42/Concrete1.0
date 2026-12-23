"""
One shared Selenium Chrome with its own persistent profile (so you log in to
Claude / ChatGPT / WhatsApp Web ONCE in that window and stay logged in).
Note: this is a separate Chrome profile from your everyday one.
"""
import config

_driver = None


def get_driver():
    global _driver
    if _driver is not None:
        try:
            _ = _driver.title                      # still alive?
        except Exception:
            _driver = None
    if _driver is None:
        from selenium import webdriver
        from selenium.webdriver.chrome.options import Options
        options = Options()
        options.add_argument(f"--user-data-dir={config.CHROME_PROFILE_DIR}")
        options.add_argument("--profile-directory=Default")
        options.add_argument("--disable-notifications")
        options.add_experimental_option("excludeSwitches", ["enable-logging"])
        _driver = webdriver.Chrome(options=options)    # Selenium Manager fetches the driver itself
    return _driver


def quit_driver():
    global _driver
    if _driver is not None:
        try:
            _driver.quit()
        except Exception:
            pass
        _driver = None
