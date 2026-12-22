#!/usr/bin/env python3
"""wayland-switcher — bascule des apps entre Wayland et XWayland (X11).

Prototype : detection des apps .desktop, application par famille :
  - Chromium : ~/.config/<app>-flags.conf
  - Electron/Firefox/Qt/GTK : override .desktop dans ~/.local/share/applications
Toutes les modifications sont sauvegardees pour pouvoir revenir en arriere.
"""
import os, sys, re, glob, json, shlex, shutil, subprocess, configparser

HOME = os.path.expanduser("~")
CONFIG_DIR = os.path.join(HOME, ".config", "wayland-switcher")
STATE_FILE = os.path.join(CONFIG_DIR, "state.json")
BACKUP_DIR = os.path.join(CONFIG_DIR, "backups")
USER_APPS = os.path.join(HOME, ".local", "share", "applications")
APP_DIRS = [USER_APPS, "/usr/share/applications"]

CHROMIUM = {
    "google-chrome-stable": ("chrome", "chrome-flags.conf"),
    "google-chrome": ("chrome", "chrome-flags.conf"),
    "chrome": ("chrome", "chrome-flags.conf"),
    "chromium": ("chromium", "chromium-flags.conf"),
    "chromium-browser": ("chromium", "chromium-flags.conf"),
    "brave": ("brave", "brave-flags.conf"),
    "brave-browser": ("brave", "brave-flags.conf"),
    "brave-browser-stable": ("brave", "brave-flags.conf"),
    "vivaldi": ("vivaldi", "vivaldi-flags.conf"),
    "vivaldi-stable": ("vivaldi", "vivaldi-flags.conf"),
    "opera": ("opera", "opera-flags.conf"),
    "microsoft-edge-stable": ("edge", "microsoft-edge-flags.conf"),
    "microsoft-edge": ("edge", "microsoft-edge-flags.conf"),
    "ungoogled-chromium": ("chromium", "chromium-flags.conf"),
}
FIREFOX = {"firefox", "firefox-bin", "librewolf", "zen", "zen-browser", "floorp", "waterfox"}
WEBAPP = {"omarchy-launch-webapp", "omarchy-webapp-handler-zoom", "omarchy-webapp-handler-hey"}
SKIP_CMDS = {"omarchy-launch-terminal", "omarchy-launch-tui", "omarchy-launch-editor",
             "omarchy-games-vibes-launch", "omarchy-launch-browser"}
ENV_BY_FAMILY = {
    "firefox": ("MOZ_ENABLE_WAYLAND", {"x11": "0", "wayland": "1"}),
    "qt": ("QT_QPA_PLATFORM", {"x11": "xcb", "wayland": "wayland"}),
    "gtk": ("GDK_BACKEND", {"x11": "x11", "wayland": "wayland"}),
}


# ---------- détection ----------
def parse_desktop(path):
    cp = configparser.ConfigParser(interpolation=None, strict=False)
    cp.optionxform = str
    try:
        cp.read(path, encoding="utf-8")
    except Exception:
        return None
    if "Desktop Entry" not in cp:
        return None
    e = cp["Desktop Entry"]
    if e.get("Type", "Application") != "Application":
        return None
    if e.get("NoDisplay", "false").lower() == "true":
        return None
    if e.get("Terminal", "false").lower() == "true":
        return None
    if not e.get("Exec"):
        return None
    return e


def split_exec(exec_line):
    try:
        return shlex.split(exec_line, posix=True)
    except ValueError:
        return exec_line.split()


def clean_exec(exec_line):
    parts = [p for p in split_exec(exec_line)
             if not re.fullmatch(r"%[fFuUdDnNickvm]", p)]
    if parts and parts[0] == "env":
        parts = parts[1:]
    while parts and re.match(r"^[A-Za-z_][A-Za-z0-9_]*=", parts[0]):
        parts = parts[1:]
    return parts


def resolve(cmd):
    if "/" in cmd:
        return cmd if os.path.exists(cmd) else None
    return shutil.which(cmd)


def is_electron(cmd, path):
    if not path:
        return False
    real = os.path.realpath(path)
    roots = {os.path.dirname(real), os.path.join(os.path.dirname(real), "resources")}
    base = os.path.basename(cmd)
    for cand in (base, base.lower()):
        roots.add(os.path.join("/usr/lib", cand))
        roots.add(os.path.join("/opt", cand))
    for root in roots:
        for asar in ("resources/app.asar", "app.asar", "resources/default_app.asar"):
            if os.path.exists(os.path.join(root, asar)):
                return True
    # script lançant un vrai binaire Electron (ex: /usr/bin/obsidian)
    try:
        with open(real, "r", errors="ignore") as f:
            head = f.read(4096)
        if real.endswith((".sh", "obsidian")) or head.startswith("#!"):
            if "app.asar" in head or "electron" in head.lower() or "/usr/lib/obsidian" in head:
                return True
    except Exception:
        pass
    return False


