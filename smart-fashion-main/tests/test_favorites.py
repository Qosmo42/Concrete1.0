import re
import pytest
from playwright.sync_api import Page, expect

def test_favorites_full_flow(page: Page):
    # 1. כניסה לאתר
    page.goto("http://localhost:8080/")
    
    # 2. בדיקת מצב התחלתי - המונה על 0
    print("\n[Step 1] Checking initial state: Favorites count should be 0")
    expect(page.get_by_role("button", name=re.compile(r"My Favorites \(0\)"))).to_be_visible()

    # 3. הוספת פריט (חולצת טי כחולה)
    print("[Step 2] Adding item to favorites...")
    # טיפול בדיאלוגים (Alerts)
    page.once("dialog", lambda dialog: dialog.dismiss())
    
    # איתור כרטיס המוצר לפי מילת מפתח והקלקה על כפתור ההוספה
    item_card = page.locator("div").filter(has_text=re.compile(r"כחולה"))
    item_card.get_by_role("button").first.click()

    # 4. אימות שהמונה עלה ל-1
    print("[Step 3] Verifying counter updated to 1")
    expect(page.get_by_role("button", name=re.compile(r"My Favorites \(1\)"))).to_be_visible()

    # --- מקרה קצה 1: רענון עמוד (Persistence) ---
    print("[Edge Case] Testing page refresh persistence...")
    page.reload()
    page.wait_for_load_state("networkidle") # מוודא שהדף נטען לגמרי
    expect(page.get_by_role("button", name=re.compile(r"My Favorites \(1\)"))).to_be_visible()
    print("Success: Item persisted after refresh!")

    # 5. מעבר לדף המועדפים
    print("[Step 4] Navigating to Favorites page...")
    page.get_by_role("button", name=re.compile(r"My Favorites \(1\)")).click()
    
    # וידוא הגעה לדף (בדיקת כותרת עם Regex בגלל הלב ❤️)
    expect(page.get_by_role("heading", name=re.compile(r"My Favorites"))).to_be_visible()

    # 6. בדיקה שהפריט מופיע ברשימה (בדיקה חסינה)
    # במקום לחפש טקסט בעברית, מחפשים את כפתור ה-Remove שנוצר דינמית
    print("[Step 5] Verifying item exists in favorites list...")
    # נחכה שהכפתור יופיע (מוודא שה-JS סיים לרנדר את הרשימה)
    remove_btn = page.get_by_role("button", name=re.compile(r"Remove|❌", re.IGNORECASE))
    expect(remove_btn.first).to_be_visible(timeout=10000)

    # 7. הסרה מהמועדפים (ניקוי סביבה)
    print("[Step 6] Removing item and verifying reset...")
    remove_btn.first.click()
    
    # 8. וידוא שהמונה חזר ל-0
    expect(page.get_by_role("button", name=re.compile(r"My Favorites \(0\)"))).to_be_visible()

    # 9. חזרה לדף הבית לסיום
    # נשתמש ב-locator הכללי אם home-link עושה בעיות
    page.locator("#home-link, header h1").first.click()
    print("\n[Done] Test flow completed successfully! All assertions passed.")