import os
import sqlite3
import secrets
import hmac
import getpass
import threading
import webbrowser
import io
import re

from pathlib import Path
from datetime import datetime, timedelta
from urllib.parse import urlsplit
from functools import wraps

from flask import (
    Flask, request, session, redirect,
    render_template_string, flash, abort,
    send_from_directory, g
)

from werkzeug.security import (
    generate_password_hash,
    check_password_hash
)

from flask_limiter import Limiter
from flask_limiter.util import get_remote_address
from PIL import Image, ImageOps, UnidentifiedImageError
from waitress import serve


ROOT = Path(__file__).resolve().parent
DB = ROOT / "ftcl.db"
MEDIA = ROOT / "uploads"

MEDIA.mkdir(exist_ok=True)

Image.MAX_IMAGE_PIXELS = 16000000

KEY_FILE = ROOT / ".secret"

if not KEY_FILE.exists():
    KEY_FILE.write_text(
        secrets.token_hex(48),
        encoding="utf-8"
    )

app = Flask(__name__)

app.config.update(
    SECRET_KEY=KEY_FILE.read_text(
        encoding="utf-8"
    ).strip(),
    SESSION_COOKIE_HTTPONLY=True,
    SESSION_COOKIE_SAMESITE="Lax",
    SESSION_COOKIE_SECURE=os.getenv("FTCL_HTTPS") == "1",
    PERMANENT_SESSION_LIFETIME=timedelta(hours=8),
    MAX_CONTENT_LENGTH=6 * 1024 * 1024
)

limiter = Limiter(
    key_func=get_remote_address,
    app=app,
    storage_uri="memory://"
)


TEAMS = [
    (1, "ЦСКА", "Москва", "ЦСКА", 15, 37, 30, "#e92540"),
    (2, "Динамо Москва", "Москва", "ДМ", 15, 26, 24, "#2675ff"),
    (3, "Трактор", "Челябинск", "ТРК", 15, 29, 20, "#788397"),
    (4, "Северсталь", "Череповец", "СЕВ", 16, -9, 17, "#dba617"),
    (5, "Металлург", "Магнитогорск", "ММГ", 15, -8, 16, "#266fce"),
    (6, "Авангард", "Омск", "АВГ", 15, 6, 15, "#d92738"),
    (7, "СКА", "Санкт-Петербург", "СКА", 16, -4, 15, "#255dce"),
    (8, "Ак Барс", "Казань", "АКБ", 16, -18, 13, "#139e75"),
    (9, "Сибирь", "Новосибирск", "СИБ", 16, -15, 12, "#4599ce"),
    (10, "Динамо Минск", "Минск", "ДМН", 15, -9, 10, "#198afe"),
    (11, "Локомотив", "Ярославль", "ЛОК", 15, -12, 10, "#d91c32"),
    (12, "Амур", "Хабаровск", "АМР", 15, -23, 9, "#e66d1c")
]


ROSTERS = {
    1: """#24 culture | Защитник, капитан
#27 true makzzov | Нападающий
#19 merka | Нападающий
#29 ludoman | Нападающий
#13 laska cago | Нападающий
#10 whyspurkyy | Нападающий
#29 Fleury | Защитник
#97 kenji | Вратарь""",

    3: """#99 Motorygin | Тренер, капитан
#99 faba | Полевой
#99 last_dance | Полевой
#56 dyts | Полевой
#1 lavra | Полевой
#63 laska_bodeng | Полевой
#89 shelty | Полевой
#97 fAzzyy | Полевой
#92 Gerox | Полевой
#5 maybelline | Полевой
#13 LEVITCKIY | Вратарь
MOTORYGIN | Вратарь""",

    4: """#7 ANAS | Тренер, капитан
#17 Okulov | Полевой
#65 Yakupov | Полевой
#89 бортовойприцеп | Полевой
#92 Kchau | Полевой
#53 DOLGANOV | Вратарь""",

    6: """#97 s1rqan | Капитан
#5 wizdix | Ассистент
#58 Kauzin | Полевой
#67 Марат | Полевой
#8 bee | Полевой
#17 ZhORiKジTuRcHaN | Вратарь
#15 Dopuso | Вратарь""",

    7: """#51 puckmaster | Капитан
#86 invzzix | Полевой
#86 meeko | Полевой
#99 Dheysan | Ассистент
#12 Limoges | Ассистент
#4 Mlspriske | Полевой
#35 Wernburn | Полевой
#99 Atlas | Вратарь""",

    11: """#69 Noskov | Полевой
#9 Thompson | Полевой
#24 sapfir | Полевой
#11 moowi | Полевой
#1 Galkin | Вратарь
#67 Takumi | Вратарь
#97 Ronchik | Вратарь, капитан"""
}


STAFF = [
    (1, "Takumi", "Владелец", "Takumisf"),
    (2, "Рончик", "Главный администратор", "ronch1k09"),
    (3, "Харибо", "Заместитель главного администратора", "haribogoal"),
    (4, "Тема", "Технический администратор", "h1zEr54"),
    (5, "werwill", "Технический администратор", "werwiix0"),
    (6, "Pancratos", "Администратор", "Pankratos2026"),
    (7, "Fleury", "Администратор", "acwbe")
]


SCHEDULE = [
    (20, "16", [(1, 3), (11, 6), (5, 10), (2, 12)]),
    (21, "17", [(3, 7), (12, 11), (10, 9), (8, 2)]),
    (22, "17–18", [(4, 5), (6, 1), (9, 11), (8, 7)]),
    (23, "18", [(2, 1), (12, 5), (3, 4), (6, 10)]),
    (24, "19", [(5, 8), (9, 3), (7, 2), (12, 10)]),
    (25, "19–20", [(11, 1), (4, 6), (5, 2), (10, 8)]),
    (26, "20", [(7, 11), (3, 6), (1, 9), (4, 12)]),
    (27, "21", [(2, 3), (1, 10), (12, 9), (7, 5)]),
    (28, "21–22", [(8, 6), (11, 4), (7, 10), (9, 5)]),
    (29, "22", [(2, 6), (8, 12), (1, 4), (11, 3)])
]


CATEGORIES = {
    "staff": "Жалоба на администрацию",
    "player": "Жалоба на игрока",
    "captain": "Жалоба на капитана",
    "match": "Жалоба на матч",
    "server": "Жалоба на сервер",
    "team": "Ищу команду",
    "recruit": "Ищем игроков"
}


STATUSES = [
    "Ожидает рассмотрения",
    "На рассмотрении",
    "Нужны доказательства",
    "Одобрено",
    "Отклонено",
    "Закрыто"
]


def db():
    if "db" not in g:
        connection = sqlite3.connect(
            DB, timeout=15
        )
        connection.row_factory = sqlite3.Row
        connection.execute("PRAGMA foreign_keys=ON")
        g.db = connection

    return g.db


def query(sql, params=()):
    return db().execute(sql, params).fetchall()


def one(sql, params=()):
    return db().execute(sql, params).fetchone()


def execute(sql, params=()):
    cursor = db().execute(sql, params)
    db().commit()
    return cursor


@app.teardown_appcontext
def close_database(error):
    connection = g.pop("db", None)
    if connection is not None:
        connection.close()


