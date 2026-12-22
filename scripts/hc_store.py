#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""hc_store.py — user-local store for handwritten-conspect (NOT in git).

The skill repo (SKILL.md + scripts/) is shared and updated from GitHub. This store is the
"second half" for a concrete user: profile, device calibration data, ready fonts, journal.

Store location: %HC_HOME% or %USERPROFILE%\\.config\\opencode\\handwritten-conspect
Layout:
  profile.json      structured profile: prefs, devices, fonts index
  USER.md           human/agent readable summary (auto-generated from profile.json + notes.md)
  notes.md          append-only journal (agent writes important events here)
  fonts/<id>/       font register: meta.json + glyphs/*.npy|png + forms/* (source scans)

CLI:
  python hc_store.py init
  python hc_store.py path
  python hc_store.py show [--json]
  python hc_store.py log "text"
  python hc_store.py pref set KEY VALUE      | pref list
  python hc_store.py device upsert --id ID (--json-file F | --json STR)
  python hc_store.py device list
  python hc_store.py font list | font use ID | font addons add|remove ID
  python hc_store.py font import-main --project <font_conspect> [--id main-v1] [--name "..."]
  python hc_store.py doctor
"""
import argparse
import datetime
import json
import os
import shutil
import sys

SCHEMA_VERSION = 1
DEFAULT_REL = os.path.join(".config", "opencode", "handwritten-conspect")

# ---------------- placement rules of the original two forms (moved out of the renderer) ----------------
SYM_LIFT_MM = {
    "sym_comma": -1.20, "sym_semicolon": 0.0, "sym_hyphen": 1.25, "sym_endash": 1.20, "sym_emdash": 1.20,
    "sym_equals": 0.75, "sym_laquo": 1.25, "sym_raquo": 1.25, "sym_dquote": 1.75, "sym_apos": 1.80,
    "sym_degree": 2.10, "sym_asterisk": 1.55, "sym_colon": 0.0, "sym_period": 0.0, "sym_ellipsis": 0.0,
    "sym_plus": 0.15, "sym_plusminus": 0.0, "sym_lparen": -0.10, "sym_rparen": -0.10,
    "sym_lbracket": 0.0, "sym_rbracket": 0.0, "sym_slash": 0.0, "sym_percent": 0.0, "sym_numero": 0.0,
}
SYM_SCALE_MUL = {"sym_semicolon": 0.62}
NEWSYM_CENTER = {
    "→": 1.9, "←": 1.9, "↑": 1.9, "↓": 1.9, "^": 2.8, "☆": 2.65, "~": 2.0, "<": 1.9, ">": 1.9, "≈": 2.0,
}
# links written by the user in forms 1-2 that looked bad/confusing and were disabled after QA
DISABLED_LINKS_RUS2 = {"че", "ол", "ан", "ом", "ал", "ат", "ое", "мо", "му", "ло"}
# symbols whose center-placement prompt is defined in NEWSYM_CENTER (gid lookup for overrides)
CENTER_SYMBOL_GIDS = ["sym2_arrow_right", "sym2_arrow_left", "sym2_arrow_up", "sym2_arrow_down",
                      "sym2_caret", "sym2_star", "sym2_tilde", "sym2_lt", "sym2_gt", "sym2_approx"]


def default_home():
    return os.environ.get("HC_HOME") or os.path.join(os.path.expanduser("~"), DEFAULT_REL)


def now_str():
    return datetime.datetime.now().strftime("%Y-%m-%d %H:%M")


def today_str():
    return datetime.date.today().isoformat()


def load_profile(home=None):
    home = home or default_home()
    p = os.path.join(home, "profile.json")
    if not os.path.exists(p):
        return None
    with open(p, encoding="utf-8") as f:
        return json.load(f)


def _tail_notes(home, n=14):
    p = os.path.join(home, "notes.md")
    if not os.path.exists(p):
        return []
    lines = [ln.rstrip() for ln in open(p, encoding="utf-8") if ln.strip().startswith("- ")]
    return lines[-n:]


def render_user_md(profile, home=None):
    """Writes USER.md — short, readable summary the agent loads at the start of work."""
    home = home or default_home()
    L = []
    L.append("# handwritten-conspect — локальный профиль пользователя")
    L.append("")
    L.append("> Этот файл сгенерирован `scripts/hc_store.py` из `profile.json` и `notes.md`.")
    L.append("> Он локальный (не в git) и описывает ТОЛЬКО этого пользователя: устройства, калибровки,")
    L.append("> готовые шрифты и предпочтения. Общую инструкцию см. в `SKILL.md` скилла.")
    L.append("> Обновлён: %s" % profile.get("updated", ""))
    L.append("")
    prefs = profile.get("prefs", {})
    L.append("## Предпочтения")
    L.append("- Режим по умолчанию: `%s` (варианты: `clean` — аккуратный, `natural` — естественный)" % prefs.get("mode", "natural"))
    L.append("- Базовый шрифт: `%s`" % (prefs.get("base_font") or "— (ещё не импортирован)"))
    addons = prefs.get("addons") or []
    L.append("- Natural-дополнения: %s" % (", ".join("`%s`" % a for a in addons) if addons else "— (natural работает на базовых вариантах)"))
    L.append("- Seed раскладки: `%s`" % prefs.get("seed", 20261221))
    L.append("")
    L.append("## Устройства")
    devices = profile.get("devices") or {}
    if not devices:
        L.append("- Пока не записаны. Запусти чек-ин `scripts/check_env.ps1` и сохрани устройство через `hc_store.py device upsert`.")
    for did, d in devices.items():
        L.append("### `%s` — %s" % (did, d.get("label", did)))
        pr = d.get("printer")
        if pr:
            L.append("- Принтер Windows: `%s`%s%s" % (
                pr.get("windows_name", "?"),
                ("; драйвер `%s`" % pr["driver"]) if pr.get("driver") else "",
                ("; порт `%s`" % pr["port"]) if pr.get("port") else ""))
            flags = []
            if pr.get("color") is False:
                flags.append("только ч/б")
            if pr.get("duplex") is False:
                flags.append("автодуплекса нет")
            if flags:
                L.append("- Особенности: " + ", ".join(flags))
            papers = pr.get("papers") or {}
            if papers:
                L.append("- Бумага (id): " + ", ".join("%s=%s" % (k, v.get("id")) for k, v in papers.items()))
            bins = pr.get("bins") or {}
            if bins:
                L.append("- Лотки (id): " + ", ".join("%s=%s" % (k, v) for k, v in bins.items()))
            for pid, pf in (pr.get("profiles") or {}).items():
                bits = []
                if "paper" in pf:
                    bits.append("paper=%s" % pf["paper"])
                if "source" in pf:
                    bits.append("source=%s" % pf["source"])
                if "offset_px" in pf:
                    bits.append("offset_px=%s" % (list(pf["offset_px"]),))
                if "paper_length_dmm" in pf:
                    bits.append("paper_length_dmm=%s" % pf["paper_length_dmm"])
                if "paper_width_dmm" in pf:
                    bits.append("paper_width_dmm=%s" % pf["paper_width_dmm"])
                L.append("- Профиль печати `%s`: %s" % (pid, "; ".join(bits)))
                for k in ("sheet_origin_mm", "y_trims_mm", "back_rotation_ax_ay_mm", "notes"):
                    if k in pf:
                        v = pf[k]
                        L.append("  - %s: %s" % (k, v if isinstance(v, str) else json.dumps(v, ensure_ascii=False)))
        sc = d.get("scanner")
        if sc:
            L.append("- Сканер: WIA `%s`; область %s мм; dpi %s%s" % (
                sc.get("wia_name", "?"),
                "×".join(str(x) for x in sc.get("max_area_mm", ["?", "?"])),
                "/".join(str(x) for x in sc.get("resolutions", [])),
                ("; " + sc["notes"]) if sc.get("notes") else ""))
        if d.get("notes"):
            L.append("- Заметки: %s" % d["notes"])
    L.append("")
    L.append("## Готовые шрифты (почерк)")
    fonts = profile.get("fonts") or {}
    if not fonts:
        L.append("- Пока нет. Заполненный бланк → `hc_extract.py --save-font <id>`.")
    for fid, f in fonts.items():
        L.append("### `%s` — %s" % (fid, f.get("name", fid)))
        L.append("- Роль: %s; глифов: %s (активных %s); создан: %s" % (
            f.get("role", "base"), f.get("glyph_count", "?"), f.get("active_count", "?"), f.get("created", "?")))
        if f.get("variants"):
            vs = []
            for kind, v in f["variants"].items():
                if isinstance(v, dict):
                    vs.append("%s: %s" % (kind, ", ".join("%s×%s" % (k, n) for k, n in v.items())))
                else:
                    vs.append("%s: %s" % (kind, v))
            L.append("- Варианты: " + "; ".join(vs))
        if f.get("disabled"):
            L.append("- Отключено после проверки: " + ", ".join(f["disabled"]))
        if f.get("coverage"):
            L.append("- Покрытие: %s" % f["coverage"])
        if f.get("notes"):
            L.append("- Заметки: %s" % f["notes"])
    L.append("")
    L.append("## Журнал (последние записи)")
    tail = _tail_notes(home)
    if tail:
        L.extend(tail)
    else:
        L.append("- (пусто)")
    L.append("")
    L.append("## Как пользоваться (агенту)")
    L.append("1. В начале работы прочитай этот файл; не переспрашивай то, что здесь уже есть.")
    L.append("2. Шрифт: `hc_layout.py --font %s` (natural добавит `addons`, если заполнены)." % (prefs.get("base_font") or "<id>"))
    L.append("3. Печать: только после явного «печатай» и подтверждения, что нужный лист вставлен; профиль печати — из devices выше.")
    L.append("4. После скана/калибровки/печати обнови хранилище: `hc_store.py log \"...\"`, `device upsert`, `font addons add`.")
    L.append("5. Общий `SKILL.md` и `scripts/` вручную не переписывай — они обновляются из GitHub (`git pull`).")
    L.append("")
    with open(os.path.join(home, "USER.md"), "w", encoding="utf-8") as f:
        f.write("\n".join(L))


def save_profile(profile, home=None):
    home = home or default_home()
    os.makedirs(home, exist_ok=True)
    profile["updated"] = now_str()
    with open(os.path.join(home, "profile.json"), "w", encoding="utf-8") as f:
        json.dump(profile, f, ensure_ascii=False, indent=1)
    render_user_md(profile, home)


def ensure_store(home=None):
    home = home or default_home()
    os.makedirs(os.path.join(home, "fonts"), exist_ok=True)
    prof = load_profile(home)
    if prof is None:
        prof = {
            "schema_version": SCHEMA_VERSION,
            "created": now_str(),
            "updated": now_str(),
            "owner": {"language": "ru"},
            "prefs": {"mode": "natural", "base_font": "", "addons": [], "seed": 20261221},
            "devices": {},
            "fonts": {},
        }
        with open(os.path.join(home, "notes.md"), "w", encoding="utf-8") as f:
            f.write("# handwritten-conspect — журнал пользователя\n\n")
    prof.setdefault("prefs", {}).setdefault("mode", "natural")
    prof["prefs"].setdefault("addons", [])
    prof["prefs"].setdefault("seed", 20261221)
    prof.setdefault("devices", {})
    prof.setdefault("fonts", {})
    save_profile(prof, home)
    return prof


def add_log(home, text):
    home = home or default_home()
    ensure_store(home)
    with open(os.path.join(home, "notes.md"), "a", encoding="utf-8") as f:
        f.write("- [%s] %s\n" % (now_str(), " ".join(text.split())))
    prof = load_profile(home)
    save_profile(prof, home)


# ---------------- font helpers ----------------
def font_dir(font_id, home=None):
    home = home or default_home()
    return os.path.join(home, "fonts", font_id)


def load_font_meta(font_id, home=None):
    p = os.path.join(font_dir(font_id, home), "meta.json")
    if not os.path.exists(p):
        raise SystemExit("font %r not found in store (%s)" % (font_id, p))
    with open(p, encoding="utf-8") as f:
        return json.load(f)


def summarize_font_meta(meta):
    """Returns (variants_dict, active_count, disabled_ids, coverage_str)."""
    from collections import Counter
    glyphs = meta["glyphs"]
    active = [g for g in glyphs if not g.get("disabled") and not g.get("missing")]
    disabled = [g["id"] for g in glyphs if g.get("disabled")]
    variants = {}
    for kind, word in (("lower", "строчных"), ("upper", "заглавных"), ("digit", "цифр")):
        cnt = Counter(g["prompt"] for g in active if g.get("kind") == kind)
        if cnt:
            hist = Counter(cnt.values())
            parts = ["%d %s ×%d" % (n, "шт." if kind == "digit" else "", c) if kind == "digit"
                     else "%d×%d" % (n, c) for c, n in sorted(hist.items(), key=lambda kv: -kv[0])]
            variants[kind] = "всего %d символов: %s" % (len(cnt), ", ".join(parts))
    for kind in ("liga", "lat_upper", "lat_lower", "symbol"):
        gg = [g for g in active if g.get("kind") == kind]
        if gg:
            variants[kind] = "%d шт. (%d уник.)" % (len(gg), len(set(g["prompt"] for g in gg)))
    lower_chars = "".join(sorted(set(g["prompt"] for g in active if g.get("kind") == "lower")))
    upper_chars = "".join(sorted(set(g["prompt"] for g in active if g.get("kind") == "upper")))
    cov = []
    if lower_chars:
        cov.append("строчные: %s" % lower_chars)
    if upper_chars:
        cov.append("заглавные: %s" % upper_chars)
    lat_lo = len(set(g["prompt"] for g in active if g.get("kind") == "lat_lower"))
    lat_up = len(set(g["prompt"] for g in active if g.get("kind") == "lat_upper"))
    if lat_lo or lat_up:
        cov.append("латиница: %d/%d" % (lat_lo, lat_up))
    syms = sorted(set(g["prompt"] for g in active if g.get("kind") == "symbol"))
    if syms:
        cov.append("знаки: %s" % "".join(syms))
    return variants, len(active), disabled, "; ".join(cov)


def _norm_variant(v):
    if v is None:
        return 1
    if isinstance(v, int):
        return v
    s = str(v).strip()
    return int(s) if s.isdigit() else 1


def import_main_font(project_dir, font_id="main-v1", name=None, home=None):
    """Imports the already extracted two-form font (work/glyphs + work/glyphs2) of font_conspect
    into the user store as one register, with placement overrides and QA-disabled samples."""
    home = home or default_home()
    prof = ensure_store(home)
    project_dir = os.path.abspath(project_dir)
    work = os.path.join(project_dir, "work")
    m1 = json.load(open(os.path.join(work, "glyphs_meta.json"), encoding="utf-8"))
    m2 = json.load(open(os.path.join(work, "glyphs2_meta.json"), encoding="utf-8"))
    fdir = font_dir(font_id, home)
    gdir = os.path.join(fdir, "glyphs")
    fodir = os.path.join(fdir, "forms")
    os.makedirs(gdir, exist_ok=True)
    os.makedirs(fodir, exist_ok=True)

    # copy glyph files (merge glyphs/ and glyphs2/, basenames do not collide)
    for sub in ("glyphs", "glyphs2"):
        src = os.path.join(work, sub)
        for fn in os.listdir(src):
            if fn.lower().endswith((".npy", ".png")):
                shutil.copy2(os.path.join(src, fn), os.path.join(gdir, fn))

    out = []

    def add(g, kind, source_form, disabled=False, reason=""):
        if g.get("missing"):
            return
        variant = _norm_variant(g.get("variant"))
        e = {
            "id": g["id"], "prompt": g["prompt"], "kind": kind, "variant": variant,
            "block": g.get("block", ""), "row": g.get("row", 0),
            "w": int(g["w"]), "h": int(g["h"]),
            "ink_h_mm": float(g.get("ink_h_mm", 0)), "ink_w_mm": float(g.get("ink_w_mm", 0)),
            "ink_top_mm": float(g.get("ink_top_mm", 0)), "ink_bottom_mm": float(g.get("ink_bottom_mm", 0)),
            "ink_bottom_above_cell_bottom_mm": float(g.get("ink_bottom_above_cell_bottom_mm", 0)),
            "ink_top_above_cell_bottom_mm": float(g.get("ink_top_above_cell_bottom_mm", 0)),
            "scale_x": float(g.get("scale_x", 0)), "scale_y": float(g.get("scale_y", 0)),
            "crop_file": "glyphs/" + os.path.basename(g["crop_file"]).replace(".png", ".npy"),
            "source": source_form,
        }
        if disabled:
            e["disabled"] = True
            e["disabled_reason"] = reason
        out.append(e)

    for g in m1["glyphs"]:
        block = g["block"]
        if block == "dp":
            kind = "digit" if g["prompt"].isdigit() else "symbol"
        elif block == "links":
            kind = "liga"
        else:
            kind = block
        dis = g["id"] == "lower_0451_v2"
        reason = "написана как «е» без точек — для «ё» берётся только v1" if dis else ""
        if block == "links" and g["prompt"] == "ра":
            dis, reason = True, "связка «ра» получилась с жирной «а» — отключена после QA"
        add(g, kind, "base-ru", dis, reason)
    for g in m2["glyphs"]:
        block = g["block"]
        kind = {"lat_upper": "lat_upper", "lat_lower": "lat_lower", "symbols": "symbol",
                "rus2": "liga", "english": "en_liga"}.get(block, block)
        dis = block == "rus2" and g["prompt"] in DISABLED_LINKS_RUS2
        reason = "связка сливается/выглядит неаккуратно — отключена после QA" if dis else ""
        add(g, kind, "base-lat", dis, reason)

    # placement overrides (mm) moved out of the renderer into the font register
    for e in out:
        ov = {}
        if e["id"] in SYM_LIFT_MM and SYM_LIFT_MM[e["id"]] != 0.0:
            ov["lift_mm"] = SYM_LIFT_MM[e["id"]]
        if e["id"] in SYM_SCALE_MUL:
            ov["scale_mul"] = SYM_SCALE_MUL[e["id"]]
        if e["id"] in CENTER_SYMBOL_GIDS:
            ov["center_mm"] = NEWSYM_CENTER[e["prompt"]]
        if ov:
            e["overrides"] = ov

    # source scans (filled forms, 600 dpi) — kept for re-extraction after extractor improvements
    src_forms = [("base-ru", os.path.join(project_dir, "scans", "form_01_600dpi.png")),
                 ("base-lat", os.path.join(project_dir, "scans", "form2_01_600dpi.png"))]
    sources = []
    for fid, sp in src_forms:
        if os.path.exists(sp):
            dst = os.path.join(fodir, fid + "_600dpi.png")
            if not os.path.exists(dst):
                shutil.copy2(sp, dst)
            sources.append({"form": fid, "scan": "forms/" + fid + "_600dpi.png"})
    # per-source glyph counts
    for s in sources:
        s["glyphs"] = sum(1 for e in out if e["source"] == s["form"])

    meta = {
        "schema": 1, "font_id": font_id,
        "name": name or "Основной шрифт (бланки 1–2)",
        "role": "base", "created": today_str(),
        "sources": sources,
        "glyphs": out,
        "notes": "Импортирован из font_conspect (work/glyphs + work/glyphs2). "
                 "Связки 'ра' (старая) и 10 неаккуратных из бланка 2 отключены; 'ё' v2 отключена.",
    }
    with open(os.path.join(fdir, "meta.json"), "w", encoding="utf-8") as f:
        json.dump(meta, f, ensure_ascii=False, indent=1)

    variants, active, disabled, cov = summarize_font_meta(meta)
    prof = load_profile(home)
    prof["fonts"][font_id] = {
        "name": meta["name"], "role": "base", "path": "fonts/" + font_id,
        "created": meta["created"], "glyph_count": len(out), "active_count": active,
        "variants": variants, "disabled": disabled, "coverage": cov,
        "notes": meta["notes"],
    }
    if not prof["prefs"].get("base_font"):
        prof["prefs"]["base_font"] = font_id
    save_profile(prof, home)
    add_log(home, "Импортирован шрифт %s: %d глифов (%d активных), источники: %s" % (
        font_id, len(out), active, ", ".join(s["form"] for s in sources)))
    return meta


# ---------------- CLI ----------------
def main():
    ap = argparse.ArgumentParser(description="handwritten-conspect local user store")
    sub = ap.add_subparsers(dest="cmd")

    sub.add_parser("init", help="create store (if missing) and print its path")
    sub.add_parser("path", help="print store path")
    p_show = sub.add_parser("show", help="print USER.md (or profile JSON with --json)")
    p_show.add_argument("--json", action="store_true")
    p_log = sub.add_parser("log", help="append a line to notes.md and regenerate USER.md")
    p_log.add_argument("text", nargs="+")
    p_pref = sub.add_parser("pref", help="get/set preference")
    p_pref.add_argument("action", choices=["set", "list"])
    p_pref.add_argument("key", nargs="?")
    p_pref.add_argument("value", nargs="?")

    p_dev = sub.add_parser("device", help="devices in profile")
    p_dev.add_argument("action", choices=["upsert", "list", "remove"])
    p_dev.add_argument("--id")
    p_dev.add_argument("--json-file")
    p_dev.add_argument("--json")

    p_font = sub.add_parser("font", help="fonts in store")
    p_font.add_argument("action", choices=["list", "use", "import-main", "addons", "show", "refresh-index"])
    p_font.add_argument("arg", nargs="?")
    p_font.add_argument("arg2", nargs="?")
    p_font.add_argument("--project", default=None)
    p_font.add_argument("--id", default="main-v1")
    p_font.add_argument("--name", default=None)

    sub.add_parser("doctor", help="quick store/env check")
    args = ap.parse_args()
    home = default_home()

    if args.cmd == "init":
        ensure_store(home)
        print("store:", home)
        return
    if args.cmd == "path":
        print(home)
        return
    if args.cmd == "show":
        ensure_store(home)
        if args.json:
            print(json.dumps(load_profile(home), ensure_ascii=False, indent=1))
        else:
            print(open(os.path.join(home, "USER.md"), encoding="utf-8").read())
        return
    if args.cmd == "log":
        add_log(home, " ".join(args.text))
        print("logged.")
        return
    if args.cmd == "pref":
        prof = ensure_store(home)
        if args.action == "list":
            print(json.dumps(prof["prefs"], ensure_ascii=False, indent=1))
        else:
            if not args.key or args.value is None:
                raise SystemExit("usage: hc_store.py pref set KEY VALUE")
            try:
                val = json.loads(args.value)
            except Exception:
                val = args.value
            prof["prefs"][args.key] = val
            save_profile(prof, home)
            print("%s = %r" % (args.key, val))
        return
    if args.cmd == "device":
        prof = ensure_store(home)
        if args.action == "list":
            print(json.dumps(prof["devices"], ensure_ascii=False, indent=1))
        elif args.action == "remove":
            prof["devices"].pop(args.id, None)
            save_profile(prof, home)
            print("removed", args.id)
        else:
            if not args.id:
                raise SystemExit("--id required")
            if args.json_file:
                data = json.load(open(args.json_file, encoding="utf-8"))
            elif args.json:
                data = json.loads(args.json)
            else:
                raise SystemExit("--json-file or --json required")
            cur = prof["devices"].get(args.id, {})

            def merge(a, b):
                for k, v in b.items():
                    if isinstance(v, dict) and isinstance(a.get(k), dict):
                        merge(a[k], v)
                    else:
                        a[k] = v
                return a
            prof["devices"][args.id] = merge(cur, data)
            save_profile(prof, home)
            print("device upserted:", args.id)
        return
    if args.cmd == "font":
        prof = ensure_store(home)
        if args.action == "list":
            print(json.dumps(prof["fonts"], ensure_ascii=False, indent=1))
        elif args.action == "show":
            meta = load_font_meta(args.arg, home)
            print(json.dumps({k: v for k, v in meta.items() if k != "glyphs"}, ensure_ascii=False, indent=1))
            print("glyphs:", len(meta["glyphs"]))
        elif args.action == "use":
            if args.arg not in prof["fonts"]:
                raise SystemExit("unknown font %r" % args.arg)
            prof["prefs"]["base_font"] = args.arg
            save_profile(prof, home)
            print("base font =", args.arg)
        elif args.action == "addons":
            fid = args.arg
            if fid not in prof["fonts"]:
                raise SystemExit("unknown font %r" % fid)
            addons = prof["prefs"].setdefault("addons", [])
            if args.arg2 == "add":
                if fid not in addons:
                    addons.append(fid)
            elif args.arg2 == "remove":
                addons[:] = [a for a in addons if a != fid]
            else:
                raise SystemExit("usage: font addons add|remove ID")
            save_profile(prof, home)
            print("addons =", addons)
        elif args.action == "refresh-index":
            for fid, f in prof["fonts"].items():
                try:
                    meta = load_font_meta(fid, home)
                except SystemExit:
                    continue
                variants, active, disabled, cov = summarize_font_meta(meta)
                f.update(variants=variants, active_count=active, disabled=disabled, coverage=cov,
                         glyph_count=len(meta["glyphs"]), name=meta.get("name", f.get("name", fid)),
                         role=meta.get("role", f.get("role", "base")))
                print("refreshed:", fid, "glyphs", len(meta["glyphs"]), "active", active)
            save_profile(prof, home)
        elif args.action == "import-main":
            project = args.project or os.getcwd()
            meta = import_main_font(project, args.id, args.name, home)
            print("imported font %s: %d glyphs" % (args.id, len(meta["glyphs"])))
        return
    if args.cmd == "doctor":
        print("store:", home)
        prof = load_profile(home)
        print("initialized:", bool(prof))
        if prof:
            print("fonts:", ", ".join(prof.get("fonts", {})) or "—")
            print("devices:", ", ".join(prof.get("devices", {})) or "—")
            print("default mode:", prof.get("prefs", {}).get("mode"))
        for mod in ("numpy", "cv2", "PIL", "scipy"):
            try:
                __import__(mod)
                print("  %s: ok" % mod)
            except Exception as e:
                print("  %s: MISSING (%s)" % (mod, e))
        return
    ap.print_help()


if __name__ == "__main__":
    main()
