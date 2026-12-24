import json
import sqlite3
import os
import hashlib
import hmac
import secrets
from http.server import BaseHTTPRequestHandler, HTTPServer
import mimetypes
from urllib.parse import urlparse, parse_qs, unquote
# הסרנו: from cgi import FieldStorage - אין צורך יותר כי אנחנו שולחים JSON
# Base64 data is handled directly in the JSON payload

# עדכון הנתיב לשימוש ב-database2.db
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DB_PATH = os.path.join(BASE_DIR, "database2.db") 


# ------------------------------------------------
# Password hashing (passwords are never stored as plain text)
# ------------------------------------------------
HASH_ITERATIONS = 200_000

def hash_password(password):
    """Return 'salt$hash'. A random salt makes equal passwords look different."""
    salt = secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac(
        "sha256", password.encode("utf-8"), bytes.fromhex(salt), HASH_ITERATIONS
    ).hex()
    return f"{salt}${digest}"

def check_password(password, stored):
    """Compare a typed password with the stored value."""
    if "$" not in stored:
        # Old accounts that were saved as plain text before hashing was added
        return hmac.compare_digest(password, stored)
    salt, digest = stored.split("$", 1)
    new_digest = hashlib.pbkdf2_hmac(
        "sha256", password.encode("utf-8"), bytes.fromhex(salt), HASH_ITERATIONS
    ).hex()
    return hmac.compare_digest(new_digest, digest)


class MyServer(BaseHTTPRequestHandler):
    def do_GET(self):
        parsed = urlparse(self.path)
        
        print(f"Request: {self.path}")

        # דף הבית, CSS ו-JS - ללא שינוי
        # נקודת כניסה – מעבר לעמוד פתיחה
        if parsed.path == "/":
           self.send_response(302)
           self.send_header("Location", "/open.html")
           self.end_headers()
           return