def initialize():
    connection = db()

    connection.executescript("""
        CREATE TABLE IF NOT EXISTS teams(
            id INTEGER PRIMARY KEY,
            name TEXT,
            city TEXT,
            code TEXT,
            games INTEGER,
            diff INTEGER,
            points INTEGER,
            color TEXT,
            roster TEXT DEFAULT '',
            logo TEXT DEFAULT ''
        );

        CREATE TABLE IF NOT EXISTS staff(
            id INTEGER PRIMARY KEY,
            nickname TEXT,
            role TEXT,
            telegram TEXT
        );

        CREATE TABLE IF NOT EXISTS matches(
            id INTEGER PRIMARY KEY,
            day INTEGER,
            hour INTEGER,
            round_name TEXT,
            home INTEGER REFERENCES teams(id),
            away INTEGER REFERENCES teams(id),
            home_score INTEGER,
            away_score INTEGER
        );

        CREATE TABLE IF NOT EXISTS settings(
            id INTEGER PRIMARY KEY,
            completed INTEGER,
            total INTEGER,
            channel TEXT,
            logo TEXT DEFAULT ''
        );

        CREATE TABLE IF NOT EXISTS owners(
            login TEXT PRIMARY KEY,
            password_hash TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS news(
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            title TEXT,
            body TEXT,
            created TEXT
        );

        CREATE TABLE IF NOT EXISTS tickets(
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            category TEXT,
            nickname TEXT,
            team TEXT,
            subject TEXT,
            body TEXT,
            contact TEXT,
            evidence TEXT,
            position TEXT,
            hours INTEGER,
            status TEXT,
            answer TEXT DEFAULT '',
            code_hash TEXT,
            created TEXT
        );

        CREATE TABLE IF NOT EXISTS history(
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            ticket_id INTEGER REFERENCES tickets(id),
            status TEXT,
            answer TEXT,
            created TEXT
        );

        INSERT OR IGNORE INTO settings
        (id,completed,total,channel)
        VALUES(1,15,22,'ftclstream');
    """)

    with connection:
        for team in TEAMS:
            connection.execute("""
                INSERT OR IGNORE INTO teams
                (id,name,city,code,games,diff,
                 points,color,roster)
                VALUES(?,?,?,?,?,?,?,?,?)
            """, team + (ROSTERS.get(team[0], ""),))

        connection.executemany("""
            INSERT OR IGNORE INTO staff
            VALUES(?,?,?,?)
        """, STAFF)

        number = 0

        for day, tour, games in SCHEDULE:
            for index, pair in enumerate(games):
                number += 1

                connection.execute("""
                    INSERT OR IGNORE INTO matches
                    (id,day,hour,round_name,home,away)
                    VALUES(?,?,?,?,?,?)
                """, (
                    number,
                    day,
                    17 + index,
                    tour,
                    pair[0],
                    pair[1]
                ))

    if not one("SELECT login FROM owners LIMIT 1"):

        print("\nПервоначальная настройка FTCL")
        print("Логин владельца: Takumi")
        print("Пароль должен содержать минимум 12 символов.")

        import tkinter as tk
        from tkinter import simpledialog, messagebox

        root = tk.Tk()
        root.withdraw()
        root.attributes("-topmost", True)

        while True:
            password = simpledialog.askstring(
                "FTCL — Создание аккаунта",
                "Придумайте пароль владельца Takumi\nМинимум 12 символов:",
                show="*",
                parent=root
            )

            if password is None:
                root.destroy()
                raise SystemExit

            confirmation = simpledialog.askstring(
                "FTCL — Подтверждение",
                "Повторите пароль:",
                show="*",
                parent=root
            )

            if confirmation is None:
                root.destroy()
                raise SystemExit

            if len(password) >= 12 and password == confirmation:
                break

            messagebox.showerror(
                "FTCL",
                "Пароли не совпадают или слишком короткие.",
                parent=root
            )

        root.destroy()
        execute("""
            INSERT INTO owners(login,password_hash)
            VALUES(?,?)
        """, (
            "Takumi",
            generate_password_hash(password)
        ))


def get_teams():
    return query("""
        SELECT * FROM teams
        ORDER BY points DESC, id ASC
    """)


def get_matches():
    return query("""
        SELECT m.*,
               h.name AS home_name,
               a.name AS away_name
        FROM matches m
        JOIN teams h ON h.id=m.home
        JOIN teams a ON a.id=m.away
        ORDER BY m.day,m.hour
    """)


def owner_only(function):
    @wraps(function)
    def wrapper(*args, **kwargs):
        if session.get("owner") != "Takumi":
            return redirect("/login")

        return function(*args, **kwargs)

    return wrapper


def csrf():
    if "csrf" not in session:
        session["csrf"] = secrets.token_hex(32)

    return session["csrf"]


@app.before_request
def protect_forms():
    if request.method == "POST":
        supplied = request.form.get("csrf", "")

        if not session.get("csrf") or not hmac.compare_digest(
            supplied.encode(),
            session["csrf"].encode()
        ):
            abort(403)


def text(name, limit=200):
    return request.form.get(
        name, ""
    ).strip()[:limit]


def number(name, minimum, maximum):
    try:
        value = int(request.form[name])
    except (ValueError, KeyError):
        abort(400)

    if not minimum <= value <= maximum:
        abort(400)

    return value


def save_image(file):
    if not file or not file.filename:
        return None

    try:
        data = file.read()

        image = Image.open(io.BytesIO(data))

        if image.format not in ("JPEG", "PNG", "WEBP"):
            abort(400)

        if image.width * image.height > 16000000:
            abort(400)

        image = ImageOps.exif_transpose(image)
        image = image.convert("RGBA")
        image.thumbnail((1200, 1200))

        filename = secrets.token_hex(20) + ".png"

        image.save(
            MEDIA / filename,
            format="PNG"
        )

        return filename

    except (
        UnidentifiedImageError,
        OSError,
        ValueError,
        Image.DecompressionBombError
    ):
        abort(400)


@app.get("/uploads/<name>")
def media(name):
    if not re.fullmatch(
        r"[a-f0-9]{40}\.png", name
    ):
        abort(404)

    return send_from_directory(MEDIA, name)


@app.get("/league-logo")
def league_logo():
    settings = one("SELECT * FROM settings WHERE id=1")

    if settings["logo"]:
        return send_from_directory(
            MEDIA, settings["logo"]
        )

    if (ROOT / "logo.jpg").exists():
        return send_from_directory(ROOT, "logo.jpg")

    abort(404)


