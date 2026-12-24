import re
import pytest
from playwright.sync_api import Page, expect

# --- טסט 1: המסלול התקין (התחברות והתנתקות) ---
def test_login_and_logout_success(page: Page):
    page.goto("http://localhost:8080/")
    
    # 1. פתיחת המודל
    page.get_by_role("button", name=re.compile("Login", re.IGNORECASE)).first.click()
    
    # 2. הזנת פרטי התחברות
    page.locator("#log-email").fill("ci_login_test@example.com")
    page.locator("#log-password").fill("Test-Only-Pass-123")
    
    # 3. אישור הודעת ההצלחה (ה-Alert)
    page.once("dialog", lambda dialog: dialog.accept())
    page.locator("#login-form").get_by_role("button", name="Login").click()
    
    # 4. אימות שהתחברנו (הכפתור השתנה ל"התנתק")
    expect(page.get_by_role("button", name="התנתק")).to_be_visible()
    
    # 5. התנתקות ובדיקה שחזרנו למצב ההתחלתי
    page.once("dialog", lambda dialog: dialog.accept()) # אישור alert התנתקות
    page.get_by_role("button", name="התנתק").click()
    expect(page.get_by_role("button", name=re.compile("Login", re.IGNORECASE)).first).to_be_visible()
    print("Happy Path Passed: Login and Logout work!")

# --- טסט 2: מקרה קצה (Edge Case) - סיסמה שגויה ---
def test_login_wrong_password_edge_case(page: Page):
    page.goto("http://localhost:8080/")
    page.get_by_role("button", name=re.compile("Login", re.IGNORECASE)).first.click()
    
    # הזנת מייל נכון אבל סיסמה שגויה
    page.locator("#log-email").fill("ci_login_test@example.com")
    page.locator("#log-password").fill("wrong_password_123")
    
    # תפיסת הודעת השגיאה ב-Alert
    def handle_dialog(dialog):
        print(f"Captured error message: {dialog.message}")
        assert "שגיאה" in dialog.message or "error" in dialog.message.lower()
        dialog.dismiss()

    page.once("dialog", handle_dialog)
    page.locator("#login-form").get_by_role("button", name="Login").click()
    
    # וידוא שעדיין רואים את כפתור ה-Login (כי לא הצלחנו להיכנס)
    expect(page.get_by_role("button", name="התנתק")).not_to_be_visible()
    print("Edge Case Passed: System blocked wrong password!")
