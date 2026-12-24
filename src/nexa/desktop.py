"""Herramientas locales. Solo se interpretan peticiones directas de la persona."""
import re
import shutil
import subprocess
import sys
import time
import tomllib
import unicodedata
from datetime import datetime
from pathlib import Path

from .intents import propose

POLICY = Path(__file__).resolve().parents[2] / "configs/permisos.toml"
APPS = {"navegador": "browser", "archivos": "files", "terminal": "terminal"}
QUERIES = {
    "hora": r"que hora es|dime la hora",
    "bateria": r"(?:cuanta|que porcentaje de) bateria (?:queda|tengo|me queda)|estado de la bateria",
    "ram": r"cuanta (?:memoria )?ram (?:libre |disponible )?(?:tengo|queda|hay)",
    "disco": r"cuanto espacio (?:libre )?(?:queda|tengo|hay)(?: en (?:el )?disco)?",
    "volumen": r"cual es el volumen(?: actual)?|a que volumen (?:esta|estoy)",
}


def normalize(text):
    s = unicodedata.normalize("NFD", text.casefold())
    s = "".join(c for c in s if not unicodedata.combining(c))
    s = " ".join(s.strip(" .¿?¡!").split())
    s = re.sub(r"^(?:nexa,? )?(?:por favor,? )?", "", s)
    return re.sub(r",? por favor$", "", s).strip("¿?")


def percentage_words():
    units = "uno dos tres cuatro cinco seis siete ocho nueve".split()
    teens = "diez once doce trece catorce quince dieciseis diecisiete dieciocho diecinueve".split()
    words = {word: n for n, word in enumerate(units + teens + ["veinte"], 1)}
    words.update({"veinti" + word: 20+n for n, word in enumerate(units, 1)})
    for n, tens in enumerate("treinta cuarenta cincuenta sesenta setenta ochenta noventa".split(), 3):
        words[tens] = 10*n
        words.update({tens+" y "+word: 10*n+i for i, word in enumerate(units, 1)})
    words["cien"] = 100
    return words


PERCENTAGES = percentage_words()


def parse(s):
    for name, pattern in QUERIES.items():
        if re.fullmatch(pattern, s):
            return name, None
    m = re.fullmatch(r"(?:abre|abrir|puedes abrir) (?:el |la )?(navegador|terminal|archivos|"
                     r"explorador de archivos|gestor de archivos)", s)
    if m:
        return ("archivos" if m[1].endswith("archivos") else m[1]), None
    m = re.fullmatch(r"(?:pon|ajusta|baja|sube) el volumen (?:a|al) ([0-9]{1,3}|[a-z ]+?)"
                     r"(?: ?%| por ciento)?", s)
    if m:
        value = int(m[1]) if m[1].isdigit() else PERCENTAGES.get(m[1])
        if value is not None:
            return "ajustar_volumen", value
    return None


def run(*args):
    return subprocess.run(args, timeout=4, check=True, text=True, stdin=subprocess.DEVNULL,
                          stdout=subprocess.PIPE, stderr=subprocess.PIPE).stdout


def execute(name, value):
    if name == "hora":
        return datetime.now().strftime("Son las %H:%M.")
    if name == "bateria":
        path = next(Path("/sys/class/power_supply").glob("BAT*/capacity"), None)
        if not path:
            raise OSError("Sin batería visible")
        return f"Queda un {int(path.read_text())} por ciento de batería."
    if name == "ram":
        info = Path("/proc/meminfo").read_text()
        kib = int(info.split("MemAvailable:")[1].split()[0])
        return f"Hay {kib/1024**2:.1f} GiB de memoria disponibles."
    if name == "disco":
        return f"Quedan {shutil.disk_usage(Path.home()).free/1024**3:.1f} GiB en tu unidad."
    if name in APPS:
        run("/usr/share/omarchy/bin/omarchy-launch-" + APPS[name])
        return f"Envié la solicitud para abrir {name}."
    if name == "ajustar_volumen" and isinstance(value, int) and 1 <= value <= 100:
        run("/usr/bin/wpctl", "set-volume", "@DEFAULT_AUDIO_SINK@", f"{value}%")
        return f"Ajusté el volumen al {value} por ciento."
    if name == "volumen":
        out = run("/usr/bin/wpctl", "get-volume", "@DEFAULT_AUDIO_SINK@")
        level = round(float(out.split()[1].replace(",", "."))*100)
        return f"Volumen al {level} por ciento." + (" Está silenciado." if "MUTED" in out else "")
    raise ValueError("Acción no permitida")