CSS = """
*{box-sizing:border-box}
:root{
 --bg:#09090b;
 --panel:#151518;
 --line:#2a2a30;
 --red:#ee1936;
 --muted:#9999a5;
}
html{scroll-behavior:smooth;scroll-padding-top:110px}
body{
 margin:0;
 background:radial-gradient(ellipse at 85% 0%,#370c16,transparent 40%),var(--bg);
 color:#f6f6f8;
 font-family:Arial,sans-serif;
 min-height:100vh;
}
a{color:inherit;text-decoration:none}
button,input,textarea,select{font:inherit}
button{cursor:pointer}
.wrap{width:min(1350px,93%);margin:auto}
.flex{display:flex;align-items:center;gap:14px;flex-wrap:wrap}
.between{justify-content:space-between}
.top{
 background:#050506;
 padding:11px 0;
 font-size:10px;
 color:#aaaab4;
 letter-spacing:1.5px;
}
header{
 background:#101013f5;
 position:sticky;
 top:0;
 z-index:10;
 backdrop-filter:blur(18px);
 border-bottom:1px solid var(--line);
}
.navbar{
 display:flex;
 align-items:center;
 gap:30px;
 padding:15px 0;
}
.brand{
 display:flex;
 align-items:center;
 gap:10px;
 font-size:35px;
 letter-spacing:-2px;
 font-weight:1000;
 font-style:italic;
}
.brand img{
 width:58px;
 height:58px;
 object-fit:cover;
 border-radius:50%;
}
.brand span{color:var(--red)}
nav{
 display:flex;
 gap:21px;
 align-items:center;
 overflow-x:auto;
 margin-left:auto;
 padding:10px 0;
 scrollbar-width:thin;
}
nav a{
 font-size:11px;
 font-weight:800;
 text-transform:uppercase;
 white-space:nowrap;
}
nav a:hover{color:var(--red)}
.btn{
 display:inline-flex;
 justify-content:center;
 align-items:center;
 padding:14px 20px;
 background:linear-gradient(110deg,#ba0c23,#ff203d);
 border-radius:7px;
 border:none;
 color:#fff;
 font-size:13px;
 font-weight:800;
 transition:.2s;
}
.btn:hover{
 transform:translateY(-2px);
 box-shadow:0 8px 25px #ee193633;
}
.outline{
 background:#232328;
 border:1px solid #38383e;
}
.purple{background:#9146ff}
.section{margin:40px 0}
.panel{
 background:var(--panel);
 border:1px solid var(--line);
 border-radius:15px;
 overflow:hidden;
}
.pad{padding:25px}
.muted{color:var(--muted)}
h1,h2,h3,p{margin-top:0}
p{line-height:1.65}
h2{
 font-size:26px;
 text-transform:uppercase;
 font-weight:900;
 letter-spacing:-.5px;
}
h2:before{
 content:'';
 width:5px;
 height:21px;
 background:var(--red);
 display:inline-block;
 margin-right:11px;
 transform:skew(-12deg);
}
.badge{
 width:47px;
 height:47px;
 flex:none;
 display:grid;
 place-items:center;
}
.badge img{
 width:100%;
 height:100%;
 object-fit:contain;
}
.shield{
 width:100%;
 height:100%;
 display:grid;
 place-items:center;
 background:linear-gradient(145deg,var(--club),#15151a);
 font-size:11px;
 font-weight:900;
 font-style:italic;
 clip-path:polygon(50% 0,98% 12%,90% 72%,50% 100%,10% 72%,2% 12%);
}
.strip{
 display:flex;
 align-items:center;
 justify-content:space-between;
 gap:20px;
 overflow-x:auto;
 padding:20px 0;
 scrollbar-width:none;
}
.strip a{transition:.2s}
.strip a:hover{transform:scale(1.14)}
.hero{
 position:relative;
 min-height:450px;
 isolation:isolate;
 background:linear-gradient(110deg,#121216,#430914);
 display:flex;
 align-items:center;
 padding:55px;
 border-radius:18px;
 overflow:hidden;
 border:1px solid #4a1d27;
}
.hero img{
 position:absolute;
 right:0;
 top:0;
 width:60%;
 height:100%;
 object-fit:cover;
 z-index:-2;
}
.hero:after{
 content:'';
 position:absolute;
 inset:0;
 z-index:-1;
 background:linear-gradient(90deg,#101013 20%,#101013e6 40%,transparent 85%);
}
.hero h1{
 font-size:clamp(47px,6vw,85px);
 font-weight:1000;
 letter-spacing:-2px;
 line-height:.99;
 font-style:italic;
 margin:18px 0;
}
.hero h1 span{color:var(--red)}
.hero p{max-width:420px;color:#bbb}
.eyebrow{
 color:#ff4058;
 font-weight:800;
 letter-spacing:2px;
 text-transform:uppercase;
 font-size:11px;
}
.stats{
 display:grid;
 grid-template-columns:repeat(3,1fr);
 gap:14px;
 margin:20px 0;
}
.stat{
 background:linear-gradient(120deg,#211b20,#151518);
 border:1px solid var(--line);
 border-radius:12px;
 padding:23px;
}
.stat b{
 display:block;
 font-size:33px;
 margin-bottom:7px;
}
.stat small{
 color:var(--muted);
 font-size:11px;
 text-transform:uppercase;
}
.layout{
 display:grid;
 grid-template-columns:minmax(0,1.65fr) minmax(0,1fr);
 gap:24px;
}
.grid{
 display:grid;
 grid-template-columns:repeat(4,1fr);
 gap:16px;
}
.card{
 padding:25px 15px;
 background:#151518;
 border:1px solid var(--line);
 border-top:3px solid var(--club,#ee1936);
 border-radius:13px;
 text-align:center;
 transition:.25s;
 overflow-wrap:anywhere;
}
.card:hover{
 transform:translateY(-5px);
 background:#211c20;
 border-color:var(--club,#ee1936);
}
.card .badge{
 margin:0 auto 18px;
 width:90px;
 height:90px;
}
.card .shield{font-size:20px}
.card h3{margin-bottom:9px}
.card small{color:var(--muted)}
table{
 width:100%;
 border-collapse:collapse;
 text-align:center;
}
th{
 font-size:11px;
 color:var(--muted);
 text-transform:uppercase;
 background:#1d1d21;
 height:46px;
}
td{
 height:64px;
 font-size:15px;
 border-top:1px solid var(--line);
 padding:6px;
}
tbody tr:hover{background:#241c21}
tbody tr:first-child{background:#3a141a55}
.teamname{
 display:flex;
 align-items:center;
 gap:12px;
 text-align:left;
 font-weight:700;
}
.rank{
 background:#26262b;
 color:#bbb;
 width:29px;
 height:29px;
 display:inline-grid;
 place-items:center;
 border-radius:6px;
 font-size:13px;
 font-weight:800;
}
.r1{background:#ffbf36;color:#301b00}
.r2{background:#c4c5d1;color:#222}
.r3{background:#d88855;color:#311900}
.green{color:#41d99f}
.red{color:#ff5066}
.match{
 padding:20px;
 border-bottom:1px solid var(--line);
 text-align:center;
}
.matchrow{
 display:grid;
 grid-template-columns:1fr auto 1fr;
 align-items:center;
 gap:12px;
 margin-top:13px;
 font-size:14px;
 font-weight:700;
}
.matchrow .badge{margin:0 auto 8px}
.score{
 padding:13px;
 background:#28282f;
 border-radius:8px;
 font-size:21px;
}
.row{
 display:flex;
 justify-content:space-between;
 align-items:center;
 gap:14px;
 padding:18px;
 border-bottom:1px solid var(--line);
 overflow-wrap:anywhere;
}
.row:last-child{border:0}
.row:hover{background:#202026}
.staffname{
 font-size:18px;
 font-weight:800;
}
.telegram{color:#57b9ff;font-weight:700}
.form{display:grid;gap:15px}
label{font-size:13px;color:#c5c5cb}
input,select,textarea{
 background:#0c0c10;
 color:white;
 padding:14px;
 width:100%;
 border:1px solid #35353b;
 border-radius:8px;
 outline:none;
 margin-top:6px;
}
input:focus,select:focus,textarea:focus{
 border-color:var(--red);
}
textarea{min-height:150px;resize:vertical}
details{
 padding:20px;
 background:#151518;
 border:1px solid var(--line);
 margin-bottom:12px;
 border-radius:10px;
}
summary{cursor:pointer;font-weight:700}
details form{margin-top:17px}
.notice{
 background:#163b2b;
 color:#8df1bd;
 border-radius:10px;
 padding:18px;
 margin:15px 0;
}
.empty{
 padding:32px;
 text-align:center;
 color:var(--muted);
}
.progress{
 background:#303036;
 height:13px;
 border-radius:20px;
 overflow:hidden;
}
.progress div{
 height:100%;
 background:linear-gradient(90deg,#9d071e,#ff2945);
 border-radius:20px;
}
.pre{
 white-space:pre-wrap;
 overflow-wrap:anywhere;
}
footer{
 margin-top:60px;
 border-top:1px solid var(--line);
 padding:35px 0;
 color:var(--muted);
 font-size:13px;
}
@media(max-width:1000px){
 .navbar{flex-wrap:wrap;gap:8px}
 nav{width:100%}
 .layout{grid-template-columns:1fr}
 .grid{grid-template-columns:repeat(3,1fr)}
 .hero{padding:35px}
 html{scroll-padding-top:145px}
}
@media(max-width:650px){
 .wrap{width:94%}
 .top{font-size:8px}
 .brand{font-size:29px}
 .brand img{width:43px;height:43px}
 .hero{
  min-height:490px;
  padding:23px;
  align-items:flex-end;
 }
 .hero img{width:100%;height:85%}
 .hero:after{
  background:linear-gradient(0deg,#101013 15%,#101013dd 37%,transparent 90%);
 }
 .hero h1{font-size:43px}
 .hero p{font-size:13px}
 .stats{gap:8px}
 .stat{padding:12px}
 .stat b{font-size:23px}
 .stat small{font-size:9px}
 .grid{grid-template-columns:repeat(2,1fr);gap:10px}
 .card{padding:20px 8px}
 .card h3{font-size:15px}
 .card .badge{width:70px;height:70px}
 .card .shield{font-size:16px}
 .badge{width:32px;height:32px}
 .shield{font-size:8px}
 td{font-size:12px;padding:3px;height:54px}
 th{font-size:9px}
 .teamname{font-size:12px;gap:7px}
 .rank{width:22px;height:23px;font-size:11px}
 .pad{padding:17px}
 h2{font-size:21px}
 .btn{padding:13px 14px;font-size:11px}
 .row{flex-wrap:wrap;padding:15px}
 .staffname{font-size:16px}
 .section{margin:30px 0}
}
"""


