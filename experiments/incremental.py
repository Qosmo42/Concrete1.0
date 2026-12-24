"""Ensayo de retención sin persistencia ni ejecución de herramientas."""
import json
import time

from nexa.incremental import corpus, evaluate, fit, native, select

LESSONS = [
    ("abre mi entorno de trabajo", ("terminal", "navegador"),
     ["puedes abrir el entorno de trabajo", "abre el entorno de trabajo hoy",
      "abre mi espacio laboral"]),
    ("prepara mi biblioteca", ("archivos",),
     ["preparar la biblioteca", "prepara la biblioteca ahora", "organiza mis libros"]),
    ("inicia mi sesion de estudio", ("archivos", "navegador"),
     ["iniciar la sesion de estudio", "puedes iniciar mi sesion de estudio hoy",
      "comienza mi jornada de estudio"]),
]


def route(skills, s):
    original = native(s)
    if original:
        return original
    selected = select(skills, s)
    return selected.actions if selected else None


def experiment(replay):
    legacy = {s: native(s) for s in corpus("prueba")}
    skills, results = [], []
    for phrase, actions, examples in LESSONS:
        start = time.perf_counter()
        candidate = fit(phrase, actions, replay=replay)
        evaluate(skills, candidate)
        elapsed = time.perf_counter()-start
        skills.append(candidate)
        old = sum(route(skills, s) == label for s, label in legacy.items())
        learned = LESSONS[:len(skills)]
        retained = sum(route(skills, p) == a for p, a, _ in learned)
        variants = [(s, a) for _, a, extra in learned for s in extra]
        failures = [s for s, a in variants if route(skills, s) != a]
        negative = [pfx+p for p, _, _ in learned for pfx in ("no ", "nunca ", "evita ")]
        results.append(dict(etapa=len(skills), controles_sin_cambios=old,
                            retenidas=retained, variantes=len(variants),
                            omisiones_o_errores=failures,
                            negativas_activadas=sum(route(skills, s) is not None for s in negative),
                            parametros=sum(len(m.weights)+1 for m in skills),
                            score=round(candidate.score(phrase), 5), ms=round(elapsed*1000, 2)))
    return results


if __name__ == "__main__":
    print(json.dumps({"con_repaso": experiment(True), "sin_repaso": experiment(False)},
                     ensure_ascii=False, indent=2))
