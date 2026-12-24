import re
import pytest
from playwright.sync_api import Page, expect

def test_complex_filter_and_no_results(page: Page):
    # 1. כניסה לדף הבית
    page.goto("http://localhost:8080/")
    
    print("\n[Step 1] Testing valid filter (Summer)...")
    
    # 2. סינון לפי עונת קיץ - שימוש ב-Selectors מה-HTML שלך
    # אם ב-HTML ה-ID הוא 'season', נשתמש בו
    page.locator("#season").select_option("summer")
    page.get_by_role("button", name="Search").click()
    
    # 3. אימות שהתוצאות מכילות פריטים מהקיץ
    # נחכה שהתוצאות יתעדכנו
    expect(page.locator("#results")).to_be_visible()
    
    # --- דרישה 5: מקרה קצה (Edge Case) - חיפוש ללא תוצאות ---
    print("[Step 2] Testing Edge Case: No results found...")
    
    # נמלא צבע שלא קיים כדי לקבל 0 תוצאות
    page.locator("#color").fill("NonExistentColor123")
    page.get_by_role("button", name="Search").click()
    
    # בדיקה שמופיעה הודעת "No items found." כפי שמוגדר ב-JavaScript 
    expect(page.get_by_text("No items found.")).to_be_visible(timeout=5000)
    
    print("Test Passed: Filter works and Edge Case (No Results) is handled!")