BASE = """
<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport"
 content="width=device-width, initial-scale=1">

<title>{{ title }} — FTCL</title>

<style>{{ css|safe }}</style>
</head>

<body>

{% macro token() %}
<input type="hidden" name="csrf" value="{{ csrf_token }}">
{% endmacro %}

{% macro badge(t) %}
<div class="badge">

{% if t.logo %}
<img src="/uploads/{{ t.logo }}" alt="{{ t.name }}">
{% else %}
<div class="shield" style="--club:{{ t.color }}">
{{ t.code }}
</div>
{% endif %}

</div>
{% endmacro %}

{% macro match(m) %}
<div class="match">

<small class="muted">
{{ m.day }} декабря • {{ m.hour }}:00 МСК
• Тур {{ m.round_name }}
</small>

<div class="matchrow">

<a href="/team/{{ m.home }}">
{{ badge(teammap[m.home]) }}
{{ m.home_name }}
</a>

<div class="score">
{% if m.home_score is not none %}
{{ m.home_score }}:{{ m.away_score }}
{% else %}
VS
{% endif %}
</div>

<a href="/team/{{ m.away }}">
{{ badge(teammap[m.away]) }}
{{ m.away_name }}
</a>

</div>
</div>
{% endmacro %}

<div class="top">
<div class="wrap flex between">

<span>FUTURE PUCK CLINE LEAGUE CHAT</span>

<a href="https://www.twitch.tv/{{ settings.channel }}"
 target="_blank" rel="noopener"
 style="color:#b28bff;font-weight:800">
TWITCH ↗
</a>

</div>
</div>

<header>
<div class="wrap navbar">

<a class="brand" href="/">
<img src="/league-logo"
 onerror="this.style.display='none'" alt="FTCL">
<div>FT<span>CL</span></div>
</a>

<nav>

<a href="/">Главная</a>
<a href="/#news">Новости</a>
<a href="/calendar">Матчи</a>
<a href="/#standings">Таблица</a>
<a href="/#teams">Команды</a>
<a href="/streams" style="color:#b18aff">Трансляции</a>
<a href="/market">Биржа</a>
<a href="/complaints" class="red">Жалобы</a>
<a href="/tracking">Обращения</a>
<a href="/staff">Стафф</a>
<a href="/admin">
{{ 'Управление' if session.get('owner') else 'Войти' }}
</a>

</nav>
</div>
</header>

<main class="wrap">

{% for message in get_flashed_messages() %}
<div class="notice">{{ message }}</div>
{% endfor %}

<!--PAGE-->

</main>

<footer>
<div class="wrap flex between">

<div>
<div class="brand">FT<span>CL</span></div>
<p>Future Puck Cline League Chat</p>
<small>Виртуальная хоккейная лига PUCK</small>
</div>

<div class="flex">
<a href="/staff">Администрация</a>
<a href="/complaints">Обращения</a>
<a href="/streams">Twitch</a>
<a href="/admin">Управление</a>
</div>

</div>
</footer>

</body>
</html>
"""


def page(content, title="Главная", **context):
    teams = get_teams()

    return render_template_string(
        BASE.replace("<!--PAGE-->", content),
        title=title,
        css=CSS,
        teams=teams,
        teammap={t["id"]: t for t in teams},
        settings=one("SELECT * FROM settings WHERE id=1"),
        csrf_token=csrf(),
        categories=CATEGORIES,
        statuses=STATUSES,
        **context
    )