class Desktop:
    def __init__(self, policy=POLICY):
        self.policy = tomllib.loads(policy.read_text())
        self.pending = None
        self.lessons = None

    def cancel(self):
        self.pending = None
        if self.lessons is not None:
            self.lessons.pending = None

    def prepare(self, db, text):
        """Procesa el aprendizaje en el hilo propietario de SQLite."""
        from .incremental import Lessons, describe

        if self.lessons is None:
            self.lessons = Lessons(db)
        if self.pending and isinstance(self.pending[0], tuple):
            actions, ids, deadline = self.pending
            self.pending = None
            s = normalize(text)
            if s in {"confirmo", "si confirmo", "si, confirmo", "confirmar"}:
                if time.monotonic() > deadline or self.lessons.snapshot()[0] != ids:
                    return "La solicitud expiró o la versión cambió."
                return actions
            if s in {"no", "cancelar", "cancela", "cancelado"}:
                return "Cancelado."
        response = self.lessons.handle(text, self.policy)
        if response is not None:
            self.pending = None
        if isinstance(response, tuple):
            self.pending = response, self.lessons.snapshot()[0], time.monotonic() + 20
            return f"¿Quieres abrir {describe(response)}? Di «confirmo» o «cancelar»."
        return response

    def dispatch(self, text, prepared):
        if prepared is None:
            return self.handle(text)
        if isinstance(prepared, str):
            return prepared
        allowed = set(self.policy.get("confirmar", [])) & set(APPS)
        if not prepared or not allowed.issuperset(prepared):
            return "Alguna aplicación está deshabilitada."
        results = []
        for name in prepared:
            response, success = self.perform(name, None)
            results.append(response)
            if not success:
                break
        return " ".join(results)

    def handle(self, text):
        s = normalize(text)
        pending, self.pending = self.pending, None
        if s in {"confirmo", "si confirmo", "si, confirmo", "confirmar"}:
            if not pending or time.monotonic() > pending[2]:
                return "No hay una solicitud vigente."
            name, value, _ = pending
            if name not in self.policy.get("confirmar", []):
                return "Esa acción está deshabilitada."
        else:
            if pending and s in {"no", "cancelar", "cancela", "cancelado"}:
                return "Cancelado."
            if s in {"herramientas", "que herramientas tienes", "/herramientas"}:
                queries = ", ".join(k for k in QUERIES if k in self.policy.get("consultas", []))
                changes = ", ".join(k.replace("_", " ") for k in [*APPS, "ajustar_volumen"]
                                    if k in self.policy.get("confirmar", []))
                return f"Consultas: {queries or 'ninguna'}. Con confirmación: {changes or 'ninguna'}."
            request = parse(s) or propose(s, PERCENTAGES)
            if not request:
                if s.startswith(("abre ", "ejecuta ", "pon el volumen ", "ajusta el volumen ")):
                    return "Esa orden no está disponible. Di «herramientas» para ver las opciones."
                return None
            name, value = request
            if name in QUERIES:
                if name not in self.policy.get("consultas", []):
                    return "Esa consulta está deshabilitada."
            else:
                if name not in self.policy.get("confirmar", []):
                    return "Esa acción está deshabilitada."
                if value is not None and not 1 <= value <= 100:
                    return "Elige un volumen del 1 al 100 por ciento."
                self.pending = name, value, time.monotonic() + 20
                action = f"abrir {name}" if value is None else f"poner el volumen al {value} por ciento"
                return f"¿Quieres {action}? Di «confirmo» o «cancelar»."
        return self.perform(name, value)[0]

    def perform(self, name, value):
        start = time.monotonic()
        status = "fallo"
        try:
            result = execute(name, value)
            status = "ok"
            return result, True
        except (OSError, subprocess.SubprocessError, ValueError, IndexError) as error:
            status = type(error).__name__
            return f"No pude completar la acción de {name.replace('_', ' ')}.", False
        finally:
            print(f"herramienta={name} estado={status} ms={(time.monotonic()-start)*1000:.0f}",
                  file=sys.stderr)
