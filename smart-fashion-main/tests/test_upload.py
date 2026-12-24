import re
import pytest
from playwright.sync_api import Page, expect

def test_upload_item_flow(page: Page):
    page.goto("http://localhost:8080/")
    
    # פתיחת המודל
    page.locator("#show-upload-modal-btn").click()
    
    # מילוי פרטים (IDs מדויקים מה-JS שלך)
    page.locator("#upload-name").fill("חולצה חגיגית")
    page.locator("#upload-type").select_option("top")
    page.locator("#upload-color").fill("לבן")
    
    # העלאת תמונה
    page.set_input_files("#upload-image", {
        "name": "test.jpg",
        "mimeType": "image/jpeg",
        "buffer": b"fake_image_content"
    })

    # אישור ה-Alert שקופץ בסוף
    page.once("dialog", lambda dialog: dialog.dismiss()) 

    # לחיצה על כפתור השליחה
    print("Submitting form...")
    page.locator("#upload-form button[type='submit']").click()
    
    # ה-Assertion : 
    # לפי הקוד , המודל נסגר רק אם res.ok הוא true.
    # אז נבדוק שהמודל נהיה מוסתר (hidden)
    print("Verifying modal closed (Success indicator)...")
    expect(page.locator("#upload-item-modal")).to_be_hidden(timeout=10000)
    
    print("Success! Item uploaded and modal closed.")

def test_upload_empty_name_validation(page: Page):
    page.goto("http://localhost:8080/")
    page.locator("#show-upload-modal-btn").click()
    page.once("dialog", lambda dialog: dialog.dismiss())
    page.locator("#upload-form button[type='submit']").click()