@app.get("/")
def home():
    matches = get_matches()

    upcoming = [
        m for m in matches
        if m["home_score"] is None
    ][:4]

    news = query("""
        SELECT * FROM news
        ORDER BY id DESC LIMIT 5
    """)

    return page("""
    <div class="strip">
    {% for t in teams %}
    <a href="/team/{{ t.id }}" title="{{ t.name }}">
    {{ badge(t) }}
    </a>
    {% endfor %}
    </div>

    <section class="hero">

    <img src="/league-logo"
         alt="FTCL"
         onerror="this.style.display='none'">

    <div>
    <div class="eyebrow">
    PUCK • Официальный портал лиги
    </div>

    <h1>ХОККЕЙ<br>НОВОГО<br>
    <span>ПОКОЛЕНИЯ</span></h1>

    <p>
    12 команд. Один лёд.
    Одна цель — чемпионство.
    </p>

    <div class="flex">
    <a class="btn" href="#standings">Таблица</a>
    <a class="btn outline" href="/calendar">
    Календарь
    </a>
    </div>
    </div>

    </section>

    <div class="stats">
    <div class="stat">
    <b>{{ teams|length }}</b>
    <small>Команд</small>
    </div>

    <div class="stat">
    <b>{{ teams[0].name }}</b>
    <small>Лидер чемпионата</small>
    </div>

    <div class="stat">
    <b>{{ teams[0].points }}</b>
    <small>Очков у лидера</small>
    </div>
    </div>

    <section class="section panel pad">

    <div class="flex between">
    <h2>Прогресс сезона</h2>

    <strong class="red" style="font-size:25px">
    {{ (settings.completed/settings.total*100)|round(1) }}%
    </strong>
    </div>

    <div class="progress">
    <div style="width:{{ settings.completed/settings.total*100 }}%">
    </div>
    </div>

    <div class="stats">
    <div class="stat">
    <b>{{ settings.completed }}</b>
    <small>Завершено туров</small>
    </div>

    <div class="stat">
    <b>{{ settings.total-settings.completed }}</b>
    <small>Осталось туров</small>
    </div>

    <div class="stat">
    <b>{{ settings.total }}</b>
    <small>Всего туров</small>
    </div>
    </div>

    </section>

    <div class="layout">

    <section id="standings">
    <h2>Турнирная таблица</h2>

    <div class="panel">
    <table>

    <thead>
    <tr>
    <th>№</th>
    <th style="text-align:left">Команда</th>
    <th>И</th>
    <th>Раз</th>
    <th>Очк</th>
    </tr>
    </thead>

    <tbody>

    {% for t in teams %}
    <tr>

    <td>
    <span class="rank r{{ loop.index }}">
    {{ loop.index }}
    </span>
    </td>

    <td>
    <a class="teamname" href="/team/{{ t.id }}">
    {{ badge(t) }}
    {{ t.name }}
    </a>
    </td>

    <td>{{ t.games }}</td>

    <td class="{{ 'green' if t.diff > 0 else 'red' if t.diff < 0 else '' }}">
    {{ '+' if t.diff > 0 else '' }}{{ t.diff }}
    </td>

    <td><strong>{{ t.points }}</strong></td>

    </tr>
    {% endfor %}

    </tbody>
    </table>

    <div class="pad muted" style="font-size:12px">
    И — матчи • Раз — разница шайб • Очк — очки
    </div>
    </div>

    </section>

    <aside>

    <h2>Ближайшие матчи</h2>

    <div class="panel">

    {% for m in upcoming %}
    {{ match(m) }}
    {% else %}
    <div class="empty">Нет запланированных матчей.</div>
    {% endfor %}

    </div>

    <a class="btn outline" href="/calendar"
       style="margin-top:15px;width:100%">
    Все матчи →
    </a>

    <section class="section" id="news">

    <h2>Новости лиги</h2>

    {% for n in news %}
    <article class="panel pad" style="margin-bottom:15px">
    <small class="red">{{ n.created }}</small>
    <h3 style="margin-top:12px">{{ n.title }}</h3>
    <p class="pre muted">{{ n.body }}</p>
    </article>

    {% else %}
    <div class="panel pad">
    <h3>Добро пожаловать в FTCL!</h3>
    <p class="muted">
    Следите за чемпионатом, составами
    и результатами матчей нашей лиги.
    </p>
    </div>
    {% endfor %}

    </section>

    </aside>
    </div>

    <section class="section" id="teams">
    <h2>Команды чемпионата</h2>

    <div class="grid">
    {% for t in teams %}

    <a class="card" href="/team/{{ t.id }}"
       style="--club:{{ t.color }}">

    {{ badge(t) }}

    <h3>{{ t.name }}</h3>
    <small>{{ t.city }}</small>

    <p style="margin:18px 0 0">
    {{ loop.index }} место • {{ t.points }} очк.
    </p>

    </a>

    {% endfor %}
    </div>

    </section>

    <section class="section panel pad">
    <h2>Стань частью FTCL</h2>

    <p class="muted">
    Ищешь команду или новых игроков?
    Размести анкету на бирже.
    </p>

    <div class="flex">
    <a href="/market" class="btn">Биржа игроков</a>
    <a href="/streams" class="btn purple">Twitch</a>
    <a href="/staff" class="btn outline">Администрация</a>
    </div>
    </section>
    """, upcoming=upcoming, news=news)


@app.get("/team/<int:team_id>")
def team_page(team_id):
    team = one(
        "SELECT * FROM teams WHERE id=?",
        (team_id,)
    )

    if not team:
        abort(404)

    players = []

    for line in team["roster"].splitlines():
        if line.strip():
            name, _, role = line.partition("|")
            players.append((
                name.strip(),
                role.strip()
            ))

    matches = [
        m for m in get_matches()
        if team_id in (m["home"], m["away"])
    ]

    return page("""
    <section class="section">

    <div class="card" style="--club:{{ t.color }}">
    {{ badge(t) }}
    <h2>{{ t.name }}</h2>
    <p class="muted">{{ t.city }} • FTCL</p>
    </div>

    <div class="stats">
    <div class="stat">
    <b>{{ t.games }}</b><small>Игры</small>
    </div>

    <div class="stat">
    <b>{{ '+' if t.diff > 0 else '' }}{{ t.diff }}</b>
    <small>Разница шайб</small>
    </div>

    <div class="stat">
    <b>{{ t.points }}</b><small>Очки</small>
    </div>
    </div>

    <h2>Состав команды</h2>
    <div class="panel">
    {% for name,role in players %}
    <div class="row">
    <strong>{{ name }}</strong>
    <small class="muted">{{ role }}</small>
    </div>
    {% else %}
    <div class="empty">Состав ещё не опубликован.</div>
    {% endfor %}
    </div>

    <h2 style="margin-top:35px">Матчи команды</h2>

    <div class="panel">
    {% for m in matches %}
    {{ match(m) }}
    {% endfor %}
    </div>

    </section>
    """, team["name"],
        t=team,
        players=players,
        matches=matches
    )


@app.get("/calendar")
def calendar():
    days = {}

    for match in get_matches():
        days.setdefault(
            match["day"], []
        ).append(match)

    return page("""
    <section class="section">
    <h2>Календарь матчей</h2>

    <p class="muted">
    Декабрь 2026 • Московское время
    </p>

    <div class="flex">

    {% for day in days %}
    <a class="btn outline" href="#day{{ day }}">
    {{ day }}.12
    </a>
    {% endfor %}

    </div>

    {% for day,matches in days.items() %}

    <section id="day{{ day }}" class="section">
    <h2>
    {{ day }} декабря • Тур {{ matches[0].round_name }}
    </h2>

    <div class="panel">
    {% for m in matches %}
    {{ match(m) }}
    {% endfor %}
    </div>

    </section>

    {% endfor %}
    </section>
    """, "Календарь", days=days)


@app.get("/staff")
def staff_page():
    return page("""
    <section class="section">
    <h2>Администрация FTCL</h2>

    <p class="muted">
    Нажмите на сотрудника для связи в Telegram.
    </p>

    <div class="panel">

    {% for s in staff %}

    <a class="row"
       href="https://t.me/{{ s.telegram }}"
       target="_blank"
       rel="noopener noreferrer">

    <span class="staffname">
    {% if s.id == 1 %}👑{% endif %}
    {{ s.nickname }}
    </span>

    <span class="{{ 'red' if s.id < 4 else 'muted' }}">
    {{ s.role }}
    </span>

    <span class="telegram">
    @{{ s.telegram }} ↗
    </span>

    </a>

    {% endfor %}

    </div>

    <div class="section panel pad">
    <h3>Официальные обращения</h3>
    <p class="muted">
    Для рассмотрения спорных ситуаций
    воспользуйтесь системой жалоб.
    </p>
    <a href="/complaints" class="btn">Подать жалобу</a>
    </div>

    </section>
    """, "Администрация",
        staff=query("SELECT * FROM staff ORDER BY id")
    )


@app.get("/streams")
def streams():
    parent = os.getenv(
        "FTCL_TWITCH_PARENT",
        "localhost"
    )

    if not re.fullmatch(
        r"[A-Za-z0-9.-]+", parent
    ):
        abort(500)

    return page("""
    <section class="section">
    <h2>Трансляции FTCL</h2>

    <div class="panel">
    <iframe
        title="FTCL Twitch"
        src="https://player.twitch.tv/?channel={{ settings.channel }}&parent={{ parent }}&autoplay=false"
        style="width:100%;aspect-ratio:16/9;border:0;display:block"
        allowfullscreen>
    </iframe>

    <div class="pad">
    <h3 style="color:#b28aff">FTCL STREAM</h3>

    <div class="flex">
    <a class="btn purple"
       href="https://www.twitch.tv/{{ settings.channel }}"
       target="_blank" rel="noopener">
    Смотреть на Twitch ↗
    </a>

    <a class="btn outline"
       href="https://www.twitch.tv/{{ settings.channel }}/videos"
       target="_blank" rel="noopener">
    Записи трансляций
    </a>
    </div>
    </div>
    </div>

    </section>
    """, "Трансляции", parent=parent)


