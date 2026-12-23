"""Data and scanner adapters for ZOE StockBook, independent of the GUI."""
import csv
import json
import os
import pathlib
import sqlite3
import subprocess
import urllib.parse
import urllib.request
import urllib.error
from decimal import Decimal, InvalidOperation

VERSION = "0.1"
FIELDS = ("code", "name", "brand", "quantity", "location", "price_pence", "notes", "source")
USER_AGENT = "ZOE-StockBook/0.1 (https://github.com/PrepTech79/MotionScan)"

def db_path():
    base = pathlib.Path(os.environ.get("XDG_DATA_HOME") or pathlib.Path.home() / ".local/share")
    return base / "zoe-stockbook" / "inventory.sqlite3"

def valid_gtin(code):
    if len(code) not in (8, 12, 13, 14) or not code.isascii() or not code.isdigit():
        return False
    return sum(int(d) * (3 if i % 2 else 1) for i, d in enumerate(reversed(code))) % 10 == 0

def clean_code(code):
    code = code.strip()
    if not code or len(code) > 4096 or not code.isprintable():
        raise ValueError("Enter a printable barcode or internal stock code (max 4096 characters).")
    return code

def price_to_pence(value):
    if not value.strip():
        return None
    try:
        n = Decimal(value.strip())
        if not n.is_finite() or n < 0 or n > Decimal("999999999.99") or n != n.quantize(Decimal(".01")):
            raise ValueError
        return int(n * 100)
    except (InvalidOperation, ValueError):
        raise ValueError("Price must be a non-negative GBP amount with up to two decimal places.")

def pence_to_price(value):
    return "" if value is None else f"{Decimal(value)/100:.2f}"

class Inventory:
    def __init__(self, path):
        path = pathlib.Path(path)
        path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
        self.conn = sqlite3.connect(path, timeout=5)
        self.conn.row_factory = sqlite3.Row
        self.conn.execute("""CREATE TABLE IF NOT EXISTS items (
            code TEXT PRIMARY KEY, name TEXT NOT NULL, brand TEXT NOT NULL,
            quantity INTEGER NOT NULL CHECK(quantity >= 0), location TEXT NOT NULL,
            price_pence INTEGER CHECK(price_pence >= 0), notes TEXT NOT NULL,
            source TEXT NOT NULL, updated TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)""")
        self.conn.commit()

    def get(self, code):
        row = self.conn.execute("SELECT * FROM items WHERE code=?", (code,)).fetchone()
        return dict(row) if row else None

    def save(self, code, name, brand="", quantity=0, location="", price="", notes="", source="Manual"):
        code = clean_code(code)
        name = name.strip()
        if not name:
            raise ValueError("A product description is required.")
        q = int(quantity)
        if q < 0 or q > 2147483647:
            raise ValueError("Quantity must be a whole number from 0 to 2147483647.")
        values = (code, name, brand.strip(), q, location.strip(), price_to_pence(price), notes.strip(), source.strip() or "Manual")
        with self.conn:
            self.conn.execute("""INSERT INTO items
              (code,name,brand,quantity,location,price_pence,notes,source)
              VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(code) DO UPDATE SET
              name=excluded.name, brand=excluded.brand, quantity=excluded.quantity,
              location=excluded.location, price_pence=excluded.price_pence,
              notes=excluded.notes, source=excluded.source, updated=CURRENT_TIMESTAMP""", values)
        return self.get(code)

    def list(self, query=""):
        term = "%" + query.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%"
        rows = self.conn.execute("""SELECT * FROM items WHERE
            code LIKE ? ESCAPE '\\' OR name LIKE ? ESCAPE '\\' OR brand LIKE ? ESCAPE '\\'
            OR location LIKE ? ESCAPE '\\' ORDER BY name COLLATE NOCASE, code""", (term,)*4)
        return [dict(row) for row in rows]

    def delete(self, code):
        with self.conn:
            self.conn.execute("DELETE FROM items WHERE code=?", (code,))

    def close(self):
        self.conn.close()

    def export(self, path):
        def safe(v):
            # Formula-injection mitigation for spreadsheet programs.
            if isinstance(v, str) and v.lstrip().startswith(("=", "+", "-", "@")):
                return "'" + v
            return v
        with open(path, "w", newline="", encoding="utf-8-sig") as f:
            writer = csv.writer(f)
            writer.writerow(["Barcode", "Description", "Brand", "Quantity", "Location", "Unit price GBP", "Notes", "Source", "Updated UTC"])
            for r in self.list():
                writer.writerow([safe(r["code"]), safe(r["name"]), safe(r["brand"]), r["quantity"],
                                 safe(r["location"]), pence_to_price(r["price_pence"]),
                                 safe(r["notes"]), safe(r["source"]), r["updated"]])

def scan(helper=None):
    if helper is None:
        # Prefer the already proven hand-installed helper; use packaged path on a fresh install.
        helper = next((p for p in ("/usr/local/sbin/f5m-scan", "/usr/sbin/f5m-scan")
                       if os.path.isfile(p) and os.access(p, os.X_OK)), None)
    if not helper:
        raise RuntimeError("MotionScan helper not found. Install MotionScan or use a keyboard scanner.")
    result = subprocess.run(["sudo", "-n", helper], capture_output=True, timeout=20)
    if result.returncode == 2:
        raise RuntimeError("No barcode detected. Try again.")
    if result.returncode == 3:
        raise RuntimeError("Scanner is already busy.")
    if result.returncode:
        raise RuntimeError("MotionScan: " + result.stderr.decode(errors="replace")[-300:])
    return clean_code(result.stdout.decode("utf-8"))

def fetch_json(url):
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, "Accept": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=7) as reply:
            data = reply.read(1_000_001)
        if len(data) > 1_000_000:
            raise RuntimeError("Lookup response too large.")
        return json.loads(data)
    except urllib.error.HTTPError as exc:
        if exc.code == 404:
            return {}
        if exc.code == 429:
            raise RuntimeError("Lookup service rate limit reached; enter details manually.")
        raise RuntimeError(f"Lookup service returned HTTP {exc.code}.") from exc
    except (OSError, ValueError) as exc:
        raise RuntimeError("Online lookup unavailable. Enter details manually.") from exc

def lookup(code, provider, fetch=fetch_json):
    if not valid_gtin(code):
        return None
    if provider == "Open Facts":
        url = "https://world.openfoodfacts.org/api/v2/product/" + code + "?" + urllib.parse.urlencode({
            "product_type": "all", "fields": "code,product_name,product_name_en,brands,product_type"
        })
        data = fetch(url)
        product = data.get("product") or {}
        name = product.get("product_name_en") or product.get("product_name")
        if name:
            return {"name": str(name), "brand": str(product.get("brands") or ""), "source": "Open Facts (ODbL)"}
    elif provider == "UPCitemdb":
        data = fetch("https://api.upcitemdb.com/prod/trial/lookup?" + urllib.parse.urlencode({"upc": code}))
        for product in data.get("items") or []:
            # The lookup response corresponds to the supplied GTIN; reject explicit mismatches.
            ids = [str(product[k]) for k in ("ean", "upc", "gtin") if product.get(k)]
            if ids and all(i.lstrip("0") != code.lstrip("0") for i in ids):
                continue
            if product.get("title"):
                return {"name": str(product["title"]), "brand": str(product.get("brand") or ""), "source": "UPCitemdb"}
    return None
