import sqlite3

# שינוי ל-database2.db כדי לעקוף את הקובץ הפגום הישן
conn = sqlite3.connect("database2.db")
c = conn.cursor()



# יצירת טבלה חדשה עם עמודת תמונות
c.execute("""
CREATE TABLE garments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT,
    type TEXT,
    color TEXT,
    season TEXT,
    event_type TEXT,
    weather_type TEXT,
    image_url TEXT
)
""")

items = [
    # חולצות
    ("חולצת טי לבנה", "top", "white", "summer", "casual", "hot", 
     "https://static.zara.net/assets/public/5c29/e504/0d154bbb9ea1/a11e0e25e2e7/04043253250-p/04043253250-p.jpg?ts=1760026339839&w=380"),
    
    ("חולצת טי כחולה", "top", "blue", "summer", "casual", "nice",
     "data:image/webp;base64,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"),
    
    ("חולצת טי שחורה", "top", "black", "winter", "work", "cold",
     "https://static.zara.net/assets/public/63cc/9d7d/6e6c4db4a57a/6ba4cd091316/03641628800-p/03641628800-p.jpg?ts=1764238715425&w=300"),
    ("חולצת וולאנים שחורה", "top", "black", "spring", "party", "nice",
     "https://static.zara.net/assets/public/0460/7a1b/dbbd4f41b1c1/7e2b6af474e0/03666052606-a1/03666052606-a1.jpg?ts=1763723088494&w=380"),
    ("חולצת אוברסייז נשפכת בהירה", "top", "light blue", "spring", "casual", "nice",
     "https://static.zara.net/assets/public/767d/f500/3b1d4fa486f9/102773fbd9d1/08522118717-a1/08522118717-a1.jpg?ts=1758815446498&w=380"),
    ("חולצת משי קרם עם צווארון וולאן", "top", "cream", "spring", "party", "nice",
     "/assets/cream-ruffle-blouse.jpeg"),
    ("חולצת סאטן מכופתרת ירוק זית", "top", "green", "autumn", "work", "nice",
     "/assets/olive-satin-shirt.jpeg"),

    # מכנסיים
    ("ג'ינס שחור", "bottom", "black", "winter", "casual", "cold", 
     "https://static.zara.net/assets/public/293e/3922/d7154440bc12/2101c7cc335d/04391414800-e1/04391414800-e1.jpg?ts=1739529370691&w=352&f=auto"),
    
    ("ג'ינס כחול", "bottom", "blue", "spring", "casual", "nice",
     "https://images.unsplash.com/photo-1541099649105-f69ad21f3246?w=400"),
    ("מכנסי ברמודה עם חגורה", "bottom", "brown", "spring", "work", "nice",
     "https://static.zara.net/assets/public/be5c/ef9b/683049ae9dfa/c6358801a115/01165411700-p/01165411700-p.jpg?ts=1760607885179&w=1024"),
    
    # חצאיות
    ("חצאית שחורה", "bottom", "beige", "summer", "work", "nice",
     "https://images.unsplash.com/photo-1583496661160-fb5886a0aaaa?w=400"),
    ("חצאית מידי דמוי עור עם חגורה", "bottom", "brown", "autumn", "work", "nice",
     "https://static.zara.net/assets/public/a0e3/4d8e/286e4f40a63f/5086250d77c8/04387245681-015-p/04387245681-015-p.jpg?ts=1762771261273&w=1024"),
    
    # מעילים
    ("מעיל שחור", "outer", "black", "winter", "work", "cold",
     "https://images.unsplash.com/photo-1551028719-00167b16eac5?w=400"),
    
    ("ז'קט ג'ינס", "outer", "blue", "spring", "casual", "nice",
     "https://images.unsplash.com/photo-1611312449408-fcece27cdbb7?w=600&auto=format&fit=crop&q=60&ixlib=rb-4.1.0&ixid=M3wxMjA3fDB8MHxzZWFyY2h8NHx8amFja2V0fGVufDB8fDB8fHww"),
    ("ג'קט ג'ינס מחויט ", "outer", "blue", "spring", "work", "nice",
     "https://static.zara.net/assets/public/737e/c70b/0fcc47039e47/561f369f9718/08881058405-a3/08881058405-a3.jpg?ts=1764334022164&w=380"),
    ("בלייזר ארוך דמוי זמש עם סיכה", "outer", "beige", "autumn", "work", "nice",
     "https://static.zara.net/assets/public/158f/cab9/1ca448d6b113/bd896a2e8975/04344620755-p/04344620755-p.jpg?ts=1756224469558&w=380"),
    ("מעיל בייסיק רך שחור", "outer", "black", "winter", "work", "cold",
     "https://static.zara.net/assets/public/d31e/96a2/3cb94e019698/e8bb645bfa76/04344690800-p/04344690800-p.jpg?ts=1760099863667&w=380"),

    # שמלות
    ("שמלת ערב אדומה", "dress", "red", "autumn", "party", "nice",
     "https://images.unsplash.com/photo-1612336307429-8a898d10e223?q=80&w=387&auto=format&fit=crop&ixlib=rb-4.1.0&ixid=M3wxMjA3fDB8MHxwaG90by1wYWdlfHx8fGVufDB8fHx8fA%3D%3D"),
    ("שמלה ירוקה חגיגית", "dress", "green", "spring", "wedding", "nice", 
     "https://images.unsplash.com/photo-1685703203919-0c2cfc893c60?q=80&w=387&auto=format&fit=crop&ixlib=rb-4.1.0&ixid=M3wxMjA3fDB8MHxwaG90by1wYWdlfHx8fGVufDB8fHx8fA%3D%3D"),
    
    ("שמלת מידי עם צווארון", "dress", "black", "spring", "work", "nice",
     "https://static.zara.net/assets/public/bd38/b16c/99e9408c847b/8d9306812170/05919625800-p/05919625800-p.jpg?ts=1764066727409&w=380"),
    ("שמלת מידי תחרה עם חגורה", "dress", "light yellow", "summer", "party", "hot",
     "https://static.zara.net/assets/public/f495/ac5f/83a1422abd63/1fffe174c99b/05029198715-p/05029198715-p.jpg?ts=1758618983432&w=1024"),
    ("שמלת אפרסק עם שרוולי פעמון", "dress", "light pink", "autumn", "party", "nice",
     "https://static.zara.net/assets/public/aacb/01f8/961e48159002/fc3e6fe4aa68/03897096713-a2/03897096713-a2.jpg?ts=1753806679993&w=380"),
]

# יצירת טבלה חדשה למשתמשים
c.execute("DROP TABLE IF EXISTS users")
c.execute("""
CREATE TABLE users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT UNIQUE NOT NULL,
    password TEXT NOT NULL,
    email TEXT UNIQUE NOT NULL,
    gender TEXT
)
""")

# שמירת השינויים
conn.commit()

c.executemany("INSERT INTO garments (name, type, color, season, event_type, weather_type, image_url) VALUES (?, ?, ?, ?, ?, ?, ?)", items)

conn.commit()
conn.close()

print("✅ מסד הנתונים נוצר בהצלחה!")
print("📸 כל בגד כולל קישור לתמונה אמיתית")
print("🚀 כעת הריצו: python server.py")