# טעינת index.html רגילה (ללא שינוי)
        if parsed.path == "/index.html":
           self.send_response(200)
           self.send_header("Content-type", "text/html; charset=utf-8")
           self.end_headers()
           try:
               with open(os.path.join(BASE_DIR, "index.html"), "rb") as f:
                self.wfile.write(f.read())
               print("Sent index.html")
           except Exception as e:
             print(f"Error: {e}")
             self.wfile.write(b"<h1>Error</h1>")
           return


        if parsed.path == "/style.css":
            self.send_response(200)
            self.send_header("Content-type", "text/css; charset=utf-8")
            self.end_headers()
            try:
                with open(os.path.join(BASE_DIR, "style.css"), "rb") as f:
                    self.wfile.write(f.read())
                print("Sent style.css")
            except Exception as e:
                print(f"Error: {e}")
                self.wfile.write(b"<h1>Error</h1>")
            return

        if parsed.path == "/script.js":
            self.send_response(200)
            self.send_header("Content-type", "application/javascript; charset=utf-8")
            self.end_headers()
            try:
                with open(os.path.join(BASE_DIR, "script.js"), "rb") as f:
                    self.wfile.write(f.read())
                print("Sent script.js")
            except Exception as e:
                print(f"Error: {e}")
                self.wfile.write(b"// Error loading script")
            return
        if parsed.path == "/open.html":
            self.send_response(200)
            self.send_header("Content-type", "text/html; charset=utf-8")
            self.end_headers()
            try:
               with open(os.path.join(BASE_DIR, "open.html"), "rb") as f:
                 self.wfile.write(f.read())
               print("Sent open.html")
            except Exception as e:
              print(f"Error: {e}")
              self.wfile.write(b"<h1>Error loading open.html</h1>")
            return

        if parsed.path == "/open.mp4":
           self.send_response(200)
           self.send_header("Content-type", "video/mp4")
           self.end_headers()
           try:
              with open(os.path.join(BASE_DIR, "open.mp4"), "rb") as f:
                 self.wfile.write(f.read())
              print("Sent open.mp4")
           except Exception as e:
             print(f"Error: {e}")
           return
        
        # קבצים סטטיים מתיקיית assets (תמונות הבגדים)
        if parsed.path.startswith("/assets/"):
            print("IMAGE REQUEST:", parsed.path)
            assets_root = os.path.realpath(os.path.join(BASE_DIR, "assets"))
            full = os.path.realpath(os.path.join(assets_root, unquote(parsed.path[len("/assets/"):])))
            # הגנה: לא לצאת מתיקיית assets
            if full.startswith(assets_root + os.sep) and os.path.isfile(full):
                ctype = mimetypes.guess_type(full)[0] or "application/octet-stream"
                with open(full, "rb") as f:
                    data = f.read()
                self.send_response(200)
                self.send_header("Content-type", ctype)
                self.send_header("Content-Length", str(len(data)))
                self.end_headers()
                self.wfile.write(data)
                return
            self.send_response(404)
            self.end_headers()
            return

        # API - חיפוש בגדים
        if parsed.path == "/api/search":
            self.send_response(200)
            self.send_header("Content-type", "application/json; charset=utf-8")
            self.end_headers()
            
            try:
                query_params = parse_qs(parsed.query)
                
                season = query_params.get("season", [""])[0]
                event_type = query_params.get("event_type", [""])[0]
                weather_type = query_params.get("weather_type", [""])[0]
                color = query_params.get("color", [""])[0]

                conn = sqlite3.connect(DB_PATH)
                c = conn.cursor()

                # בניית שאילתה דינמית
                query = "SELECT * FROM garments WHERE 1=1"
                params = []

                if season:
                    query += " AND season=?"
                    params.append(season)
                if event_type:
                    query += " AND event_type=?"
                    params.append(event_type)
                if weather_type:
                    query += " AND weather_type=?"
                    params.append(weather_type)
                if color:
                    query += " AND color LIKE ?"
                    params.append(f"%{color}%")

                c.execute(query, tuple(params))
                items = c.fetchall()
                conn.close()

                # המרת התוצאות למבנה נוח (list of dicts)
                columns = [col[0] for col in c.description]
                data = [dict(zip(columns, item)) for item in items]

                self.wfile.write(json.dumps(data, ensure_ascii=False).encode("utf-8"))
                print(f"Search found {len(data)} items.")

            except Exception as e:
                print(f"Search API Error: {e}")
                self.send_response(500)
                self.send_header("Content-type", "application/json")
                self.end_headers()
                response = json.dumps({"error": f"שגיאת שרת פנימית בחיפוש: {str(e)}"}, ensure_ascii=False)
                self.wfile.write(response.encode("utf-8"))

            return

        # אם הנתיב לא נמצא
        else:
            self.send_response(404)
            self.send_header("Content-type", "text/html")
            self.end_headers()
            self.wfile.write(b"<h1>404 Not Found - GET</h1>")
            return

    def do_POST(self):
        parsed = urlparse(self.path)
        
        # API - הרשמה (Register) ו-API - התחברות (Login) - ללא שינוי
        if parsed.path == "/api/register":
            # ... (קוד הרשמה קיים) ...
            content_length = int(self.headers["Content-Length"])
            post_data = parse_qs(self.rfile.read(content_length).decode("utf-8"), keep_blank_values=1)
            
            username = post_data.get("username", [""])[0]
            email = post_data.get("email", [""])[0]
            password = post_data.get("password", [""])[0]
            gender = post_data.get("gender", [""])[0]

            try:
                # ולידציה בסיסית
                if not all([username, email, password, gender]):
                    raise ValueError("חסרים שדות חובה.")
                
                conn = sqlite3.connect(DB_PATH)
                c = conn.cursor()

                # בדיקה האם המשתמש כבר קיים (לפי אימייל)
                c.execute("SELECT id FROM users WHERE email=?", (email,))
                if c.fetchone():
                    conn.close()
                    self.send_response(409) # 409 Conflict
                    self.send_header("Content-type", "application/json")
                    self.end_headers()
                    response = json.dumps({"error": "משתמש עם אימייל זה כבר קיים."}, ensure_ascii=False)
                    self.wfile.write(response.encode("utf-8"))
                    return

                # הוספת משתמש חדש
                c.execute("INSERT INTO users (username, email, password, gender) VALUES (?, ?, ?, ?)",
                          (username, email, hash_password(password), gender))
                
                conn.commit()
                conn.close()

                self.send_response(200)
                self.send_header("Content-type", "application/json")
                self.end_headers()
                
                response_data = {"message": "ההרשמה הצליחה.", "username": username} 
                self.wfile.write(json.dumps(response_data, ensure_ascii=False).encode("utf-8"))
                print(f"User {email} registered successfully.")

            except ValueError as e:
                print(f"Registration Validation Error: {e}")
                self.send_response(400) # 400 Bad Request
                self.send_header("Content-type", "application/json")
                self.end_headers()
                response = json.dumps({"error": f"שגיאת נתונים: {str(e)}"}, ensure_ascii=False)
                self.wfile.write(response.encode("utf-8"))

            except sqlite3.IntegrityError as e:
                print(f"SQLite Integrity Error: {e}")
                self.send_response(400)
                self.send_header("Content-type", "application/json")
                self.end_headers()
                response = json.dumps({"error": "שגיאת נתונים: וודא שכל השדות הוזנו כראוי."}, ensure_ascii=False)
                self.wfile.write(response.encode("utf-8"))

            except Exception as e:
                print(f"General Registration Error: {e}")
                self.send_response(500)
                self.send_header("Content-type", "application/json")
                self.end_headers()
                response = json.dumps({"error": f"שגיאת שרת פנימית: {str(e)}"}, ensure_ascii=False)
                self.wfile.write(response.encode("utf-8"))

            return
            
        elif parsed.path == "/api/login":
            # ... (קוד התחברות קיים) ...
            content_length = int(self.headers["Content-Length"])
            post_data = parse_qs(self.rfile.read(content_length).decode("utf-8"), keep_blank_values=1)
            
            email = post_data.get("email", [""])[0]
            password = post_data.get("password", [""])[0]

            try:
                conn = sqlite3.connect(DB_PATH)
                c = conn.cursor()

                # חיפוש משתמש לפי אימייל וסיסמה
                c.execute("SELECT username, password FROM users WHERE email=?", (email,))
                row = c.fetchone()
                conn.close()
                user = row if (row and check_password(password, row[1])) else None

                if user:
                    username = user[0]
                    self.send_response(200)
                    self.send_header("Content-type", "application/json")
                    self.end_headers()
                    # החזרת שם המשתמש
                    response_data = {"message": "התחברת בהצלחה.", "username": username} 
                    self.wfile.write(json.dumps(response_data, ensure_ascii=False).encode("utf-8"))
                    print(f"User {email} logged in successfully.")
                else:
                    self.send_response(401) # Unauthorized
                    self.send_header("Content-type", "application/json")
                    self.end_headers()
                    response = json.dumps({"error": "שם משתמש או סיסמה שגויים."}, ensure_ascii=False)
                    self.wfile.write(response.encode("utf-8"))
                
            except Exception as e:
                print(f"Login Error: {e}")
                self.send_response(500)
                self.send_header("Content-type", "application/json")
                self.end_headers()
                response = json.dumps({"error": f"שגיאת שרת פנימית: {str(e)}"}, ensure_ascii=False)
                self.wfile.write(response.encode("utf-8"))
            return
            
        # API - העלאת פריט חדש (Upload) - **שינוי מהותי לטיפול ב-JSON/Base64**
        elif parsed.path == "/api/upload":
            try:
                # 1. קריאת נתוני JSON
                content_length = int(self.headers["Content-Length"])
                post_body = self.rfile.read(content_length).decode("utf-8")
                item_data = json.loads(post_body)

                # 2. שליפת נתונים מה-JSON
                item_name = item_data.get("name", "")
                item_type = item_data.get("type", "")
                item_color = item_data.get("color", "")
                item_season = item_data.get("season", "")
                item_event_type = item_data.get("event_type", "")
                item_weather_type = item_data.get("weather_type", "")
                # image_url מכיל כעת את מחרוזת Base64/Data URL
                image_url = item_data.get("image_url", "") 
                
                # 3. ולידציה
                if not all([item_name, item_type, item_color, item_season, item_event_type, item_weather_type, image_url]):
                    raise ValueError("חסרים שדות חובה לפריט, כולל תמונה.")

                conn = sqlite3.connect(DB_PATH)
                c = conn.cursor()

                # 4. הכנסת הפריט החדש למסד הנתונים
                c.execute(
                    """
                    INSERT INTO garments (name, type, color, season, event_type, weather_type, image_url)
                    VALUES (?, ?, ?, ?, ?, ?, ?)
                    """,
                    (item_name, item_type, item_color, item_season, item_event_type, item_weather_type, image_url)
                )
                
                conn.commit()
                conn.close()

                self.send_response(200)
                self.send_header("Content-type", "application/json")
                self.end_headers()
                response_data = {"message": "הפריט הועלה בהצלחה.", "item_name": item_name} 
                self.wfile.write(json.dumps(response_data, ensure_ascii=False).encode("utf-8"))
                print(f"New item '{item_name}' uploaded and saved as Base64 in DB.")
                
            except ValueError as e:
                print(f"Upload Validation Error: {e}")
                self.send_response(400) # 400 Bad Request
                self.send_header("Content-type", "application/json")
                self.end_headers()
                response = json.dumps({"error": f"שגיאת נתונים: {str(e)}"}, ensure_ascii=False)
                self.wfile.write(response.encode("utf-8"))
                
            except Exception as e:
                print(f"General Upload Error: {e}")
                self.send_response(500)
                self.send_header("Content-type", "application/json")
                self.end_headers()
                response = json.dumps({"error": f"שגיאת שרת פנימית בהעלאת קובץ: {str(e)}"}, ensure_ascii=False)
                self.wfile.write(response.encode("utf-8"))
            return

        # אם הנתיב לא נמצא
        else:
            self.send_response(404)
            self.send_header("Content-type", "text/html")
            self.end_headers()
            self.wfile.write(b"<h1>404 Not Found - POST</h1>")
            
# --- הפעלת השרת ---
if __name__ == "__main__":
    print("=" * 50)
    HOST = "0.0.0.0"                         # accept connections from outside the container
    PORT = int(os.environ.get("PORT", 8080))  # hosting services tell us the port via PORT
    print(f"Server running at http://localhost:{PORT}")
    print("=" * 50)
    webServer = HTTPServer((HOST, PORT), MyServer)
    try:
        webServer.serve_forever()
    except KeyboardInterrupt:
        pass

    webServer.server_close()
    print("Server stopped.")