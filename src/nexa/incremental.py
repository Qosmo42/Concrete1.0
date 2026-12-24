"""Adaptadores independientes para órdenes de escritorio enseñadas explícitamente."""
import json
import math
import re
import time
from collections import Counter
from dataclasses import asdict, dataclass
from functools import lru_cache
from pathlib import Path

from .desktop import APPS, PERCENTAGES, normalize, parse
from .intents import propose

DATA = Path(__file__).resolve().parents[2] / "datasets/intenciones"
FILLERS = set("el la los las mi mis un una de del para ahora ya hoy puedes podrias".split())
BLOCKED = set("no nunca ni sin salvo excepto pero si tampoco y o luego confirmo confirmar "
              "cancelar cancela detente silencio aprende ensena ensename olvida recuerda "
              "corrige deshacer autorizo ejecutar ejecuta borrar elimina eliminar "
              "herramientas cuelga llamada finalizar salir".split())
# Solo variantes flexivas explícitas. No se expanden sinónimos de acciones.
VERBS = {"abrir": "abre", "preparar": "prepara", "iniciar": "inicia",
         "activar": "activa", "comenzar": "comienza", "lanzar": "lanza"}
THRESHOLD = .90
MAX_SKILLS = 32


@lru_cache(maxsize=3)
def corpus(part):
    rows = []
    for line in (DATA / f"{part}.txt").read_text().splitlines():
        _, *examples = line.split("|")
        rows.extend(normalize(s) for s in examples)
    return tuple(rows)


def safe_words(text):
    if len(text) > 96 or not re.fullmatch("[a-z ]+", text):
        return set()
    words = text.split()
    if len(words) > 12 or BLOCKED.intersection(words):
        return set()
    return {VERBS.get(word, word) for word in words} - FILLERS


def native(text):
    return parse(text) or propose(text, PERCENTAGES)


@dataclass(frozen=True)
class Skill:
    phrase: str
    actions: tuple
    weights: dict
    bias: float

    def score(self, text):
        words = safe_words(text)
        if not words or words - self.weights.keys():
            return 0.
        z = self.bias + sum(self.weights[w] for w in sorted(words))
        return 1/(1+math.exp(-z))


def fit(phrase, actions, replay=True):
    """Ajusta una neurona sigmoide por descenso de gradiente con pérdida logística."""
    keys = sorted(safe_words(phrase))
    if not 2 <= len(keys) <= 6:
        raise ValueError("Usa entre dos y seis palabras de contenido.")
    # El vector de entrada codifica la presencia de cada palabra de la nueva orden.
    full = tuple(range(len(keys)))
    negatives = [tuple(i for i in full if i != j) for j in full]
    previous = []
    if replay:
        for s in corpus("entrenamiento"):
            words = {VERBS.get(w, w) for w in s.split()}
            previous.append(tuple(i for i, w in enumerate(keys) if w in words))
    samples = [(full, 1, 1.)]
    samples.extend((x, 0, 1/len(negatives)) for x in negatives)
    # Agrupar vectores iguales conserva la contribución de cada ejemplo.
    samples.extend((x, 0, n/len(previous)) for x, n in Counter(previous).items())
    weights = [0.] * len(keys)
    bias = 0.
    for _ in range(400):
        grad = [0.] * len(keys)
        db = 0.
        for active, target, factor in samples:
            z = bias + sum(weights[i] for i in active)
            error = factor * (1/(1+math.exp(-z))-target)
            db += error
            for i in active:
                grad[i] += error
        weights = [w - 1.5*g for w, g in zip(weights, grad)]
        bias -= 1.5*db
    return Skill(phrase, tuple(actions), dict(zip(keys, weights)), bias)


def select(skills, text):
    matches = [skill for skill in skills if skill.score(text) >= THRESHOLD]
    return matches[0] if len(matches) == 1 else None


def evaluate(skills, candidate):
    """Prueba la copia sin invocar el escritorio ni acceder al conjunto final."""
    merged = [*skills, candidate]
    phrase = candidate.phrase
    checks = [phrase, f"puedes {phrase}", f"{phrase} ahora"]
    checks = [s for s in checks if len(s) <= 96 and len(s.split()) <= 12]
    for s in checks:
        if native(s) or select(merged, s) != candidate:
            raise ValueError("La candidata no reconoce la orden de forma inequívoca.")
    for previous in skills:
        for s in (previous.phrase, f"puedes {previous.phrase}", f"{previous.phrase} ahora"):
            if select(skills, s) != select(merged, s):
                raise ValueError("Hay interferencia con otra intención aprendida.")
    controls = corpus("desarrollo")
    if any(candidate.score(s) >= THRESHOLD for s in controls):
        raise ValueError("La candidata interfiere con una frase de control.")
    for word in candidate.weights:
        reduced = " ".join(w for w in phrase.split() if VERBS.get(w, w) != word)
        if candidate.score(reduced) >= THRESHOLD:
            raise ValueError("La candidata acepta órdenes incompletas.")
    return len(controls)


def parse_actions(text):
    names = []
    for item in re.split(r" y |, ", text):
        item = re.sub(r"^(?:abrir|abre|inicia|iniciar) ", "", item)
        item = re.sub(r"^(?:la|el|una|un) ", "", item)
        if item in {"gestor de archivos", "explorador de archivos"}:
            item = "archivos"
        if item not in APPS or item in names:
            raise ValueError("Solo admito terminal, navegador y archivos, sin repetir.")
        names.append(item)
    return tuple(names)


def describe(actions):
    return " y ".join(actions)


