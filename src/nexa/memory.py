"""Memoria explícita local."""
import re
import sqlite3


def connect(path):
    db = sqlite3.connect(path)
    db.execute("PRAGMA secure_delete=ON")
    db.execute("""CREATE TABLE IF NOT EXISTS memory(
        key TEXT PRIMARY KEY, value TEXT NOT NULL, kind TEXT NOT NULL,
        source TEXT NOT NULL, updated TEXT NOT NULL)""")
    return db


def get(db, key):
    row = db.execute("SELECT value FROM memory WHERE key=?", (key,)).fetchone()
    return row[0] if row else None


def change(db, action, key, value=None, kind="hecho"):
    with db:
        db.execute("BEGIN IMMEDIATE")
        old = get(db, key)
        if action == "save" and old is not None:
            return "Ya existe esa ficha. Usa /corregir para cambiarla."
        if action in {"edit", "delete"} and old is None:
            return "No tengo ese recuerdo."
        if action == "delete":
            db.execute("DELETE FROM memory WHERE key=?", (key,))
        elif action == "edit" and value:
            db.execute("""UPDATE memory SET value=?, updated=datetime('now'),
                       source='corrección' WHERE key=?""", (value, key))
        elif action == "save" and value:
            db.execute("INSERT INTO memory VALUES(?,?,?,'usuario',datetime('now'))",
                       (key, value, kind))
        else:
            raise ValueError("Operación o valor inválido")
        if get(db, key) != value:
            raise RuntimeError("Falló la verificación de memoria")
    return {"save": "Guardé", "edit": "Actualicé", "delete": "Eliminé"}[action] + (
        f" {key}." if value is None else f" {key} a «{value}».")


def handle(db, text):
    s = text.strip().rstrip(".").strip()
    if s.lower() in {"/listar", "¿qué recuerdas de mí?"}:
        return "\n".join(" | ".join(row) for row in db.execute(
            "SELECT * FROM memory ORDER BY key")) or "No tengo recuerdos."
    for action, pattern in [
        ("save", r"recuerda que estoy desarrollando una aplicación llamada (.+)"),
        ("edit", r"corrige ese recuerdo, ahora se llama (.+)"),
    ]:
        m = re.fullmatch(pattern, s, re.I)
        if m:
            if action == "edit" and db.execute("SELECT count(*) FROM memory").fetchone()[0] > 1:
                return "Hay varias fichas. Indica /corregir app nuevo_nombre."
            return change(db, action, "app", m[1].strip())
    if re.fullmatch(r"¿?cómo se llama la aplicación que estoy desarrollando\??", s, re.I):
        name = get(db, "app")
        return f"Se llama {name}." if name else "No tengo ese recuerdo."
    if s.lower() == "olvida el nombre de mi aplicación":
        return change(db, "delete", "app")
    m = re.fullmatch(r"/(guardar|preferencia|corregir) ([\w.-]+) (.+)", s)
    if m:
        op, key, value = m.groups()
        return change(db, "edit" if op == "corregir" else "save", key, value.strip(),
                      "preferencia" if op == "preferencia" else "hecho")
    m = re.fullmatch(r"/(ver|olvidar) ([\w.-]+)", s)
    if m:
        op, key = m.groups()
        if op == "ver":
            return get(db, key) or "No tengo ese recuerdo."
        return change(db, "delete", key)
    if s.lower().startswith(("/", "recuerda ", "corrige ", "olvida ")):
        return "Usa /guardar clave valor, /preferencia clave valor, /ver clave, " \
               "/corregir clave valor, /olvidar clave, /listar o /salir."
    return None


def transfer(db, path, restore=False):
    """Copia explícita. Una colisión cancela toda la importación."""
    import json

    if not restore:
        rows = db.execute("SELECT key,value,kind,source,updated FROM memory").fetchall()
        with path.open("x", encoding="utf8") as out:
            json.dump(rows, out, ensure_ascii=False)
        return len(rows)
    rows = json.loads(path.read_text(encoding="utf8"))
    if not isinstance(rows, list):
        raise ValueError("Se esperaba una lista de fichas")
    for row in rows:
        if (not isinstance(row, list) or len(row) != 5
                or not all(isinstance(x, str) and x.isprintable() and x.strip() for x in row)
                or not re.fullmatch(r"[\w.-]+", row[0])
                or row[2] not in ("preferencia", "hecho")):
            raise ValueError("Ficha inválida")
    with db:
        db.executemany("INSERT INTO memory VALUES(?,?,?,?,?)", rows)
    return len(rows)
