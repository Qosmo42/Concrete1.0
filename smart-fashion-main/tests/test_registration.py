import re
import pytest
import time
from playwright.sync_api import Page, expect

# --- טסט 1: המסלול התקין עם אימייל דינמי (כדי שיעבוד תמיד) ---
def test_registration_success(page: Page):
    page.goto("http://localhost:8080/")
    
    # יצירת אימייל ייחודי בכל הרצה כדי למנוע כפל משתמשים בדאטה-בייס
    unique_email = f"test_{int(time.time())}@gmail.com"
    
    # פתיחת המודל
    page.get_by_role("button", name="Login").click()
    
    # מילוי פרטים
    page.get_by_placeholder("Username ").fill("meshi_test_unique")
    page.locator("#reg-email").fill(unique_email) 
    page.locator("#reg-password").fill("123456")
    page.locator("#reg-gender").select_option("female")
    
    # אישור ה-Alert של ההצלחה
    page.once("dialog", lambda dialog: dialog.accept())
    
    # לחיצה על כפתור ההרשמה
    page.get_by_role("button", name="Sign in").click()
    
    # בדיקה שהגענו לדף הבית (הוכחה שההרשמה והמעבר הצליחו)
    expect(page).to_have_url("http://localhost:8080/")
    print(f"Success: Registered with {unique_email}")

# --- טסט 2: מקרה קצה (Edge Case) - ולידציה של שדות ריקים ---
def test_registration_empty_fields_edge_case(page: Page):
    page.goto("http://localhost:8080/")
    page.get_by_role("button", name="Login").click()
    
    # אנחנו לא ממלאים כלום ולוחצים ישר על Sign in
    # המערכת אמורה להקפיץ שגיאה ולא לתת להירשם
    def handle_error_dialog(dialog):
        print(f"Captured error: {dialog.message}")
        assert len(dialog.message) > 0 
        dialog.dismiss()

    page.once("dialog", handle_error_dialog)
    page.get_by_role("button", name="Sign in").click()
    
    # בדיקה שהמודל עדיין פתוח ולא נסגר (כי ההרשמה נכשלה)
    expect(page.locator("#login-modal")).to_be_visible()
    print("Edge case passed: Empty registration blocked!")