def ldd_libs(path):
    try:
        out = subprocess.run(["ldd", path], capture_output=True, text=True, timeout=3).stdout
    except Exception:
        return ""
    return out


def classify(cmd):
    base = os.path.basename(cmd)
    if base in WEBAPP or "omarchy-launch-webapp" in base:
        return "webapp", None
    if base in SKIP_CMDS:
        return "skip", None
    if base in CHROMIUM:
        return "chromium", CHROMIUM[base]
    if base in FIREFOX:
        return "firefox", None
    path = resolve(cmd)
    if not path:
        return "skip", None
    real = os.path.realpath(path)
    rbase = os.path.basename(real)
    if rbase in CHROMIUM:
        return "chromium", CHROMIUM[rbase]
    if rbase in FIREFOX:
        return "firefox", None
    if is_electron(cmd, path):
        return "electron", None
    libs = ldd_libs(path)
    if "libQt5" in libs or "libQt6" in libs:
        return "qt", None
    if "libgtk-3" in libs or "libgtk-4" in libs or "libgdk-3" in libs:
        return "gtk", None
    return "skip", None


def desktop_id(path):
    stem = os.path.basename(path)
    if stem.endswith(".desktop"):
        stem = stem[:-8]
    return re.sub(r"[^a-z0-9]+", "-", stem.lower()).strip("-")


def detect_apps():
    apps = []
    seen = set()
    for d in APP_DIRS:
        for path in sorted(glob.glob(os.path.join(d, "*.desktop"))):
            e = parse_desktop(path)
            if not e:
                continue
            parts = clean_exec(e["Exec"])
            if not parts:
                continue
            cmd = parts[0]
            family, extra = classify(cmd)
            if family in ("skip", "webapp"):
                continue
            name = e.get("Name", os.path.basename(path))
            if family == "chromium":
                app_id, flags_file = extra
                if ("chromium", app_id) in seen:
                    continue
                seen.add(("chromium", app_id))
                apps.append({
                    "id": app_id, "name": name, "family": "chromium", "cmd": cmd,
                    "desktop": path, "exec": e["Exec"].strip(),
                    "flags_file": flags_file,
                    "flags_path": os.path.join(HOME, ".config", flags_file),
                })
            else:
                app_id = desktop_id(path)
                if (family, app_id) in seen:
                    continue
                seen.add((family, app_id))
                apps.append({
                    "id": app_id, "name": name, "family": family, "cmd": cmd,
                    "desktop": path, "exec": e["Exec"].strip(),
                    "override": os.path.join(USER_APPS, os.path.basename(path)),
                })
    return sorted(apps, key=lambda a: a["name"].lower())


# ---------- état / sauvegardes ----------
def load_state():
    try:
        with open(STATE_FILE) as f:
            return json.load(f)
    except Exception:
        return {}


def save_state(state):
    os.makedirs(CONFIG_DIR, exist_ok=True)
    with open(STATE_FILE, "w") as f:
        json.dump(state, f, indent=2, ensure_ascii=False)


def ensure_backup(app_id, path, state):
    """Sauvegarde path une seule fois (avant la première modif par l'outil)."""
    if app_id in state:
        return  # déjà suivi
    rec = {"family": None, "path": path, "existed": os.path.exists(path),
           "backup": None, "platform": None, "override": None}
    os.makedirs(BACKUP_DIR, exist_ok=True)
    if rec["existed"]:
        bpath = os.path.join(BACKUP_DIR, app_id + ".orig")
        shutil.copy2(path, bpath)
        rec["backup"] = bpath
    state[app_id] = rec


# ---------- lecture de la plateforme actuelle ----------
def current_platform(app):
    if app["family"] == "chromium":
        try:
            txt = open(app["flags_path"], errors="ignore").read()
        except Exception:
            return "auto"
        m = re.search(r"^--ozone-platform=(x11|wayland)\s*$", txt, re.M)
        return m.group(1) if m else "auto"
    path = app.get("override", "")
    try:
        txt = open(path, errors="ignore").read()
    except Exception:
        return "auto"
    if "omarchy-at-switch" not in txt and "WAYLAND_SWITCHER" not in txt:
        # override utilisateur préexistant sans notre marque
        if "--ozone-platform=x11" in txt or "QT_QPA_PLATFORM=xcb" in txt \
                or "GDK_BACKEND=x11" in txt or "MOZ_ENABLE_WAYLAND=0" in txt:
            return "x11"
        return "auto"
    if "--ozone-platform=x11" in txt or "QT_QPA_PLATFORM=xcb" in txt \
            or "GDK_BACKEND=x11" in txt or "MOZ_ENABLE_WAYLAND=0" in txt:
        return "x11"
    return "wayland"


