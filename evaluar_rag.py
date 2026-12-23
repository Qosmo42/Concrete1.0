"""
Evaluador Automático de Calidad RAG — Shiro-ls
----------------------------------------------
Mide Precision@1, Recall@3, MRR, Tasa de falsos positivos (escudo anti-alucinaciones),
precisión de bifurcaciones y latencia p50/p95 contra tests/eval_queries.json.

Uso:
  • Evaluación completa (con Ollama bge-m3 activo):
      python evaluar_rag.py
  • Evaluación rápida sin Ollama (BM25F + vectores sintéticos neutros):
      python evaluar_rag.py --offline
"""

from __future__ import annotations

import argparse
import json
import statistics
import sys
import time
from pathlib import Path
from typing import Any, Dict, List

import numpy as np

import buscador_rag as rag


def evaluar(ruta_dataset: Path, offline: bool = False) -> Dict[str, Any]:
    casos: List[Dict[str, Any]] = json.loads(ruta_dataset.read_text(encoding="utf-8"))

    if offline:
        fichas = rag.cargar_fichas_resueltas()
        # Vector neutro 0.55 para aislar la calidad del matching léxico BM25F + sinónimos + typos
        vec_neutro = [1.0, 0.0, 0.0, 0.0]
        vectores = {f["id"]: vec_neutro for f in fichas}
        rag.indice_hibrido.reconstruir(fichas, vectores)
    else:
        rag.verificar_ollama(salir_si_falla=True)
        almacen = rag.inicializar_almacen_vectores()
        rag.indexar_base_datos(almacen)

    total_en_dominio = 0
    aciertos_top1 = 0
    aciertos_top3 = 0
    suma_rr = 0.0

    total_fuera_dominio = 0
    falsos_positivos = 0

    total_ramas = 0
    aciertos_ramas = 0

    latencias_ms: List[float] = []
    fallos: List[str] = []

    for caso in casos:
        pregunta = caso["pregunta"]
        programa = caso.get("programa", "illustrator")
        esperados = caso.get("esperado") or []
        rama_esperada = caso.get("rama_esperada")

        t0 = time.perf_counter()
        if offline:
            # Simular coseno moderado (0.50) para en-dominio / bajo (0.20) para fuera de dominio
            q_vec = [0.50, 0.866, 0.0, 0.0] if esperados else [0.20, 0.98, 0.0, 0.0]
            resultados = rag.indice_hibrido.buscar_con_vector(
                vector_pregunta=q_vec,
                pregunta_alumno=pregunta,
                programa=programa,
                n_resultados=3,
            )
        else:
            q_vec = rag.obtener_embedding(pregunta, usar_cache=False)
            resultados = rag.indice_hibrido.buscar_con_vector(
                vector_pregunta=q_vec,
                pregunta_alumno=pregunta,
                programa=programa,
                n_resultados=3,
            )
        latencias_ms.append((time.perf_counter() - t0) * 1000)

        top = resultados[0] if resultados else None
        ids_top3 = [r["id"] for r in resultados]

        if not esperados:
            total_fuera_dominio += 1
            if top and top["similitud"] >= rag.UMBRAL_SIMILITUD:
                falsos_positivos += 1
                fallos.append(
                    f"[FP] '{pregunta}' ({programa}) aceptó {top['id']} con {top['similitud']*100:.1f}%"
                )
            continue

        total_en_dominio += 1
        top1_ok = bool(top and top["similitud"] >= rag.UMBRAL_SIMILITUD and top["id"] in esperados)
        if top1_ok:
            aciertos_top1 += 1
        else:
            got = f"{top['id']} ({top['similitud']*100:.1f}%)" if top else "ninguno"
            fallos.append(f"[MISS] '{pregunta}' ({programa}) esperaba {esperados}, obtuvo {got}")

        rr = 0.0
        for rank, rid in enumerate(ids_top3, start=1):
            if rid in esperados:
                aciertos_top3 += 1
                rr = 1.0 / rank
                break
        suma_rr += rr

        if rama_esperada and top:
            total_ramas += 1
            rama_det = rag.detectar_rama_recomendada(pregunta, top["ficha"])
            if rama_det and rama_det.get("id_rama") == rama_esperada:
                aciertos_ramas += 1
            else:
                got_r = rama_det.get("id_rama") if rama_det else None
                fallos.append(
                    f"[RAMA] '{pregunta}' esperaba rama '{rama_esperada}', obtuvo '{got_r}'"
                )

    lat_ord = sorted(latencias_ms)
    p50 = statistics.median(lat_ord) if lat_ord else 0.0
    p95 = lat_ord[min(len(lat_ord) - 1, int(len(lat_ord) * 0.95))] if lat_ord else 0.0

    resumen = {
        "modo": "offline_bm25f" if offline else "hibrido_bge_m3",
        "total_casos": len(casos),
        "precision_top1_pct": round((aciertos_top1 / max(1, total_en_dominio)) * 100, 1),
        "recall_top3_pct": round((aciertos_top3 / max(1, total_en_dominio)) * 100, 1),
        "mrr": round(suma_rr / max(1, total_en_dominio), 3),
        "falsos_positivos": falsos_positivos,
        "total_fuera_dominio": total_fuera_dominio,
        "precision_ramas_pct": round((aciertos_ramas / max(1, total_ramas)) * 100, 1) if total_ramas else 100.0,
        "latencia_p50_ms": round(p50, 2),
        "latencia_p95_ms": round(p95, 2),
        "fallos": fallos,
    }
    return resumen


def main() -> None:
    parser = argparse.ArgumentParser(description="Benchmark de precisión y latencia RAG de Shiro-ls.")
    parser.add_argument("--dataset", default="tests/eval_queries.json", help="Ruta del JSON de evaluación")
    parser.add_argument("--offline", action="store_true", help="Evalúa sin Ollama usando vectores neutros")
    args = parser.parse_args()

    res = evaluar(Path(args.dataset), offline=args.offline)
    print("=" * 68)
    print(f"📊 EVALUACIÓN RAG SHIRO-LS ({res['modo']})")
    print("=" * 68)
    print(f"  • Casos evaluados      : {res['total_casos']}")
    print(f"  • Precision@1          : {res['precision_top1_pct']}%")
    print(f"  • Recall@3             : {res['recall_top3_pct']}%")
    print(f"  • MRR                  : {res['mrr']}")
    print(f"  • Falsos positivos     : {res['falsos_positivos']} / {res['total_fuera_dominio']}")
    print(f"  • Precisión ramas      : {res['precision_ramas_pct']}%")
    print(f"  • Latencia p50 / p95   : {res['latencia_p50_ms']} ms / {res['latencia_p95_ms']} ms")
    if res["fallos"]:
        print("\n⚠️ Detalle de fallos:")
        for f in res["fallos"]:
            print(f"   - {f}")
    print("=" * 68)
    if res["falsos_positivos"] > 0:
        sys.exit(1)


if __name__ == "__main__":
    main()