@app.get("/complaints")
def complaints():
    return page("""
    <section class="section">
    <h2>Центр обращений</h2>

    <p class="muted">
    Выберите категорию жалобы.
    Обращения не публикуются в открытом доступе.
    </p>

    <div class="grid">

    {% for key,name in categories.items() %}
    {% if key not in ['team','recruit'] %}

    <a href="/request/{{ key }}" class="card">
    <h3>{{ name }}</h3>
    <p class="red">Подать жалобу →</p>
    </a>

    {% endif %}
    {% endfor %}

    </div>

    <div class="section">
    <a href="/tracking" class="btn outline">
    Проверить обращение
    </a>
    </div>

    </section>
    """, "Жалобы")


@app.route("/request/<category>", methods=["GET", "POST"])
@limiter.limit("10 per hour", methods=["POST"])
def create_ticket(category):
    if category not in CATEGORIES:
        abort(404)

    market = category in ("team", "recruit")

    if request.method == "POST":
        nickname = text("nickname", 60)
        team = text("team", 100)
        subject = text("subject")
        body = text("body", 5000)
        contact = text("contact", 150)
        evidence = text("evidence", 1000)
        position = text("position", 80)

        if not nickname or not body or not contact:
            abort(400)

        if evidence:
            try:
                url = urlsplit(evidence)

                if url.scheme != "https" or not url.hostname:
                    abort(400)
            except ValueError:
                abort(400)

        if market:
            if not request.form.get("consent") or not position:
                abort(400)

            if category == "recruit" and not team:
                abort(400)

            hours = number("hours", 0, 1000000)
        else:
            hours = 0

        secret = secrets.token_urlsafe(20)
        date = datetime.now().strftime("%d.%m.%Y %H:%M")

        cursor = execute("""
            INSERT INTO tickets(
                category,nickname,team,subject,body,
                contact,evidence,position,hours,
                status,code_hash,created
            ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)
        """, (
            category, nickname, team, subject, body,
            contact, evidence, position, hours,
            STATUSES[0],
            generate_password_hash(secret),
            date
        ))

        return page("""
        <section class="section panel pad">
        <h2>Обращение принято</h2>

        <p>Номер обращения:</p>

        <h3>#FTCL-{{ ticket_id }}</h3>

        <p>Ваш секретный код:</p>

        <input value="{{ secret }}" readonly>

        <p class="muted">
        Сохраните номер и секретный код.
        Они понадобятся для просмотра решения.
        Не передавайте код другим людям.
        </p>

        <a class="btn" href="/tracking">
        Проверить обращение
        </a>

        </section>
        """, "Обращение принято",
            ticket_id=cursor.lastrowid,
            secret=secret
        )

    return page("""
    <section class="section panel pad">

    <h2>{{ categories[category] }}</h2>

    <form class="form" method="post">
    {{ token() }}

    <label>Ваш никнейм
    <input name="nickname" maxlength="60" required>
    </label>

    <label>Ваша команда
    <select name="team">
    <option value="">Без команды</option>
    {% for t in teams %}
    <option>{{ t.name }}</option>
    {% endfor %}
    </select>
    </label>

    {% if market %}

    <label>Позиция
    <select name="position">
    <option>Нападающий</option>
    <option>Защитник</option>
    <option>Вратарь</option>
    <option>Полевой</option>
    <option>Универсал</option>
    </select>
    </label>

    <label>Количество часов в PUCK
    <input name="hours" type="number"
           min="0" value="0" required>
    </label>

    {% else %}

    <label>На кого или на что подаётся жалоба
    <input name="subject" maxlength="200">
    </label>

    <label>Ссылка на доказательства
    <input name="evidence" type="url"
           placeholder="https://...">
    </label>

    {% endif %}

    <label>
    {{ 'Информация об анкете' if market else 'Описание ситуации' }}
    <textarea name="body" maxlength="5000"
              required></textarea>
    </label>

    <label>Telegram или Discord
    <input name="contact" maxlength="150" required>
    </label>

    {% if market %}
    <label class="flex">
    <input type="checkbox" name="consent"
           style="width:auto" required>
    Согласен на публикацию анкеты и контакта
    после одобрения.
    </label>
    {% endif %}

    <button class="btn">
    Отправить
    </button>

    </form>
    </section>
    """, CATEGORIES[category],
        category=category,
        market=market
    )


@app.route("/tracking", methods=["GET", "POST"])
@limiter.limit("20 per minute", methods=["POST"])
def tracking():
    item = None
    error = False
    history = []

    if request.method == "POST":
        ticket_id = text("ticket_id", 20)
        ticket_id = ticket_id.upper().replace("#FTCL-", "")

        if ticket_id.isdigit() and len(ticket_id) <= 12:
            candidate = one("""
                SELECT * FROM tickets WHERE id=?
            """, (int(ticket_id),))

            if candidate and check_password_hash(
                candidate["code_hash"],
                text("code", 100)
            ):
                item = candidate

                history = query("""
                    SELECT * FROM history
                    WHERE ticket_id=?
                    ORDER BY id DESC
                """, (item["id"],))

        if not item:
            error = True

    return page("""
    <section class="section panel pad">

    <h2>Мои обращения</h2>

    <form method="post" class="form">
    {{ token() }}

    <input name="ticket_id"
           placeholder="Номер обращения" required>

    <input type="password" name="code"
           placeholder="Секретный код" required>

    <button class="btn">Проверить статус</button>
    </form>

    {% if error %}
    <p class="red">Неверный номер или код.</p>
    {% endif %}

    {% if item %}

    <div class="section">
    <h3>#FTCL-{{ item.id }}</h3>

    <p>{{ categories[item.category] }}</p>

    <p class="green">{{ item.status }}</p>

    <p class="pre">{{ item.body }}</p>

    <h3>История рассмотрения</h3>

    {% for event in history %}

    <div class="panel pad">
    <strong>{{ event.status }}</strong>
    <p class="pre">{{ event.answer }}</p>
    <small class="muted">{{ event.created }}</small>
    </div>

    {% else %}

    <p class="muted">
    Администрация ещё не оставила ответа.
    </p>

    {% endfor %}
    </div>
    {% endif %}

    </section>
    """, "Мои обращения",
        item=item,
        error=error,
        history=history
    )


@app.get("/market")
def market():
    category = request.args.get("type", "team")

    if category not in ("team", "recruit"):
        abort(400)

    items = query("""
        SELECT nickname,team,body,position,hours,contact
        FROM tickets
        WHERE category=? AND status='Одобрено'
        ORDER BY id DESC
    """, (category,))

    return page("""
    <section class="section">
    <h2>Биржа игроков</h2>

    <div class="flex">

    <a class="btn outline" href="/market?type=team">
    Ищу команду
    </a>

    <a class="btn outline" href="/market?type=recruit">
    Ищем игроков
    </a>

    <a class="btn" href="/request/{{ category }}">
    + Разместить анкету
    </a>

    </div>

    <div class="section grid">

    {% for item in items %}

    <div class="card">
    <h3>
    {{ item.nickname if category == 'team' else item.team }}
    </h3>

    <strong class="red">{{ item.position }}</strong>

    <p>{{ item.hours }} часов в PUCK</p>

    <p class="pre muted">{{ item.body }}</p>

    <strong>{{ item.contact }}</strong>
    </div>

    {% else %}
    <div class="panel pad">
    Пока нет опубликованных анкет.
    </div>
    {% endfor %}

    </div>
    </section>
    """, "Биржа игроков",
        category=category,
        items=items
    )