# ---------- application ----------
def quote_desktop(s):
    if re.fullmatch(r"[A-Za-z0-9_@%+=:,./-]+", s):
        return s
    return '"' + s.replace("\\", "\\\\").replace('"', '\\"').replace("$", "\\$").replace("`", "\\`") + '"'


def rebuild_exec(tokens):
    return " ".join(quote_desktop(t) for t in tokens)


def apply_chromium(app, platform, state):
    app_id = app["id"]
    ensure_backup(app_id, app["flags_path"], state)
    rec = state[app_id]
    rec.update({"family": "chromium", "path": app["flags_path"], "platform": platform})
    try:
        lines = open(app["flags_path"], errors="ignore").read().splitlines()
    except Exception:
        lines = []
    kept = [l for l in lines if not re.match(r"^\s*--ozone-platform(-hint)?=", l)]
    hint = "wayland" if platform == "wayland" else "x11"
    new = [f"--ozone-platform={hint}", f"--ozone-platform-hint={hint}"] + kept
    with open(app["flags_path"], "w") as f:
        f.write("\n".join(new) + "\n")
    save_state(state)


def apply_wrapper(app, platform, state):
    app_id = app["id"]
    override = app["override"]
    ensure_backup(app_id, override, state)
    rec = state[app_id]
    tokens = split_exec(app["exec"])
    if app["family"] == "electron":
        # insère --ozone-platform=... juste après la commande
        idx = 0
        if tokens and tokens[0] == "env":
            idx = 1
            while idx < len(tokens) and re.match(r"^[A-Za-z_][A-Za-z0-9_]*=", tokens[idx]):
                idx += 1
        insert_at = min(idx + 1, len(tokens))
        tokens = [t for t in tokens if not t.startswith("--ozone-platform")]
        tokens.insert(insert_at, f"--ozone-platform={'wayland' if platform == 'wayland' else 'x11'}")
        new_exec = rebuild_exec(tokens)
        marker = f"# WAYLAND_SWITCHER: electron {platform}\n"
    else:
        var, vals = ENV_BY_FAMILY[app["family"]]
        val = vals[platform]
        # retire un éventuel préfixe env déjà posé par nous
        tokens = [t for t in tokens if not re.match(rf"^{var}=", t)]
        if tokens and tokens[0] == "env":
            tokens = tokens[1:]
        new_exec = rebuild_exec(["env", f"{var}={val}"] + tokens)
        marker = f"# WAYLAND_SWITCHER: {app['family']} {platform}\n"
    try:
        text = open(app["desktop"], encoding="utf-8", errors="ignore").read()
    except Exception:
        text = ""
    lines = text.splitlines()
    out = []
    replaced = False
    for line in lines:
        if not replaced and line.startswith("Exec="):
            out.append("Exec=" + new_exec)
            replaced = True
        elif line.startswith("# WAYLAND_SWITCHER:"):
            continue
        else:
            out.append(line)
    if not replaced:
        out.append("Exec=" + new_exec)
    os.makedirs(USER_APPS, exist_ok=True)
    with open(override, "w") as f:
        f.write(marker + "\n".join(out) + "\n")
    rec.update({"family": app["family"], "path": override, "platform": platform,
                "override": override, "source": app["desktop"]})
    save_state(state)
    quiet_run(["update-desktop-database", USER_APPS])


def apply_app(app, platform, state):
    if app["family"] == "chromium":
        apply_chromium(app, platform, state)
    else:
        apply_wrapper(app, platform, state)


def revert_app(app, state=None):
    state = state if state is not None else load_state()
    rec = state.pop(app["id"], None)
    if not rec:
        return False
    path = rec["path"]
    if rec.get("backup") and os.path.exists(rec["backup"]):
        os.makedirs(os.path.dirname(path), exist_ok=True)
        shutil.copy2(rec["backup"], path)
    else:
        try:
            if os.path.exists(path):
                os.remove(path)
        except Exception:
            pass
    if rec.get("family") != "chromium":
        quiet_run(["update-desktop-database", USER_APPS])
    save_state(state)
    return True


def quiet_run(cmd):
    try:
        subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=5)
    except Exception:
        pass