class Lessons:
    def __init__(self, db):
        self.db = db
        self.pending = None
        db.execute("""CREATE TABLE IF NOT EXISTS skills_v1(
            id INTEGER PRIMARY KEY AUTOINCREMENT, phrase TEXT UNIQUE NOT NULL,
            model TEXT NOT NULL, created TEXT DEFAULT CURRENT_TIMESTAMP)""")

    def snapshot(self):
        rows = self.db.execute("SELECT id,model FROM skills_v1 ORDER BY id").fetchall()
        return tuple(i for i, _ in rows), [Skill(**json.loads(s)) for _, s in rows]

    def wait(self, command, payload, ids):
        self.pending = (command, payload, ids, time.monotonic()+60)

    def handle(self, text, policy):
        s = normalize(text).replace("«", "").replace("»", "").replace('"', "")
        prior, self.pending = self.pending, None
        if prior and s in {"no", "cancelar", "cancela", "cancelado"}:
            return "Cancelado."
        ids, skills = self.snapshot()
        allowed = set(policy.get("confirmar", [])) & set(APPS)
        if s in {"autorizo entrenar", "activar intencion", "confirmo deshacer"}:
            if not prior or s != prior[0] or ids != prior[2] or time.monotonic() > prior[3]:
                return "No hay una solicitud de aprendizaje vigente."
            payload = prior[1]
            if s == "confirmo deshacer":
                with self.db:
                    self.db.execute("BEGIN IMMEDIATE")
                    if self.snapshot()[0] != ids:
                        return "La versión cambió. Repite la solicitud."
                    self.db.execute("DELETE FROM skills_v1 WHERE id=?", (ids[-1],))
                return "Eliminé la última intención y restauré el conjunto anterior."
            if s == "autorizo entrenar":
                phrase, actions = payload
                if not allowed.issuperset(actions):
                    return "Alguna aplicación está deshabilitada."
                try:
                    candidate = fit(phrase, actions)
                    count = evaluate(skills, candidate)
                except ValueError as exc:
                    return f"Descarté la candidata. {exc}"
                self.wait("activar intencion", candidate, ids)
                return (f"Candidata para «{phrase}», abrir {describe(actions)}. "
                        f"Sin interferencia en {count} controles. Di «activar intención» "
                        "para guardar la frase y los pesos, o «cancelar».")
            if not allowed.issuperset(payload.actions):
                return "Alguna aplicación está deshabilitada."
            with self.db:
                self.db.execute("BEGIN IMMEDIATE")
                if self.snapshot()[0] != ids:
                    return "La versión cambió. Repite la enseñanza."
                cursor = self.db.execute("INSERT INTO skills_v1(phrase,model) VALUES(?,?)",
                                         (payload.phrase, json.dumps(asdict(payload))))
                if self.snapshot()[0][-1] != cursor.lastrowid:
                    raise RuntimeError("No pude verificar la activación")
            return f"Activé la intención {cursor.lastrowid}. Puedes decir «{payload.phrase}»."
        if prior:
            return "Cancelé la solicitud de aprendizaje porque no reconocí la confirmación."
        if s in {"mis intenciones", "listar intenciones", "/intenciones"}:
            return " ".join(f"{i}. {m.phrase}: abrir {describe(m.actions)}."
                            for i, m in zip(ids, skills)) or "No hay intenciones aprendidas."
        if s == "deshacer aprendizaje":
            if not skills:
                return "No hay intenciones aprendidas."
            self.wait("confirmo deshacer", None, ids)
            return f"¿Eliminar «{skills[-1].phrase}» y sus pesos? Di «confirmo deshacer»."
        if s.startswith(("aprende ", "aprende,", "/ensenar ", "cuando diga ")):
            s = re.sub(r"^aprende,? que ", "aprende que ", s)
            s = re.sub(r",? significa,? ", " significa ", s)
            match = re.fullmatch(r"(?:aprende que |/ensenar |cuando diga )(.+?)"
                                 r"(?: significa | = |, )(.+)", s)
            if not match:
                return "Prueba «aprende que prepara mi oficina significa abrir la terminal»."
            phrase = normalize(match[1])
            if len(skills) >= MAX_SKILLS:
                return "Llegaste al límite de intenciones."
            if (not 2 <= len(safe_words(phrase)) <= 6 or len(phrase.split()) > 10
                    or phrase.startswith(("mis intenciones", "listar intenciones", "activar intencion",
                                          "aprende ", "cuando diga "))):
                return "Elige una frase breve de dos a seis palabras de contenido, sin negaciones."
            if native(phrase) or any(m.score(phrase) >= THRESHOLD for m in skills):
                return "Esa orden ya está asignada. Elige otra frase."
            try:
                actions = parse_actions(match[2])
            except ValueError as exc:
                return str(exc)
            if not allowed.issuperset(actions):
                return "Alguna aplicación está deshabilitada."
            self.wait("autorizo entrenar", (phrase, actions), ids)
            return (f"«{phrase}» abriría {describe(actions)}. Para entrenar una copia solo "
                    "con esta orden y ejemplos sintéticos, di «autorizo entrenar» o «cancelar».")
        if s.startswith(("aprende", "abrende ", "autorizo ", "activar intencion ",
                         "confirmo deshacer ", "cuando diga ")):
            return "No entendí la instrucción de aprendizaje. No hice cambios."
        if skills and safe_words(s):
            skill = select(skills, s)
            if skill and not native(s):
                if not skill.actions or not allowed.issuperset(skill.actions):
                    return "Alguna aplicación está deshabilitada."
                return tuple(skill.actions)
        return None