@app.route("/login", methods=["GET", "POST"])
@limiter.limit("8 per minute", methods=["POST"])
def login():
    error = False

    if session.get("owner"):
        return redirect("/admin")

    if request.method == "POST":
        owner = one("""
            SELECT * FROM owners WHERE login=?
        """, (text("login", 60),))

        password = request.form.get("password", "")

        if owner and check_password_hash(
            owner["password_hash"], password
        ):
            session.clear()
            session["owner"] = owner["login"]
            session.permanent = True
            return redirect("/admin")

        error = True

    return page("""
    <section class="panel pad"
             style="max-width:440px;margin:90px auto">

    <div class="eyebrow">FTCL CONTROL</div>

    <h2 style="margin-top:20px">Авторизация</h2>

    <form method="post" class="form">
    {{ token() }}

    <input name="login" placeholder="Логин"
           autocomplete="username" required>

    <input name="password" type="password"
           placeholder="Пароль"
           autocomplete="current-password" required>

    <button class="btn">Войти</button>

    </form>

    {% if error %}
    <p class="red">Неверный логин или пароль.</p>
    {% endif %}

    </section>
    """, "Авторизация", error=error)


@app.post("/logout")
@owner_only
def logout():
    session.clear()
    return redirect("/")


@app.get("/admin")
@owner_only
def admin():
    tickets = query("""
        SELECT * FROM tickets ORDER BY id DESC
    """)

    matches = get_matches()

    return page("""
    <section class="section">

    <div class="flex between">

    <div>
    <div class="eyebrow">FTCL CONTROL</div>
    <h2 style="margin-top:15px">Панель владельца</h2>
    <p>👑 Takumi — Владелец</p>
    </div>

    <form method="post" action="/logout">
    {{ token() }}
    <button class="btn outline">Выйти</button>
    </form>

    </div>

    <div class="stats">
    <div class="stat">
    <b>{{ teams|length }}</b><small>Команды</small>
    </div>

    <div class="stat">
    <b>{{ matches|length }}</b><small>Матчи</small>
    </div>

    <div class="stat">
    <b>{{ waiting }}</b><small>Новые запросы</small>
    </div>
    </div>

    <div class="flex">

    <a class="btn" href="#requests">Запросы</a>
    <a class="btn outline" href="#editteams">Команды</a>
    <a class="btn outline" href="#editmatches">Матчи</a>
    <a class="btn outline" href="#editstaff">Стафф</a>
    <a class="btn outline" href="#editnews">Новости</a>

    </div>

    </section>

    <section class="section panel pad">
    <h2>Настройки сайта</h2>

    <form method="post" action="/admin/settings"
          enctype="multipart/form-data" class="form">

    {{ token() }}

    <label>Логотип FTCL
    <input type="file" name="logo"
           accept="image/png,image/jpeg,image/webp">
    </label>

    <label>Всего туров
    <input type="number" name="total"
           value="{{ settings.total }}" min="1" required>
    </label>

    <label>Завершено туров
    <input type="number" name="completed"
           value="{{ settings.completed }}" min="0" required>
    </label>

    <label>Название Twitch-канала
    <input name="channel"
           value="{{ settings.channel }}" required>
    </label>

    <button class="btn">Сохранить настройки</button>
    </form>
    </section>

    <section id="requests" class="section">
    <h2>Входящие запросы</h2>

    {% for item in tickets %}

    <details>
    <summary>
    #{{ item.id }} • {{ categories[item.category] }}
    • {{ item.status }}
    </summary>

    <p>Автор: {{ item.nickname }}</p>
    <p>Команда: {{ item.team }}</p>
    <p>Контакт: {{ item.contact }}</p>
    <p>Дата: {{ item.created }}</p>

    {% if item.subject %}
    <p>Предмет жалобы: {{ item.subject }}</p>
    {% endif %}

    {% if item.position %}
    <p>Позиция: {{ item.position }}</p>
    <p>Часы: {{ item.hours }}</p>
    {% endif %}

    <p class="pre">{{ item.body }}</p>

    {% if item.evidence %}
    <a href="{{ item.evidence }}"
       target="_blank" rel="noopener noreferrer"
       class="btn outline">
    Доказательства ↗
    </a>
    {% endif %}

    <form method="post"
          action="/admin/ticket/{{ item.id }}"
          class="form">

    {{ token() }}

    <select name="status">
    {% for status in statuses %}
    <option {% if item.status == status %}selected{% endif %}>
    {{ status }}
    </option>
    {% endfor %}
    </select>

    <textarea name="answer"
              placeholder="Ответ заявителю">{{ item.answer }}</textarea>

    <button class="btn">Сохранить решение</button>

    </form>
    </details>

    {% else %}
    <div class="panel empty">
    Обращений пока нет.
    </div>
    {% endfor %}

    </section>

    <section id="editteams" class="section">
    <h2>Команды и таблица</h2>

    {% for t in teams %}
    <details>

    <summary>{{ t.name }} — {{ t.points }} очков</summary>

    <form method="post"
          enctype="multipart/form-data"
          action="/admin/team/{{ t.id }}"
          class="form">

    {{ token() }}

    <label>Название
    <input name="name" value="{{ t.name }}" required>
    </label>

    <label>Город
    <input name="city" value="{{ t.city }}">
    </label>

    <label>Логотип команды
    <input type="file" name="logo"
           accept="image/png,image/jpeg,image/webp">
    </label>

    <label>Игры
    <input type="number" name="games"
           min="0" value="{{ t.games }}" required>
    </label>

    <label>Разница шайб
    <input type="number" name="diff"
           value="{{ t.diff }}" required>
    </label>

    <label>Очки
    <input type="number" name="points"
           min="0" value="{{ t.points }}" required>
    </label>

    <label>Состав команды
    <textarea rows="12"
              name="roster">{{ t.roster }}</textarea>
    </label>

    <small class="muted">
    Формат: #99 Никнейм | Позиция
    </small>

    <button class="btn">Сохранить команду</button>

    </form>
    </details>
    {% endfor %}

    </section>

    <section id="editmatches" class="section">
    <h2>Результаты матчей</h2>

    <p class="muted">
    Турнирная таблица обновляется отдельно.
    Для отмены результата очистите оба поля счёта.
    </p>

    {% for m in matches %}
    <details>

    <summary>
    {{ m.day }}.12 • {{ m.hour }}:00 •
    {{ m.home_name }} — {{ m.away_name }}

    {% if m.home_score is not none %}
    ({{ m.home_score }}:{{ m.away_score }})
    {% endif %}
    </summary>

    <form method="post"
          action="/admin/match/{{ m.id }}"
          class="form">

    {{ token() }}

    <label>День декабря
    <input type="number" name="day"
           min="1" max="31"
           value="{{ m.day }}" required>
    </label>

    <label>Время начала, час МСК
    <input type="number" name="hour"
           min="0" max="23"
           value="{{ m.hour }}" required>
    </label>

    <label>Номер тура
    <input name="round_name"
           value="{{ m.round_name }}" required>
    </label>

    <label>{{ m.home_name }}
    <input type="number" name="home_score"
           min="0"
           value="{{ m.home_score if m.home_score is not none else '' }}">
    </label>

    <label>{{ m.away_name }}
    <input type="number" name="away_score"
           min="0"
           value="{{ m.away_score if m.away_score is not none else '' }}">
    </label>

    <button class="btn">Сохранить матч</button>
    </form>

    </details>
    {% endfor %}
    </section>

    <section id="editstaff" class="section">
    <h2>Администрация</h2>

    {% for s in staff %}
    <details>
    <summary>{{ s.nickname }} — {{ s.role }}</summary>

    <form method="post"
          action="/admin/staff/{{ s.id }}"
          class="form">

    {{ token() }}

    <label>Никнейм
    <input name="nickname"
           value="{{ s.nickname }}" required>
    </label>

    <label>Должность
    <input name="role"
           value="{{ s.role }}" required>
    </label>

    <label>Telegram без @
    <input name="telegram"
           value="{{ s.telegram }}" required>
    </label>

    <button class="btn">Сохранить сотрудника</button>
    </form>

    </details>
    {% endfor %}

    </section>

    <section id="editnews" class="section">
    <h2>Новости</h2>

    <div class="panel pad">
    <form method="post" action="/admin/news" class="form">
    {{ token() }}

    <input name="title"
           placeholder="Заголовок новости" required>

    <textarea name="body"
              placeholder="Текст новости" required></textarea>

    <button class="btn">Опубликовать</button>
    </form>
    </div>

    {% for n in news %}
    <details>
    <summary>{{ n.title }}</summary>

    <form method="post"
          action="/admin/news/{{ n.id }}"
          class="form">

    {{ token() }}

    <input name="title" value="{{ n.title }}" required>

    <textarea name="body" required>{{ n.body }}</textarea>

    <button class="btn">Сохранить</button>

    <button class="btn outline"
            name="delete" value="yes"
            onclick="return confirm('Удалить новость?')">
    Удалить
    </button>

    </form>
    </details>
    {% endfor %}

    </section>

    <section class="section panel pad">
    <h2>Смена пароля</h2>

    <form method="post"
          action="/admin/password"
          class="form">

    {{ token() }}

    <input type="password" name="old"
           placeholder="Текущий пароль" required>

    <input type="password" name="new"
           minlength="12"
           placeholder="Новый пароль" required>

    <button class="btn">Изменить пароль</button>

    </form>

    </section>
    """, "Управление",
        tickets=tickets,
        matches=matches,
        waiting=sum(
            item["status"] == STATUSES[0]
            for item in tickets
        ),
        staff=query("SELECT * FROM staff ORDER BY id"),
        news=query("SELECT * FROM news ORDER BY id DESC")
    )