# ---------- TUI ----------
def tui():
    import curses
    apps = detect_apps()
    state = load_state()
    current = {a["id"]: current_platform(a) for a in apps}
    target = dict(current)

    def run(stdscr):
        curses.curs_set(0)
        stdscr.keypad(True)
        idx = 0
        msg = "Espace: basculer  s: appliquer  r: revenir en arrière  q: quitter"
        while True:
            stdscr.erase()
            stdscr.addnstr(0, 0, "Wayland / X11 par app — " + msg, curses.COLS - 1, curses.A_BOLD)
            for i, a in enumerate(apps):
                cur = current[a["id"]]
                tgt = target[a["id"]]
                mark = "*" if tgt != cur else " "
                line = f"{mark} {a['name'][:26]:<27} {a['family']:<9} actuel={cur:<7} cible={tgt}"
                attr = curses.A_REVERSE if i == idx else 0
                stdscr.addnstr(i + 2, 0, line, curses.COLS - 1, attr)
            stdscr.refresh()
            k = stdscr.getch()
            if k in (ord("q"), 27):
                return
            if k in (curses.KEY_UP, ord("k")):
                idx = (idx - 1) % len(apps)
            elif k in (curses.KEY_DOWN, ord("j")):
                idx = (idx + 1) % len(apps)
            elif k in (ord(" "), ord("\n")):
                a = apps[idx]
                target[a["id"]] = "x11" if target[a["id"]] != "x11" else "wayland"
            elif k == ord("s"):
                changed = 0
                for a in apps:
                    if target[a["id"]] != current[a["id"]]:
                        apply_app(a, target[a["id"]], state)
                        current[a["id"]] = target[a["id"]]
                        changed += 1
                msg = f"{changed} app(s) mise(s) à jour. Redémarre l'app pour appliquer."
            elif k == ord("r"):
                a = apps[idx]
                if revert_app(a, state):
                    current[a["id"]] = current_platform(a)
                    target[a["id"]] = current[a["id"]]
                    msg = f"{a['name']} : config d'origine restaurée."
                else:
                    msg = f"{a['name']} : rien à restaurer."
    try:
        curses.wrapper(run)
    except Exception as e:
        print("Erreur TUI :", e, file=sys.stderr)
        sys.exit(1)


# ---------- CLI ----------
def find_app(apps, key):
    k = key.lower()
    for a in apps:
        if a["id"] == k or a["name"].lower() == k:
            return a
    matches = [a for a in apps if k in a["id"] or k in a["name"].lower()]
    return matches[0] if len(matches) == 1 else None


def cli(argv):
    apps = detect_apps()
    if not argv:
        if sys.stdout.isatty():
            return tui()
        print("Usage : wayland-switcher [--list [--json]] [--set <app> x11|wayland] [--revert <app>] [--tui]")
        return 0
    cmd = argv[0]
    if cmd in ("--list", "list"):
        if "--json" in argv:
            state = load_state()
            out = [dict(a, current=current_platform(a), managed=a["id"] in state) for a in apps]
            print(json.dumps(out, ensure_ascii=False, indent=2))
        else:
            print(f"{'ID':<24} {'Nom':<24} {'Famille':<10} {'Actuel':<8} {'Géré'}")
            print("-" * 78)
            state = load_state()
            for a in apps:
                print(f"{a['id'][:23]:<24} {a['name'][:23]:<24} {a['family']:<10} "
                      f"{current_platform(a):<8} {'oui' if a['id'] in state else '-'}")
            print(f"\n{len(apps)} apps détectées.")
        return 0
    if cmd == "--tui":
        return tui()
    if cmd in ("--set", "--apply") and len(argv) >= 3:
        app = find_app(apps, argv[1])
        plat = argv[2].lower()
        if plat not in ("x11", "wayland"):
            print("Plateforme invalide (x11 ou wayland).", file=sys.stderr)
            return 2
        if not app:
            print(f"App introuvable : {argv[1]}", file=sys.stderr)
            return 2
        state = load_state()
        apply_app(app, plat, state)
        print(f"{app['name']} → {plat} appliqué. Redémarre l'app pour que ça prenne effet.")
        return 0
    if cmd == "--revert" and len(argv) >= 2:
        app = find_app(apps, argv[1])
        if not app:
            print(f"App introuvable : {argv[1]}", file=sys.stderr)
            return 2
        ok = revert_app(app, load_state())
        print("Config d'origine restaurée." if ok else "Rien à restaurer pour cette app.")
        return 0 if ok else 1
    print(__doc__)
    return 1


if __name__ == "__main__":
    sys.exit(cli(sys.argv[1:]) or 0)
