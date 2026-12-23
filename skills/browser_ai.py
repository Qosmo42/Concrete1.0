"""
Ask a web AI (Claude / ChatGPT / Gemini) through the logged-in automation browser.
Selectors change when the sites update -- if one stops matching, open the site,
press F12, inspect the input box / response, and update PROVIDER_SELECTORS.
"""
import time

import config

PROVIDER_SELECTORS = {
    "claude": {"input": "div[contenteditable='true']", "response": "div.font-claude-message, div[data-is-streaming]"},
    "chatgpt": {"input": "#prompt-textarea", "response": "div[data-message-author-role='assistant']"},
    "gemini": {"input": "div.ql-editor", "response": "div.model-response-text, message-content"},
}


def ask_web_ai(provider, prompt):
    provider = (provider or config.DEFAULT_AI_PROVIDER).lower()
    if provider not in config.AI_PROVIDER_URLS:
        return {"success": False, "error": f"I only know these AIs: {', '.join(config.AI_PROVIDER_URLS)}."}
    sel = PROVIDER_SELECTORS[provider]
    try:
        from selenium.webdriver.common.by import By
        from selenium.webdriver.common.keys import Keys
        from selenium.webdriver.support import expected_conditions as EC
        from selenium.webdriver.support.ui import WebDriverWait
        from skills.browser_session import get_driver
        driver = get_driver()
        driver.get(config.AI_PROVIDER_URLS[provider])
        box = WebDriverWait(driver, 25).until(EC.presence_of_element_located((By.CSS_SELECTOR, sel["input"])))
        box.click()
        box.send_keys(prompt)
        box.send_keys(Keys.RETURN)
        time.sleep(4)
        last, stable = "", 0
        for _ in range(90):                          # up to ~90 s; stop when text stops growing
            els = driver.find_elements(By.CSS_SELECTOR, sel["response"])
            text = els[-1].text if els else ""
            if text and text == last:
                stable += 1
                if stable >= 4:
                    break
            else:
                stable = 0
            last = text
            time.sleep(1)
        if not last:
            return {"success": False, "error": f"I couldn't read a reply from {provider}. You may need to log in "
                                               "in the automation browser window once."}
        return {"success": True, "output": last, "topic": prompt[:60]}
    except Exception as e:
        return {"success": False, "error": f"Couldn't use {provider}: {str(e).splitlines()[0][:150]}"}