@app.post("/admin/settings")
@owner_only
def admin_settings():
    total = number("total", 1, 500)
    completed = number("completed", 0, total)

    channel = text("channel", 25)

    if not re.fullmatch(
        r"[a-zA-Z0-9_]{1,25}", channel
    ):
        abort(400)

    logo = save_image(
        request.files.get("logo")
    )

    execute("""
        UPDATE settings SET
        completed=?,total=?,channel=?,
        logo=COALESCE(?,logo)
        WHERE id=1
    """, (completed, total, channel, logo))

    flash("Настройки сохранены.")
    return redirect("/admin")


@app.post("/admin/team/<int:team_id>")
@owner_only
def admin_team(team_id):
    name = text("name", 80)

    if not name:
        abort(400)

    games = number("games", 0, 100000)
    points = number("points", 0, 1000000)
    diff = number("diff", -1000000, 1000000)

    logo = save_image(
        request.files.get("logo")
    )

    execute("""
        UPDATE teams SET
        name=?,city=?,games=?,points=?,diff=?,
        roster=?,logo=COALESCE(?,logo)
        WHERE id=?
    """, (
        name, text("city", 80),
        games, points, diff,
        text("roster", 50000),
        logo, team_id
    ))

    flash("Команда обновлена.")
    return redirect("/admin#editteams")


@app.post("/admin/match/<int:match_id>")
@owner_only
def admin_match(match_id):
    home = text("home_score", 10)
    away = text("away_score", 10)

    if bool(home) != bool(away):
        flash("Нужно заполнить оба поля счёта.")
        return redirect("/admin#editmatches")

    home_score = number(
        "home_score", 0, 999
    ) if home else None

    away_score = number(
        "away_score", 0, 999
    ) if away else None

    execute("""
        UPDATE matches
        SET day=?,hour=?,round_name=?,
            home_score=?,away_score=?
        WHERE id=?
    """, (
        number("day", 1, 31),
        number("hour", 0, 23),
        text("round_name", 20),
        home_score, away_score, match_id
    ))

    flash("Матч сохранён.")
    return redirect("/admin#editmatches")


@app.post("/admin/staff/<int:staff_id>")
@owner_only
def admin_staff(staff_id):
    telegram = text("telegram", 33).lstrip("@")

    if not re.fullmatch(
        r"[A-Za-z0-9_]{5,32}", telegram
    ):
        flash("Проверьте Telegram-юзернейм.")
        return redirect("/admin#editstaff")

    execute("""
        UPDATE staff SET
        nickname=?,role=?,telegram=?
        WHERE id=?
    """, (
        text("nickname", 60),
        text("role", 100),
        telegram, staff_id
    ))

    flash("Сотрудник обновлён.")
    return redirect("/admin#editstaff")


@app.post("/admin/ticket/<int:ticket_id>")
@owner_only
def admin_ticket(ticket_id):
    status = text("status", 100)
    answer = text("answer", 5000)

    if status not in STATUSES:
        abort(400)

    date = datetime.now().strftime(
        "%d.%m.%Y %H:%M"
    )

    connection = db()

    with connection:
        cursor = connection.execute("""
            UPDATE tickets
            SET status=?,answer=?
            WHERE id=?
        """, (status, answer, ticket_id))

        if cursor.rowcount != 1:
            abort(404)

        connection.execute("""
            INSERT INTO history
            (ticket_id,status,answer,created)
            VALUES(?,?,?,?)
        """, (
            ticket_id, status, answer, date
        ))

    flash("Решение сохранено.")
    return redirect("/admin#requests")


@app.post("/admin/news")
@app.post("/admin/news/<int:news_id>")
@owner_only
def admin_news(news_id=None):
    title = text("title", 180)
    body = text("body", 50000)

    if news_id and request.form.get("delete") == "yes":
        execute(
            "DELETE FROM news WHERE id=?",
            (news_id,)
        )

    elif title and body:

        if news_id:
            execute("""
                UPDATE news SET title=?,body=?
                WHERE id=?
            """, (title, body, news_id))

        else:
            execute("""
                INSERT INTO news(title,body,created)
                VALUES(?,?,?)
            """, (
                title, body,
                datetime.now().strftime("%d.%m.%Y")
            ))
    else:
        abort(400)

    flash("Новости обновлены.")
    return redirect("/admin#editnews")


@app.post("/admin/password")
@owner_only
def admin_password():
    owner = one("""
        SELECT * FROM owners WHERE login='Takumi'
    """)

    old = request.form.get("old", "")
    new = request.form.get("new", "")

    if len(new) < 12 or not check_password_hash(
        owner["password_hash"], old
    ):
        flash("Проверьте текущий и новый пароли.")
        return redirect("/admin")

    execute("""
        UPDATE owners SET password_hash=?
        WHERE login='Takumi'
    """, (generate_password_hash(new),))

    session.clear()
    flash("Пароль изменён. Войдите снова.")
    return redirect("/login")


if __name__ == "__main__":
    with app.app_context():
        initialize()

    print()
    print("=" * 50)
    print("         FTCL HOCKEY LEAGUE")
    print("=" * 50)
    print()
    print("Сервер запущен!")
    print()
    print("Сайт: http://localhost:8000")
    print("Админка: http://localhost:8000/admin")
    print("Логин: Takumi")
    print()
    print("Не закрывайте это окно во время работы сайта.")
    print("Для остановки нажмите Ctrl+C.")
    print()

    if os.getenv("FTCL_NO_BROWSER") != "1":
        threading.Timer(
            1.5,
            lambda: webbrowser.open(
                "http://localhost:8000"
            )
        ).start()

    serve(
        app,
        host="127.0.0.1",
        port=8000
    )